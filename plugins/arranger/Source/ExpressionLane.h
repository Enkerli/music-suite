#pragma once
/*
  ExpressionLane — a clip's controller events (pitch bend, CC74, channel
  pressure: per channel, so per part in a section and per note in MPE),
  played in step with enkerli::MidiClipScheduler's notes
  (docs/CONSORT_EXPRESSION.md).

  It keeps no clock of its own: after the scheduler has placed a block, its
  clip position for that block (getClipBeat) places the events, so they follow
  the host, the free clock and loops exactly as the notes do. The page has
  already thinned them (only changes, about every 12 ms at most).

  Real-time rules as the scheduler's: setEvents swaps an immutable shared_ptr;
  process neither locks nor allocates (beyond what MidiBuffer::addEvent does
  for the scheduler too).
*/

#include <juce_audio_basics/juce_audio_basics.h>
#include <algorithm>
#include <atomic>
#include <cmath>
#include <memory>
#include <vector>

namespace consort
{

struct RawMessage
{
    juce::uint8 bytes[3] {};
    int size = 0;

    juce::MidiMessage toMidi() const
    {
        return size == 2 ? juce::MidiMessage (bytes[0], bytes[1])
                         : juce::MidiMessage (bytes[0], bytes[1], bytes[2]);
    }

    /** From [status, data1(, data2)]: 2 bytes for program change and channel pressure, else 3. */
    static RawMessage fromVar (const juce::var& v, int from = 0)
    {
        RawMessage m;
        if (auto* a = v.getArray())
        {
            const int n = a->size() - from;
            if (n < 2) return m;
            m.bytes[0] = (juce::uint8) juce::jlimit (0x80, 0xef, (int) (*a)[from]);
            m.bytes[1] = (juce::uint8) juce::jlimit (0, 127, (int) (*a)[from + 1]);
            const int kind = m.bytes[0] & 0xf0;
            m.size = (kind == 0xc0 || kind == 0xd0) ? 2 : 3;
            if (m.size == 3)
                m.bytes[2] = (juce::uint8) (n >= 3 ? juce::jlimit (0, 127, (int) (*a)[from + 2]) : 0);
        }
        return m;
    }
};

class ExpressionLane
{
public:
    struct Event
    {
        double beat = 0.0;
        RawMessage message;
    };

    struct Lane
    {
        std::vector<Event> events; // sorted by beat
        double lengthBeats = 0.0;
        bool loop = true;
    };

    /** A clip's `events` ([[beat, status, data1, data2], …]) and `setup` ([[status, data1, data2], …]). Message thread. */
    void setFromClip (const juce::var& clip)
    {
        Lane lane;
        lane.lengthBeats = static_cast<double> (clip.getProperty ("lengthBeats", 0.0));
        lane.loop = static_cast<bool> (clip.getProperty ("loop", true));
        if (auto* arr = clip.getProperty ("events", juce::var()).getArray())
        {
            lane.events.reserve ((size_t) arr->size());
            for (const auto& e : *arr)
            {
                auto* a = e.getArray();
                if (a == nullptr || a->size() < 3)
                    continue;
                Event ev;
                ev.beat = static_cast<double> ((*a)[0]);
                ev.message = RawMessage::fromVar (e, 1);
                if (ev.message.size > 0 && ev.beat >= 0.0)
                    lane.events.push_back (ev);
            }
            std::stable_sort (lane.events.begin(), lane.events.end(),
                              [] (const Event& x, const Event& y) { return x.beat < y.beat; });
        }
        std::atomic_store_explicit (&pending, std::make_shared<const Lane> (std::move (lane)),
                                    std::memory_order_release);

        // The setup goes out once, when it changes (an MPE zone, bend ranges).
        const auto setupVar = clip.getProperty ("setup", juce::var());
        if (setupVar.isArray())
        {
            const auto key = juce::JSON::toString (setupVar, true);
            if (key != lastSetup)
            {
                lastSetup = key;
                std::vector<RawMessage> msgs;
                for (const auto& m : *setupVar.getArray())
                {
                    auto r = RawMessage::fromVar (m);
                    if (r.size > 0)
                        msgs.push_back (r);
                }
                std::atomic_store_explicit (&pendingSetup, std::make_shared<const std::vector<RawMessage>> (std::move (msgs)),
                                            std::memory_order_release);
            }
        }
    }

    void clear() { std::atomic_store_explicit (&pending, std::make_shared<const Lane>(), std::memory_order_release); }

    /** Audio thread, before the notes: any new setup, at the block's start. */
    void processSetup (juce::MidiBuffer& midi)
    {
        if (auto s = std::atomic_exchange_explicit (&pendingSetup, std::shared_ptr<const std::vector<RawMessage>> {},
                                                    std::memory_order_acquire))
            for (const auto& m : *s)
                midi.addEvent (m.toMidi(), 0);
    }

    /** Audio thread: the events of the block the scheduler just placed at `clipBeat` (-1: not running). */
    void process (double clipBeat, double beatsPerSample, int numSamples, juce::MidiBuffer& midi)
    {
        if (auto next = std::atomic_exchange_explicit (&pending, std::shared_ptr<const Lane> {},
                                                       std::memory_order_acquire))
            current = std::move (next);
        if (current == nullptr || current->events.empty() || clipBeat < 0.0 || beatsPerSample <= 0.0 || numSamples <= 0)
            return;

        const double blockBeats = beatsPerSample * numSamples;
        emit (clipBeat, clipBeat + blockBeats, 0.0, beatsPerSample, numSamples, midi);
        // A loop wraps inside the block: the clip's start, after its end.
        if (current->loop && current->lengthBeats > 0.0 && clipBeat + blockBeats > current->lengthBeats)
            emit (0.0, clipBeat + blockBeats - current->lengthBeats, current->lengthBeats - clipBeat,
                  beatsPerSample, numSamples, midi);
    }

private:
    void emit (double from, double to, double offsetBeats, double beatsPerSample, int numSamples, juce::MidiBuffer& midi)
    {
        const auto& ev = current->events;
        auto it = std::lower_bound (ev.begin(), ev.end(), from, [] (const Event& e, double b) { return e.beat < b; });
        for (; it != ev.end() && it->beat < to; ++it)
        {
            if (current->loop && current->lengthBeats > 0.0 && it->beat >= current->lengthBeats)
                break;
            // A hair early rather than late: where an event and a note share a beat, rounding (the
            // scheduler counts from the unwrapped block start, this from the wrapped one) must not
            // put the event a sample after the note-on.
            const auto s = static_cast<int> (std::floor ((it->beat - from + offsetBeats) / beatsPerSample - 1e-3));
            midi.addEvent (it->message.toMidi(), juce::jlimit (0, numSamples - 1, s));
        }
    }

    std::shared_ptr<const Lane> pending, current;
    std::shared_ptr<const std::vector<RawMessage>> pendingSetup;
    juce::String lastSetup; // message thread
};

} // namespace consort
