// Headless checks of the Consort processor: what the plugin does with no
// page and no DAW. Build with -DCONSORT_BUILD_TESTS=ON and run
// ConsortProcessorTests; it prints each check and exits non-zero on a
// failure. The editor (the WebView) isn't built here.
#include <cmath>
#include <iostream>
#include <vector>
#include <set>
#include "../Source/PluginProcessor.h"

juce::AudioProcessorEditor* ConsortProcessor::createEditor() { return nullptr; }

namespace
{
int failures = 0;

void check (bool ok, const juce::String& what)
{
    std::cout << (ok ? "  ok    " : "  FAIL  ") << what << "\n";
    if (! ok)
        ++failures;
}

struct FakeHead : juce::AudioPlayHead
{
    bool playing = false;
    double bpm = 120.0, ppq = 0.0;
    juce::Optional<PositionInfo> getPosition() const override
    {
        PositionInfo p;
        p.setIsPlaying (playing);
        p.setBpm (bpm);
        p.setPpqPosition (ppq);
        return p;
    }
};

juce::var note (double start, double length, int pitch, int channel)
{
    auto* n = new juce::DynamicObject();
    n->setProperty ("startBeat", start);
    n->setProperty ("lengthBeats", length);
    n->setProperty ("pitch", pitch);
    n->setProperty ("velocity", 90);
    n->setProperty ("channel", channel);
    return juce::var (n);
}

juce::var clip (std::initializer_list<juce::var> notes, double length, bool keep)
{
    juce::Array<juce::var> arr;
    for (const auto& n : notes)
        arr.add (n);
    auto* c = new juce::DynamicObject();
    c->setProperty ("notes", arr);
    c->setProperty ("lengthBeats", length);
    c->setProperty ("loop", true);
    c->setProperty ("keep", keep);
    return juce::var (c);
}

/** Run `blocks` blocks; collect note-ons as (channel, pitch). */
std::set<std::pair<int, int>> run (ConsortProcessor& p, FakeHead& head, int blocks, int size = 512)
{
    std::set<std::pair<int, int>> ons;
    juce::AudioBuffer<float> audio (0, size);
    for (int b = 0; b < blocks; ++b)
    {
        juce::MidiBuffer midi;
        p.processBlock (audio, midi);
        for (const auto m : midi)
            if (m.getMessage().isNoteOn())
                ons.insert ({ m.getMessage().getChannel(), m.getMessage().getNoteNumber() });
        if (head.playing)
            head.ppq += size * head.bpm / 60.0 / 48000.0;
    }
    return ons;
}

/** Run `blocks` blocks; the host beat (PPQ) of each note-on of `pitch` while the host plays. */
std::vector<double> onsetsAt (ConsortProcessor& p, FakeHead& head, int blocks, int pitch, int size = 512)
{
    std::vector<double> at;
    juce::AudioBuffer<float> audio (0, size);
    const double perSample = head.bpm / 60.0 / 48000.0;
    for (int b = 0; b < blocks; ++b)
    {
        juce::MidiBuffer midi;
        p.processBlock (audio, midi);
        for (const auto m : midi)
            if (m.getMessage().isNoteOn() && m.getMessage().getNoteNumber() == pitch && head.playing)
                at.push_back (head.ppq + m.samplePosition * perSample);
        if (head.playing)
            head.ppq += size * perSample;
    }
    return at;
}

/** [a, b, c…] as a var. */
juce::var arr (std::initializer_list<double> xs)
{
    juce::Array<juce::var> a;
    for (auto x : xs)
        a.add (x);
    return juce::var (a);
}

/** A clip with expression: `events` ([[beat, status, d1, d2], …]) and `setup`. */
juce::var withExpression (juce::var c, std::initializer_list<juce::var> events, juce::var setup = {})
{
    juce::Array<juce::var> ev;
    for (const auto& e : events)
        ev.add (e);
    c.getDynamicObject()->setProperty ("events", ev);
    if (! setup.isVoid())
        c.getDynamicObject()->setProperty ("setup", setup);
    return c;
}

/** Every MIDI message out of `blocks` blocks, with its absolute sample. */
std::vector<std::pair<long, juce::MidiMessage>> messages (ConsortProcessor& p, FakeHead& head, int blocks, int size = 512)
{
    std::vector<std::pair<long, juce::MidiMessage>> out;
    juce::AudioBuffer<float> audio (0, size);
    for (int b = 0; b < blocks; ++b)
    {
        juce::MidiBuffer midi;
        p.processBlock (audio, midi);
        for (const auto m : midi)
            out.push_back ({ (long) b * size + m.samplePosition, m.getMessage() });
        if (head.playing)
            head.ppq += size * head.bpm / 60.0 / 48000.0;
    }
    return out;
}

juce::String savedJson (ConsortProcessor& p)
{
    juce::MemoryBlock mb;
    p.getStateInformation (mb);
    return mb.toString();
}
} // namespace

int main()
{
    juce::ScopedJuceInitialiser_GUI juce; // juce::var/JSON need nothing more, but keep JUCE happy

    std::cout << "Consort processor\n";
    FakeHead head;

    {
        ConsortProcessor p;
        p.setPlayHead (&head);
        p.prepareToPlay (48000.0, 512);

        // The chosen version: three parts on channels 1-3, and the chords on 16.
        p.applyClip (clip ({ note (0, 1, 72, 1), note (0, 1, 67, 2), note (0, 1, 60, 3), note (0, 4, 48, 16) }, 4, true));
        check (run (p, head, 20).empty(), "silent while the host is stopped");

        p.setFreeRun (true, 120.0);
        auto ons = run (p, head, 20);
        check (ons.count ({ 1, 72 }) && ons.count ({ 2, 67 }) && ons.count ({ 3, 60 }) && ons.count ({ 16, 48 }),
               "free run plays every part on its own channel");
        p.setFreeRun (false, 0.0);

        // An audition replaces what plays, not what the session keeps.
        p.applyClip (clip ({ note (0, 1, 84, 1) }, 4, false));
        const auto saved = juce::JSON::parse (savedJson (p));
        const auto* kept = saved.getProperty ("clip", {}).getProperty ("notes", {}).getArray();
        check (kept != nullptr && kept->size() == 4, "an audition leaves the kept clip alone");

        // The page's state round-trips untouched.
        auto* ui = new juce::DynamicObject();
        ui->setProperty ("v", 1);
        ui->setProperty ("chords", "Dm7 | G7 | Cmaj7");
        p.storeUiState (juce::var (ui));
        p.applyClip (clip ({ note (0, 1, 72, 1), note (0, 1, 67, 2), note (0, 1, 60, 3), note (0, 4, 48, 16) }, 4, true));

        juce::MemoryBlock mb;
        p.getStateInformation (mb);

        // A new instance (a session reopening): it plays with the host, editor closed.
        ConsortProcessor q;
        FakeHead host;
        host.playing = true;
        q.setPlayHead (&host);
        q.prepareToPlay (48000.0, 512);
        q.setStateInformation (mb.getData(), (int) mb.getSize());
        check (q.loadUiState().getProperty ("chords", {}).toString() == "Dm7 | G7 | Cmaj7", "the page's state comes back");
        ons = run (q, host, 20);
        check (ons.count ({ 1, 72 }) && ons.count ({ 16, 48 }), "a reopened session plays with the host, no editor");

        q.clearClip();
        check (! juce::JSON::parse (savedJson (q)).getProperty ("clip", {}).isObject(), "nothing chosen: nothing kept");
        check (run (q, host, 20).empty(), "nothing chosen: silent");
    }

    {
        // Capture: beats from the host's PPQ while it plays.
        ConsortProcessor p;
        FakeHead host;
        host.playing = true;
        host.ppq = 8.0;
        p.setPlayHead (&host);
        p.prepareToPlay (48000.0, 48000);
        juce::AudioBuffer<float> audio (0, 48000);
        juce::MidiBuffer in;
        in.addEvent (juce::MidiMessage::noteOn (1, 64, (juce::uint8) 100), 24000); // half a second in, at 120 BPM: beat 9
        in.addEvent (juce::MidiMessage::noteOff (1, 64), 36000);
        p.processBlock (audio, in);
        std::vector<ConsortProcessor::Captured> got;
        p.drainCaptured (got);
        check (got.size() == 2 && std::abs (got[0].beat - 9.0) < 1e-9 && got[0].on && got[0].velocity == 100
                   && std::abs (got[1].beat - 9.5) < 1e-9 && ! got[1].on,
               "captured notes carry the host's beat");
        bool passed = false;
        for (const auto m : in)
            passed |= m.getMessage().isNoteOn() && m.getMessage().getNoteNumber() == 64;
        check (passed, "played notes still pass through");

        // With the host stopped, a recording counts from its own start.
        host.playing = false;
        host.bpm = 60.0; // hosts report a tempo while stopped; the clock follows it
        p.setRecording (true, 60.0);
        juce::MidiBuffer none;
        p.processBlock (audio, none); // one second at 60 BPM: one beat
        juce::MidiBuffer in2;
        in2.addEvent (juce::MidiMessage::noteOn (1, 67, (juce::uint8) 80), 12000);
        p.processBlock (audio, in2);
        p.drainCaptured (got);
        check (got.size() == 1 && std::abs (got[0].beat - 1.25) < 1e-9, "host stopped: beats from the recording's start");
    }

    {
        // Auditions follow the host.
        ConsortProcessor p;
        FakeHead host;
        p.setPlayHead (&host);
        p.prepareToPlay (48000.0, 512);
        // One note on beat 2 of a one-bar clip.
        p.applyClip (clip ({ note (2, 1, 70, 1) }, 4, false));
        p.setAudition (true, 120.0);
        check (run (p, host, 200).count ({ 1, 70 }) == 1, "host stopped: an audition runs on its own clock");
        check (p.auditionState() == "free", "  ...and says so");

        // The host starts at bar 3 (beat 8): the audition locks to its beats.
        host.playing = true;
        host.ppq = 8.0;
        const auto at = onsetsAt (p, host, 200, 70);
        bool locked = ! at.empty();
        for (auto b : at)
            locked &= std::abs (std::fmod (b, 4.0) - 2.0) < 1e-3;
        check (locked && std::abs (at.front() - 10.0) < 1e-3, "the host starts: the audition locks to its PPQ, bar-aligned");
        check (p.auditionState() == "host", "  ...and says so");

        // The host stops: the audition waits for it instead of running on.
        host.playing = false;
        run (p, host, 2);
        check (run (p, host, 200).empty() && p.auditionState() == "waiting", "the host stops: the audition waits for its Play");
        host.playing = true;
        check (! onsetsAt (p, host, 200, 70).empty(), "  ...and plays again with it");
        host.playing = false;
        run (p, host, 2);

        // Waiting for the host's Play instead of the plugin's own clock.
        p.setAudition (false, 0.0);
        p.setWaitForHost (true);
        p.setAudition (true, 120.0);
        check (run (p, host, 200).empty() && p.auditionState() == "waiting", "wait for the host: silent while it is stopped");
        host.playing = true;
        host.ppq = 0.0;
        const auto first = onsetsAt (p, host, 200, 70);
        check (! first.empty() && std::abs (first.front() - 2.0) < 1e-3, "  ...and in time with it once it plays");
        p.setAudition (false, 0.0);
        check (p.auditionState() == "off", "stopping an audition");
    }

    {
        // Expression (docs/CONSORT_EXPRESSION.md): bend, CC74 and pressure with the notes.
        ConsortProcessor p;
        FakeHead host;
        p.setPlayHead (&host);
        p.prepareToPlay (48000.0, 512);
        juce::Array<juce::var> setup;
        setup.add (arr ({ 0xb0, 101, 0 }));
        setup.add (arr ({ 0xb0, 100, 6 }));
        setup.add (arr ({ 0xb0, 6, 14 }));
        // A note on channel 2 at beat 0; its bend and pressure at beat 0, a bend at beat 0.5 and at beat 1.5.
        auto c = withExpression (clip ({ note (0, 2, 64, 2) }, 2, false),
                                 { arr ({ 0, 0xe1, 0, 72 }), arr ({ 0, 0xd1, 100 }), arr ({ 0.5, 0xe1, 0, 66 }), arr ({ 1.5, 0xe1, 0, 60 }) },
                                 juce::var (setup));
        p.applyClip (c);
        p.setFreeRun (true, 120.0);
        // 120 BPM at 48 kHz: 24000 samples a beat; 3 loops of the two-beat clip = 144000 samples.
        const auto out = messages (p, host, 290);
        int setupCount = 0, ons = 0, onsBent = 0;
        bool pressureTwoBytes = false, halfBeat = false;
        int bend = -1; // channel 2's bend as the synth has it
        for (const auto& [at, m] : out)
        {
            if (m.isController() && m.getControllerNumber() == 100 && m.getControllerValue() == 6) ++setupCount;
            if (m.isPitchWheel() && m.getChannel() == 2) bend = m.getPitchWheelValue();
            if (m.isNoteOn()) { ++ons; if (bend == 72 * 128) ++onsBent; }
            if (m.isChannelPressure() && m.getChannel() == 2 && m.getChannelPressureValue() == 100) pressureTwoBytes = m.getRawDataSize() == 2;
            if (m.isPitchWheel() && m.getPitchWheelValue() == 66 * 128 && std::abs ((double) (at % 48000) - 12000.0) <= 1.0) halfBeat = true;
        }
        check (setupCount == 1 && out.front().second.isController(), "the setup goes out once, first");
        check (ons >= 3 && onsBent == ons, "a note's bend comes before its note-on, every loop");
        check (pressureTwoBytes, "channel pressure is a two-byte message");
        check (halfBeat, "events land on their beat");

        // The same setup again: not sent again; another one: sent.
        p.applyClip (c);
        int again = 0;
        for (const auto& [at, m] : messages (p, host, 10))
            again += m.isController() && m.getControllerNumber() == 100;
        check (again == 0, "an unchanged setup isn't sent again");

        // With the host: events follow its PPQ like the notes.
        p.setFreeRun (false, 0.0);
        host.playing = true;
        host.ppq = 4.0;
        bool locked = false, any = false;
        for (const auto& [at, m] : messages (p, host, 100))
            if (m.isPitchWheel() && m.getPitchWheelValue() == 60 * 128)
            {
                any = true;
                const double beat = 4.0 + at * 120.0 / 60.0 / 48000.0;
                locked = std::abs (std::fmod (beat, 2.0) - 1.5) < 1e-3;
            }
        check (any && locked, "with the host, events follow its beats");

        // A clip without events plays as before: notes only.
        p.applyClip (clip ({ note (0, 1, 60, 1) }, 2, false));
        bool controllers = false;
        for (const auto& [at, m] : messages (p, host, 100))
            controllers |= m.isPitchWheel() || m.isChannelPressure();
        check (! controllers, "a clip without events sends no controllers");
    }

    std::cout << (failures == 0 ? "all passed\n" : "FAILED\n");
    return failures == 0 ? 0 : 1;
}
