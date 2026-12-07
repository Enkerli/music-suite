#pragma once
#include <array>
#include <atomic>
#include <juce_audio_processors/juce_audio_processors.h>
#include "MidiClipScheduler.h"
#include "TransportSnapshot.h"
#include "ExpressionLane.h"

// Consort (formerly the Arranger) — the music-suite Consort page as an aumi
// MIDI effect. The AU code (Enke/Arrg) and bundle id (com.enkerli.arranger)
// are kept from the Arranger, so saved sessions and installs carry over.
//
// The page (WebUI/index.html, built from apps/arranger) does all the music:
// progressions, melodies, voicings, counterlines, the taste learning. This
// side does what only a plugin can:
//
//   * plays the chosen version as a host-synced looping clip, one MIDI
//     channel per part (enkerli::MidiClipScheduler), and keeps playing it
//     with the editor closed, because the clip is part of the saved state;
//   * plays the clip's expression with its notes (consort::ExpressionLane):
//     pitch bend, CC74 and channel pressure per channel (per part in a
//     section, per note in MPE), and the setup the synth needs once (the
//     MPE zone, bend ranges), as the page wrote them
//     (docs/CONSORT_EXPRESSION.md);
//   * plays auditions with the host: locked to its PPQ while it plays
//     (the clip's beat 0 on the host's beat 0, so whole-bar clips stay
//     bar-aligned), on its own clock while it is stopped unless the page
//     asks to wait for the host's Play; an audition that was playing with
//     the host waits for it once it stops;
//   * captures notes from MIDI in with their beat positions, so a line (and
//     the chords under it) can be recorded into the page;
//   * keeps the page's whole state in the DAW session.
//
// Threading follows enkerli-juce's discipline: the audio thread never
// blocks, allocates or touches the GUI. Captured notes go through a
// single-producer/single-consumer ring the editor's timer drains.
class ConsortProcessor : public juce::AudioProcessor
{
public:
    ConsortProcessor()
        : juce::AudioProcessor (BusesProperties()) // MIDI effect: no audio buses
    {
    }

    void prepareToPlay (double newSampleRate, int maxBlock) override
    {
        sampleRate = newSampleRate;
        notes.ensureSize ((size_t) juce::jmax (4096, maxBlock * 16)); // the scheduler's block, before the expression
    }
    void releaseResources() override {}

    void processBlock (juce::AudioBuffer<float>& audio, juce::MidiBuffer& midi) override
    {
        audio.clear();
        run (audio.getNumSamples(), midi);
    }

    void processBlock (juce::AudioBuffer<double>& audio, juce::MidiBuffer& midi) override
    {
        audio.clear();
        run (audio.getNumSamples(), midi);
    }

    bool isMidiEffect() const override { return true; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return true; }

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return "Consort"; }
    double getTailLengthSeconds() const override { return 0.0; }

    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}

    // ── Session state: { "v": 1, "ui": <the page's state>, "clip": <the chosen clip> } ──

    void getStateInformation (juce::MemoryBlock& dest) override
    {
        const juce::ScopedLock sl (stateLock);
        auto* obj = new juce::DynamicObject();
        obj->setProperty ("v", 1);
        obj->setProperty ("ui", uiState);
        obj->setProperty ("clip", keptClip);
        const auto json = juce::JSON::toString (juce::var (obj), true);
        dest.replaceAll (json.toRawUTF8(), json.getNumBytesAsUTF8());
    }

    void setStateInformation (const void* data, int size) override
    {
        const auto parsed = juce::JSON::parse (juce::String::fromUTF8 (static_cast<const char*> (data), size));
        const juce::ScopedLock sl (stateLock);
        uiState = parsed.getProperty ("ui", juce::var());
        keptClip = parsed.getProperty ("clip", juce::var());
        // The session plays as soon as it loads, editor open or not.
        if (keptClip.isObject())
        {
            expression.setFromClip (keptClip);
            scheduler.setClip (clipFromVar (keptClip));
        }
        else
        {
            expression.clear();
            scheduler.clear();
        }
    }

    void storeUiState (const juce::var& v)
    {
        const juce::ScopedLock sl (stateLock);
        uiState = v;
    }

    juce::var loadUiState() const
    {
        const juce::ScopedLock sl (stateLock);
        return uiState;
    }

    /** A clip from the page: { notes: [{ startBeat, lengthBeats, pitch, velocity, channel }], lengthBeats, loop, keep,
        events?: [[beat, status, data1, data2], …], setup?: [[status, data1, data2], …] }.
        `keep` marks the chosen version, which the session saves; auditions aren't kept. `events` are the
        expression (bend, CC74, pressure) played with the notes; `setup` goes out once, when it changes. */
    void applyClip (const juce::var& v)
    {
        if (static_cast<bool> (v.getProperty ("keep", false)))
        {
            const juce::ScopedLock sl (stateLock);
            keptClip = v;
        }
        expression.setFromClip (v);
        scheduler.setClip (clipFromVar (v));
    }

    void clearClip()
    {
        {
            const juce::ScopedLock sl (stateLock);
            keptClip = juce::var();
        }
        expression.clear();
        scheduler.clear();
    }

    /** Play without the host's transport (recording over the chords), at the page's tempo. */
    void setFreeRun (bool on, double bpm)
    {
        setTempo (bpm);
        freeRun.store (on, std::memory_order_relaxed);
        updateClock();
    }

    /** An audition starts or stops. While the host plays it plays with the host;
        while the host is stopped it runs on its own clock (at `bpm`), unless
        waitForHost is set: then it waits, silent, for the host's Play. */
    void setAudition (bool on, double bpm)
    {
        setTempo (bpm);
        auditioning.store (on, std::memory_order_relaxed);
        auditionFree.store (on && ! waitForHost.load (std::memory_order_relaxed)
                                && ! transport.isPlaying(),
                            std::memory_order_relaxed);
        updateClock();
    }

    /** Wait for the host's Play instead of running on the plugin's own clock. */
    void setWaitForHost (bool wait)
    {
        waitForHost.store (wait, std::memory_order_relaxed);
        if (wait)
            auditionFree.store (false, std::memory_order_relaxed);
        updateClock();
    }

    /** Where an audition is: "off", "host" (playing with the host), "free" (its own clock) or "waiting". */
    juce::String auditionState() const
    {
        if (! auditioning.load (std::memory_order_relaxed)) return "off";
        if (transport.isPlaying()) return "host";
        return auditionFree.load (std::memory_order_relaxed) ? "free" : "waiting";
    }

    /** Start (or stop) a recording: the free clock restarts at beat 0, in step with a free-running clip. */
    void setRecording (bool on, double bpm)
    {
        if (bpm > 0.0)
            fallbackBpm.store (bpm, std::memory_order_relaxed);
        if (on)
            restartClock.store (true, std::memory_order_release);
    }

    // ── Captured MIDI in, for the editor's timer ──

    struct Captured
    {
        double beat;   // host beat (PPQ) while the host plays, else the free clock
        int note;
        int velocity;  // 0 for a note-off
        bool on;
    };

    /** Message thread: move pending captured notes into `out` (cleared first). */
    void drainCaptured (std::vector<Captured>& out)
    {
        out.clear();
        int r = readPos.load (std::memory_order_relaxed);
        const int w = writePos.load (std::memory_order_acquire);
        while (r != w)
        {
            out.push_back (ring[(size_t) r]);
            r = (r + 1) % capacity;
        }
        readPos.store (r, std::memory_order_release);
    }

    enkerli::MidiClipScheduler scheduler;
    enkerli::TransportSnapshot transport;

private:
    void run (int numSamples, juce::MidiBuffer& midi)
    {
        if (numSamples > 0)
            lastBlockSize = numSamples;
        transport.capture (getPlayHead());
        // The host stopping ends an audition's own clock: it waits for the
        // host's next Play (or for Play on the page) rather than carrying on.
        const bool hostPlaying = transport.isPlaying();
        if (hostWasPlaying && ! hostPlaying && auditionFree.exchange (false, std::memory_order_relaxed))
            updateClock();
        hostWasPlaying = hostPlaying;
        // Capture what's played in BEFORE the scheduler adds its own notes;
        // incoming notes still pass through.
        capture (midi, lastBlockSize);
        // The setup first; then the block's expression, placed where the scheduler
        // put the clip, ahead of its notes (a note's bend and pressure before its note-on).
        expression.processSetup (midi);
        notes.clear();
        scheduler.process (getPlayHead(), sampleRate, lastBlockSize, notes);
        expression.process (scheduler.getClipBeat(), currentBpm() / 60.0 / sampleRate, lastBlockSize, midi);
        midi.addEvents (notes, 0, -1, 0);
    }

    /** The tempo the scheduler is running at: the host's, else the page's. */
    double currentBpm() const
    {
        if (auto* head = getPlayHead())
            if (auto pos = head->getPosition())
                if (auto b = pos->getBpm())
                    return *b;
        return fallbackBpm.load (std::memory_order_relaxed);
    }

    void capture (const juce::MidiBuffer& midi, int numSamples) noexcept
    {
        double bpm = fallbackBpm.load (std::memory_order_relaxed);
        bool playing = false;
        double ppq = 0.0;
        if (auto* head = getPlayHead())
        {
            if (auto pos = head->getPosition())
            {
                playing = pos->getIsPlaying();
                if (auto b = pos->getBpm()) bpm = *b;
                if (auto p = pos->getPpqPosition()) ppq = *p;
            }
        }
        if (restartClock.exchange (false, std::memory_order_acq_rel))
            freeClock = 0.0;
        const double beatsPerSample = bpm / 60.0 / sampleRate;
        const double base = playing ? ppq : freeClock;

        for (const auto meta : midi)
        {
            const auto m = meta.getMessage();
            const double beat = base + meta.samplePosition * beatsPerSample;
            if (m.isNoteOn())
                push ({ beat, m.getNoteNumber(), m.getVelocity(), true });
            else if (m.isNoteOff())
                push ({ beat, m.getNoteNumber(), 0, false });
        }
        freeClock += numSamples * beatsPerSample;
    }

    void push (const Captured& c) noexcept
    {
        const int w = writePos.load (std::memory_order_relaxed);
        const int next = (w + 1) % capacity;
        if (next == readPos.load (std::memory_order_acquire))
            return; // full: drop the newest (the page closes notes left open)
        ring[(size_t) w] = c;
        writePos.store (next, std::memory_order_release);
    }

    void setTempo (double bpm)
    {
        if (bpm > 0.0)
        {
            scheduler.setFallbackBpm (bpm);
            fallbackBpm.store (bpm, std::memory_order_relaxed);
        }
    }

    void updateClock()
    {
        scheduler.setRunWithoutTransport (freeRun.load (std::memory_order_relaxed)
                                          || auditionFree.load (std::memory_order_relaxed));
    }

    static enkerli::MidiClipScheduler::Clip clipFromVar (const juce::var& v)
    {
        enkerli::MidiClipScheduler::Clip clip;
        clip.lengthBeats = static_cast<double> (v.getProperty ("lengthBeats", 0.0));
        clip.loop = static_cast<bool> (v.getProperty ("loop", true));
        if (auto* arr = v.getProperty ("notes", juce::var()).getArray())
        {
            for (const auto& n : *arr)
            {
                enkerli::ClipNote note;
                note.startBeat = static_cast<double> (n.getProperty ("startBeat", 0.0));
                note.lengthBeats = static_cast<double> (n.getProperty ("lengthBeats", 1.0));
                note.pitch = juce::jlimit (0, 127, static_cast<int> (n.getProperty ("pitch", 60)));
                note.velocity = juce::jlimit (1, 127, static_cast<int> (n.getProperty ("velocity", 96)));
                note.channel = juce::jlimit (1, 16, static_cast<int> (n.getProperty ("channel", 1)));
                clip.notes.push_back (note);
            }
        }
        return clip;
    }

    double sampleRate = 44100.0;
    int lastBlockSize = 512;

    consort::ExpressionLane expression;
    juce::MidiBuffer notes; // the scheduler's output for a block, sent after the expression

    juce::var uiState, keptClip;
    juce::CriticalSection stateLock;

    // Capture: the free clock (audio thread only) and the ring.
    static constexpr int capacity = 2048;
    std::array<Captured, (size_t) capacity> ring {};
    std::atomic<int> writePos { 0 }, readPos { 0 };
    std::atomic<bool> restartClock { false };
    std::atomic<double> fallbackBpm { 120.0 };
    double freeClock = 0.0;

    // Who runs the clip while the host is stopped.
    std::atomic<bool> freeRun { false }, auditioning { false }, auditionFree { false }, waitForHost { false };
    bool hostWasPlaying = false; // audio thread only

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (ConsortProcessor)
};
