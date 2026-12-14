/*
 * ExpressionLane: a clip's controller events (pitch bend, CC74, channel
 * pressure; per channel, so per part in a section and per note in MPE),
 * played in step with ClipScheduler's notes (docs/CONSORT_EXPRESSION.md).
 * A port of the JUCE build's consort::ExpressionLane, without JUCE.
 *
 * It keeps no clock of its own: once the scheduler has placed a block, its
 * clip position for that block (clipBeat) places the events, so they follow
 * the host, the free clock and loops exactly as the notes do. The page has
 * already thinned them (only changes, about every 12 ms at most).
 *
 * The setup (an MPE zone, bend ranges) goes out once, at the start of the
 * block after it changes.
 *
 * Direction (DrawnQurve's three, as the scheduler's): the lane keeps the
 * clip's events as given and plays a directed copy, placed by the scheduler's
 * travelBeat. A controller holds its value until its next change, so in
 * reverse each stream (a status, and a controller number for CC and poly
 * pressure) takes value m_i where its next change was: at L - b_(i+1), with
 * the last value at 0 and, looping, at L - b_0 too. Ping-pong is the forward
 * events, then the reversed ones a clip later, over twice the length.
 *
 * Threads as the scheduler's: set()/clear()/reclaim() on one non-real-time
 * thread, process() on the audio thread, which neither locks, allocates nor
 * frees (Handoff below).
 */

#ifndef ENKERLI_EXPRESSION_LANE_HPP_INCLUDED
#define ENKERLI_EXPRESSION_LANE_HPP_INCLUDED

#include "ClipScheduler.hpp"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <vector>

namespace enkerli {

/** One object handed to the audio thread; the one it replaces comes back to be freed. */
template <class T>
class Handoff
{
public:
    Handoff() = default;
    ~Handoff()
    {
        delete fPending.exchange(nullptr);
        delete fCurrent;
        reclaim();
    }
    Handoff(const Handoff&) = delete;
    Handoff& operator=(const Handoff&) = delete;

    /** Non-real-time: takes ownership; an unplayed pending one is replaced. */
    void publish(T* fresh)
    {
        reclaim();
        delete fPending.exchange(fresh, std::memory_order_acq_rel);
    }

    /** Non-real-time: free what the audio thread has finished with. */
    void reclaim()
    {
        uint32_t r = fRead.load(std::memory_order_relaxed);
        const uint32_t w = fWrite.load(std::memory_order_acquire);
        while (r != w)
        {
            delete fRetired[r % kRetire];
            fRetired[r % kRetire] = nullptr;
            ++r;
        }
        fRead.store(r, std::memory_order_release);
    }

    /** Audio thread: true when a new one arrived (then current() is it). */
    bool update() noexcept
    {
        if (fPending.load(std::memory_order_relaxed) == nullptr)
            return false;
        // Room to retire the old one first; if not (reclaim() not called for a
        // long while), keep the old one and try next block.
        if (fCurrent != nullptr && fWrite.load(std::memory_order_relaxed) - fRead.load(std::memory_order_acquire) >= kRetire)
            return false;
        T* const fresh = fPending.exchange(nullptr, std::memory_order_acq_rel);
        if (fresh == nullptr)
            return false;
        if (fCurrent != nullptr)
        {
            const uint32_t w = fWrite.load(std::memory_order_relaxed);
            fRetired[w % kRetire] = fCurrent;
            fWrite.store(w + 1, std::memory_order_release);
        }
        fCurrent = fresh;
        return true;
    }

    /** Audio thread. */
    const T* current() const noexcept { return fCurrent; }

private:
    static constexpr uint32_t kRetire = 16;
    std::atomic<T*> fPending { nullptr };
    T* fCurrent = nullptr;
    T* fRetired[kRetire] = {};
    std::atomic<uint32_t> fWrite { 0 }, fRead { 0 };
};

/** A raw MIDI message: [status, data1(, data2)]; 2 bytes for program change and channel pressure. */
struct RawMessage
{
    uint8_t bytes[3] = {0, 0, 0};
    uint8_t size = 0;

    /** From the page's numbers; size 0 when they don't make a message (as the JUCE build's fromVar). */
    static RawMessage from(const double* v, size_t n)
    {
        RawMessage m;
        if (n < 2)
            return m;
        auto clamp = [](double x, int lo, int hi) { return (uint8_t) std::clamp((int) x, lo, hi); };
        m.bytes[0] = clamp(v[0], 0x80, 0xef);
        m.bytes[1] = clamp(v[1], 0, 127);
        const int kind = m.bytes[0] & 0xf0;
        m.size = (kind == 0xc0 || kind == 0xd0) ? 2 : 3;
        if (m.size == 3)
            m.bytes[2] = n >= 3 ? clamp(v[2], 0, 127) : 0;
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

    /** Non-real-time: a clip's events, sorted here; played in the lane's direction. */
    void setEvents(std::vector<Event> events, double lengthBeats, bool loop)
    {
        events.erase(std::remove_if(events.begin(), events.end(),
                                    [](const Event& e) { return e.message.size == 0 || ! (e.beat >= 0.0); }),
                     events.end());
        std::stable_sort(events.begin(), events.end(), [](const Event& a, const Event& b) { return a.beat < b.beat; });
        fBase.events = std::move(events);
        fBase.lengthBeats = lengthBeats;
        fBase.loop = loop;
        fLane.publish(new Lane(directed(fBase, fDirection)));
    }

    /** Non-real-time: the way the events play from now on (as the scheduler's setDirection). */
    void setDirection(Direction d)
    {
        if (d == fDirection)
            return;
        fDirection = d;
        if (! fBase.events.empty())
            fLane.publish(new Lane(directed(fBase, fDirection)));
    }

    /** A lane played in a direction (the header's mapping). */
    static Lane directed(const Lane& base, Direction d)
    {
        const double L = base.lengthBeats;
        if (d == Direction::Forward || ! (L > 0.0) || base.events.empty())
            return base;
        std::vector<Event> back;
        // Each stream's events in order, then each value where its next change was.
        auto key = [](const RawMessage& m) {
            const int kind = m.bytes[0] & 0xf0;
            return (int) m.bytes[0] * 128 + ((kind == 0xb0 || kind == 0xa0) ? m.bytes[1] : 0);
        };
        std::vector<int> keys;
        for (const Event& e : base.events)
            if (e.beat < L && std::find(keys.begin(), keys.end(), key(e.message)) == keys.end())
                keys.push_back(key(e.message));
        for (int k : keys)
        {
            std::vector<const Event*> stream;
            for (const Event& e : base.events)
                if (e.beat < L && key(e.message) == k)
                    stream.push_back(&e);
            for (size_t i = 0; i < stream.size(); ++i)
            {
                const double next = i + 1 < stream.size() ? stream[i + 1]->beat : L;
                back.push_back({ L - next, stream[i]->message });
            }
            if (base.loop && stream.front()->beat > 0.0)
                back.push_back({ L - stream.front()->beat, stream.back()->message });
        }
        std::stable_sort(back.begin(), back.end(), [](const Event& a, const Event& b) { return a.beat < b.beat; });
        Lane lane;
        lane.loop = base.loop;
        if (d == Direction::Reverse)
        {
            lane.lengthBeats = L;
            lane.events = std::move(back);
            return lane;
        }
        lane.lengthBeats = 2.0 * L;
        for (const Event& e : base.events)
            if (e.beat < L)
                lane.events.push_back(e);
        for (Event e : back)
        {
            e.beat += L;
            lane.events.push_back(e);
        }
        return lane;
    }

    /** Non-real-time: a setup goes out once, and only when it differs from the last one sent. */
    void setSetup(std::vector<RawMessage> setup)
    {
        if (sameSetup(setup))
            return;
        fLastSetup = setup;
        fHaveSetup = true;
        fSetup.publish(new std::vector<RawMessage>(std::move(setup)));
    }

    void clear()
    {
        fBase = Lane();
        fLane.publish(new Lane());
    }

    void reclaim()
    {
        fLane.reclaim();
        fSetup.reclaim();
    }

    /** Audio thread, before the notes: a new setup, at the block's start. */
    void processSetup(EventBlock& out) noexcept
    {
        if (fSetup.update())
            for (const RawMessage& m : *fSetup.current())
                out.add(0, m.bytes[0], m.bytes[1], m.bytes[2], m.size, 0);
    }

    /** Audio thread: the events of the block the scheduler just placed at `clipBeat` (-1: not running);
     *  with a direction, the scheduler's travelBeat. */
    void process(double clipBeat, double beatsPerFrame, uint32_t frames, EventBlock& out) noexcept
    {
        fLane.update();
        const Lane* const lane = fLane.current();
        if (lane == nullptr || lane->events.empty() || clipBeat < 0.0 || beatsPerFrame <= 0.0 || frames == 0)
            return;

        const double blockBeats = beatsPerFrame * frames;
        emit(*lane, clipBeat, clipBeat + blockBeats, 0.0, beatsPerFrame, frames, out);
        // A loop wraps inside the block: the clip's start, after its end.
        if (lane->loop && lane->lengthBeats > 0.0 && clipBeat + blockBeats > lane->lengthBeats)
            emit(*lane, 0.0, clipBeat + blockBeats - lane->lengthBeats, lane->lengthBeats - clipBeat,
                 beatsPerFrame, frames, out);
    }

private:
    static void emit(const Lane& lane, double from, double to, double offsetBeats, double beatsPerFrame,
                     uint32_t frames, EventBlock& out) noexcept
    {
        const auto& ev = lane.events;
        auto it = std::lower_bound(ev.begin(), ev.end(), from, [](const Event& e, double b) { return e.beat < b; });
        for (; it != ev.end() && it->beat < to; ++it)
        {
            if (lane.loop && lane.lengthBeats > 0.0 && it->beat >= lane.lengthBeats)
                break;
            // A hair early rather than late: where an event and a note share a
            // beat, rounding must not put the event a frame after the note-on.
            const double f = std::floor((it->beat - from + offsetBeats) / beatsPerFrame - 1e-3);
            const uint32_t at = f <= 0.0 ? 0 : f >= (double) (frames - 1) ? frames - 1 : (uint32_t) f;
            out.add(at, it->message.bytes[0], it->message.bytes[1], it->message.bytes[2], it->message.size, 1);
        }
    }

    bool sameSetup(const std::vector<RawMessage>& s) const
    {
        if (! fHaveSetup)
            return false;
        if (s.size() != fLastSetup.size())
            return false;
        for (size_t i = 0; i < s.size(); ++i)
            if (s[i].size != fLastSetup[i].size || s[i].bytes[0] != fLastSetup[i].bytes[0]
                || s[i].bytes[1] != fLastSetup[i].bytes[1] || s[i].bytes[2] != fLastSetup[i].bytes[2])
                return false;
        return true;
    }

    Lane fBase;                                    // non-real-time: the events as given
    Direction fDirection = Direction::Forward;     // non-real-time
    Handoff<Lane> fLane;
    Handoff<std::vector<RawMessage>> fSetup;
    std::vector<RawMessage> fLastSetup; // non-real-time
    bool fHaveSetup = false;           // non-real-time
};

} // namespace enkerli

#endif // ENKERLI_EXPRESSION_LANE_HPP_INCLUDED
