#pragma once
#include <array>
#include <atomic>
#include <juce_audio_processors/juce_audio_processors.h>
#include "MidiClipScheduler.h"
#include "TransportSnapshot.h"

// Arranger — the music-suite Arranger page as an aumi MIDI effect.
//
// The page (WebUI/index.html, built from apps/arranger) does all the music:
// progressions, melodies, voicings, counterlines, the taste learning. This
// side does what only a plugin can:
//
//   * plays the chosen version as a host-synced looping clip, one MIDI
//     channel per part (enkerli::MidiClipScheduler), and keeps playing it
//     with the editor closed, because the clip is part of the saved state;
//   * runs that clip (or an audition) on its own clock when the host is
//     stopped, so versions can be heard without pressing the DAW's play;
//   * captures notes from MIDI in with their beat positions, so a line (and
//     the chords under it) can be recorded into the page;
//   * keeps the page's whole state in the DAW session.
//
// Threading follows enkerli-juce's discipline: the audio thread never
// blocks, allocates or touches the GUI. Captured notes go through a
// single-producer/single-consumer ring the editor's timer drains.
class ArrangerProcessor : public juce::AudioProcessor
{
public:
    ArrangerProcessor()
        : juce::AudioProcessor (BusesProperties()) // MIDI effect: no audio buses
    {
    }

    void prepareToPlay (double newSampleRate, int) override { sampleRate = newSampleRate; }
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

    const juce::String getName() const override { return "Arranger"; }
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
            scheduler.setClip (clipFromVar (keptClip));
        else
            scheduler.clear();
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

    /** A clip from the page: { notes: [{ startBeat, lengthBeats, pitch, velocity, channel }], lengthBeats, loop, keep }.
        `keep` marks the chosen version, which the session saves; auditions aren't kept. */
    void applyClip (const juce::var& v)
    {
        if (static_cast<bool> (v.getProperty ("keep", false)))
        {
            const juce::ScopedLock sl (stateLock);
            keptClip = v;
        }
        scheduler.setClip (clipFromVar (v));
    }

    void clearClip()
    {
        {
            const juce::ScopedLock sl (stateLock);
            keptClip = juce::var();
        }
        scheduler.clear();
    }

    /** Play without the host's transport (auditions, recording over the chords), at the page's tempo. */
    void setFreeRun (bool on, double bpm)
    {
        if (bpm > 0.0)
        {
            scheduler.setFallbackBpm (bpm);
            fallbackBpm.store (bpm, std::memory_order_relaxed);
        }
        scheduler.setRunWithoutTransport (on);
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
        // Capture what's played in BEFORE the scheduler adds its own notes;
        // incoming notes still pass through.
        capture (midi, lastBlockSize);
        scheduler.process (getPlayHead(), sampleRate, lastBlockSize, midi);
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

    juce::var uiState, keptClip;
    juce::CriticalSection stateLock;

    // Capture: the free clock (audio thread only) and the ring.
    static constexpr int capacity = 2048;
    std::array<Captured, (size_t) capacity> ring {};
    std::atomic<int> writePos { 0 }, readPos { 0 };
    std::atomic<bool> restartClock { false };
    std::atomic<double> fallbackBpm { 120.0 };
    double freeClock = 0.0;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (ArrangerProcessor)
};
