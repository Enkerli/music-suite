/*
 * ClipScheduler: host-synced playback of a beat-positioned MIDI clip, with no
 * framework. A port of enkerli-juce's MidiClipScheduler for DPF (and anything
 * else), keeping its behaviour and fixing what the port audit found:
 *
 *   - nothing allocates or frees on the audio thread: active notes live in a
 *     fixed array, and a replaced clip is handed back to the non-real-time
 *     side to delete (reclaim());
 *   - no std::atomic_* on shared_ptr (not lock-free in libstdc++): clips are
 *     published by exchanging a raw pointer;
 *   - a note shorter than a block gets its note-off in that block, not the next;
 *   - a note starting on a pitch and channel still sounding retriggers it
 *     (off, then on) instead of being cut by the older note's off;
 *   - events come out sorted by frame, offs before expression before ons at
 *     the same frame, because DPF's writeMidiEvent doesn't sort (JUCE's
 *     MidiBuffer did).
 *
 * Groups (GloriArp's tap-to-play): each note may carry a group, and the
 * scheduler can play one group at a time. A clip then holds several loops
 * of the same length, one per memorized chord, all sharing one rhythm; a tap
 * switches the group mid-loop. The switch ends what was sounding and strikes
 * the new group's notes that are under way at that point, so the new chord
 * sounds at once instead of waiting for its next hit. By default every group
 * plays (kAllGroups), so a clip without groups (Consort's) is unaffected.
 *
 * Slides (GloriArp's): a note may carry a portamento time (glideMs). A note
 * with one sends standard MIDI portamento just before its note-on, as the
 * suite's .mid writer and `msuite play` do: CC65 on and CC5 for the time
 * when it slides in, CC65 off when it doesn't. A note without one (the
 * default, and every note of Consort's) sends nothing, so a synth's own
 * portamento setting is left alone.
 *
 * Channels are 0-15 here. The page speaks 1-16 for notes; convert at the
 * boundary (ClipNote::fromPage), nowhere else.
 *
 * Threads: setClip()/reclaim() on one non-real-time thread; process() on the
 * audio thread. One writer each side.
 */

#ifndef ENKERLI_CLIP_SCHEDULER_HPP_INCLUDED
#define ENKERLI_CLIP_SCHEDULER_HPP_INCLUDED

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <memory>
#include <vector>

namespace enkerli {

struct ClipNote
{
    double startBeat = 0.0;
    double lengthBeats = 1.0;
    uint8_t pitch = 60;
    uint8_t velocity = 96;
    uint8_t channel = 0; // 0-15
    uint8_t group = 0;   // which loop it belongs to, when the clip holds several (see Groups above)
    int16_t glideMs = -1; // portamento sent before the note (see Slides above): -1 none, 0 off, >0 on for this long

    /** CC5's value for a portamento time: 0-127 over 0-2000 ms, as the suite's .mid writer scales it. */
    static uint8_t portamentoTime(int ms) noexcept
    {
        return (uint8_t) std::clamp((int) std::lround(ms / 2000.0 * 127.0), 0, 127);
    }

    /** From the page's convention (channel 1-16), clamped as the JUCE build clamps. */
    static ClipNote fromPage(double start, double length, int pitch, int velocity, int channel1to16)
    {
        ClipNote n;
        n.startBeat = start;
        n.lengthBeats = length;
        n.pitch = (uint8_t) std::clamp(pitch, 0, 127);
        n.velocity = (uint8_t) std::clamp(velocity, 1, 127);
        n.channel = (uint8_t) (std::clamp(channel1to16, 1, 16) - 1);
        return n;
    }
};

struct Clip
{
    std::vector<ClipNote> notes;
    double lengthBeats = 0.0;
    bool loop = true;
};

/** What the host says this block, already read from its time position. */
struct Transport
{
    bool valid = false;   // false: no host transport at all (the iPad app)
    bool playing = false;
    double ppq = 0.0;     // beat at the block's first frame
    double bpm = 120.0;
};

struct MidiEvent
{
    uint32_t frame = 0;
    uint8_t data[3] = {0, 0, 0};
    uint8_t size = 3;
    uint8_t order = 0;    // 0 note-off, 1 expression, 2 note-on: tie-break within a frame
};

/** A block's events, fixed capacity, sorted before they leave. */
class EventBlock
{
public:
    static constexpr uint32_t kCapacity = 2048;

    void clear() noexcept { fCount = 0; fDropped = 0; }

    void add(uint32_t frame, uint8_t s, uint8_t d1, uint8_t d2, uint8_t size, uint8_t order) noexcept
    {
        if (fCount == kCapacity) { ++fDropped; return; }
        MidiEvent& e = fEvents[fCount++];
        e.frame = frame; e.data[0] = s; e.data[1] = d1; e.data[2] = d2; e.size = size; e.order = order;
    }

    /** Stable insertion sort by (frame, order): no allocation, and blocks are small and nearly sorted. */
    void sort() noexcept
    {
        for (uint32_t i = 1; i < fCount; ++i)
        {
            const MidiEvent e = fEvents[i];
            uint32_t j = i;
            while (j > 0 && (fEvents[j - 1].frame > e.frame
                             || (fEvents[j - 1].frame == e.frame && fEvents[j - 1].order > e.order)))
            {
                fEvents[j] = fEvents[j - 1];
                --j;
            }
            fEvents[j] = e;
        }
    }

    uint32_t size() const noexcept { return fCount; }
    uint32_t dropped() const noexcept { return fDropped; }
    const MidiEvent& operator[](uint32_t i) const noexcept { return fEvents[i]; }

private:
    MidiEvent fEvents[kCapacity];
    uint32_t fCount = 0, fDropped = 0;
};

class ClipScheduler
{
public:
    static constexpr int kMaxActive = 512;
    /** selectGroup(): play every note, whatever its group (the default). */
    static constexpr int kAllGroups = -1;
    /** selectGroup(): play nothing (a rest), since no note is in this group. */
    static constexpr int kSilentGroup = 255;

    ClipScheduler() = default;
    ~ClipScheduler()
    {
        delete fPending.exchange(nullptr);
        delete fDeferred;
        delete fCurrent;
        reclaim();
    }
    ClipScheduler(const ClipScheduler&) = delete;
    ClipScheduler& operator=(const ClipScheduler&) = delete;

    // ---- non-real-time side ------------------------------------------------

    /** Takes effect at the next block. An unplayed pending clip is replaced. */
    void setClip(Clip clip)
    {
        reclaim();
        Clip* const fresh = new Clip(std::move(clip));
        delete fPending.exchange(fresh, std::memory_order_acq_rel); // the audio thread never took it
    }

    void clear() { setClip(Clip{}); }

    /** Delete clips the audio thread has finished with. Call from setClip and from any idle timer. */
    void reclaim()
    {
        uint32_t r = fRetireRead.load(std::memory_order_relaxed);
        const uint32_t w = fRetireWrite.load(std::memory_order_acquire);
        while (r != w)
        {
            delete fRetired[r % kRetire];
            fRetired[r % kRetire] = nullptr;
            ++r;
        }
        fRetireRead.store(r, std::memory_order_release);
    }

    void setFallbackBpm(double bpm) noexcept { if (bpm > 0.0) fFallbackBpm.store(bpm, std::memory_order_relaxed); }
    void setRunWithoutTransport(bool run) noexcept { fFreeRun.store(run, std::memory_order_relaxed); }

    /** Move the free-running clock to `beat` (clip beats) at the next block: the page's scrubbing.
        While the host plays, its position rules and this is dropped. */
    void seek(double beat) noexcept { fSeek.store(beat < 0.0 ? 0.0 : beat, std::memory_order_relaxed); }

    /**
     * Play only the notes of group `g` from the next block (kAllGroups for
     * every note, kSilentGroup for none). Any thread; the audio thread picks
     * it up at its next block.
     */
    void selectGroup(int g) noexcept { fWantGroup.store(g, std::memory_order_relaxed); }
    /** The group asked for last (the audio thread switches to it at its next block). */
    int selectedGroup() const noexcept { return fWantGroup.load(std::memory_order_relaxed); }

    /** Clip-relative beat for the page's chord-following; -1 when not running. */
    double clipBeat() const noexcept { return fClipBeat.load(std::memory_order_relaxed); }

    /** The tempo the last block ran at (host's, else fallback). */
    double runningBpm() const noexcept { return fRunningBpm.load(std::memory_order_relaxed); }

    // ---- audio thread ------------------------------------------------------

    void process(const Transport& t, double sampleRate, uint32_t frames, EventBlock& out) noexcept
    {
        takePending(out);

        double bpm = fFallbackBpm.load(std::memory_order_relaxed);
        const bool hostPlaying = t.valid && t.playing;
        if (t.valid && t.bpm > 0.0)
            bpm = t.bpm;
        fRunningBpm.store(bpm, std::memory_order_relaxed);

        if (fCurrent == nullptr || fCurrent->notes.empty() || fCurrent->lengthBeats <= 0.0 || frames == 0 || sampleRate <= 0.0)
        {
            fClipBeat.store(-1.0, std::memory_order_relaxed);
            return;
        }

        const bool running = hostPlaying || fFreeRun.load(std::memory_order_relaxed);
        if (! running)
        {
            fGroup = fWantGroup.load(std::memory_order_relaxed);
            if (fWasRunning)
                flushActive(out, 0);
            fWasRunning = false;
            fPositionValid = false;
            fClipBeat.store(-1.0, std::memory_order_relaxed);
            return;
        }

        const double beatsPerFrame = bpm / 60.0 / sampleRate;
        const double blockBeats = beatsPerFrame * frames;

        double blockStart;
        if (hostPlaying)
        {
            blockStart = t.ppq;
            // A jump (loop, relocate) invalidates held notes.
            if (fPositionValid && std::abs(t.ppq - fExpectedNext) > blockBeats)
                flushActive(out, 0);
            fSeek.store(-1.0, std::memory_order_relaxed);
        }
        else
        {
            // A new clip while running (a change heard at once) keeps its place; a new start begins at 0.
            if (! fPositionValid && ! fWasRunning)
                fInternalBeat = 0.0;
            const double to = fSeek.exchange(-1.0, std::memory_order_relaxed);
            if (to >= 0.0)
            {
                flushActive(out, 0);
                fInternalBeat = to;
            }
            if (fCurrent->loop && fInternalBeat >= fCurrent->lengthBeats)
                fInternalBeat = std::fmod(fInternalBeat, fCurrent->lengthBeats);
            blockStart = fInternalBeat;
        }
        const double blockEnd = blockStart + blockBeats;
        const int want = fWantGroup.load(std::memory_order_relaxed);
        if (want != fGroup)
        {
            fGroup = want;
            flushActive(out, 0);
            restrike(blockStart, out);
        }

        const double wrapped = fCurrent->loop ? std::fmod(std::max(0.0, blockStart), fCurrent->lengthBeats) : blockStart;
        fClipBeat.store(wrapped, std::memory_order_relaxed);

        emitWindow(blockStart, blockEnd, beatsPerFrame, frames, out);

        fInternalBeat = blockEnd;
        fExpectedNext = blockEnd;
        fPositionValid = true;
        fWasRunning = true;
    }

    /** All sounding notes off at `frame` (deactivate, stop, a clip swap). */
    void panic(EventBlock& out, uint32_t frame = 0) noexcept { flushActive(out, frame); }

    int activeCount() const noexcept { return fActiveCount; }

private:
    struct Active { uint8_t pitch, channel; double offBeat; };

    void takePending(EventBlock& out) noexcept
    {
        if (fDeferred == nullptr)
            fDeferred = fPending.exchange(nullptr, std::memory_order_acq_rel);
        if (fDeferred == nullptr)
            return;
        // Retire the old clip first; if the retire ring is full (reclaim() not
        // called for a long while), keep playing the old one and try next block.
        if (fCurrent != nullptr)
        {
            const uint32_t w = fRetireWrite.load(std::memory_order_relaxed);
            if (w - fRetireRead.load(std::memory_order_acquire) >= kRetire)
                return;
            fRetired[w % kRetire] = fCurrent;
            fRetireWrite.store(w + 1, std::memory_order_release);
        }
        flushActive(out, 0);
        fCurrent = fDeferred;
        fDeferred = nullptr;
        fPositionValid = false;
    }

    void emitWindow(double startBeat, double endBeat, double beatsPerFrame, uint32_t frames, EventBlock& out) noexcept
    {
        const Clip& clip = *fCurrent;
        auto toFrame = [&](double beat) -> uint32_t {
            const double f = std::floor((beat - startBeat) / beatsPerFrame);
            if (f <= 0.0) return 0;
            if (f >= (double) (frames - 1)) return frames - 1;
            return (uint32_t) f;
        };

        // Ons first: a new note on a pitch still sounding ends the old one
        // where it should (retrigger), so the old note's off can't cut the new.
        // Ons whose (loop-wrapped) start falls in the window.
        for (const ClipNote& note : clip.notes)
        {
            if (! inGroup(note))
                continue;
            double start = note.startBeat;
            if (clip.loop)
            {
                const double offset = std::floor((startBeat - note.startBeat) / clip.lengthBeats) * clip.lengthBeats;
                start = note.startBeat + offset;
                if (start < startBeat)
                    start += clip.lengthBeats;
            }
            if (! (start >= startBeat && start < endBeat))
                continue;
            if (! clip.loop && note.startBeat != start)
                continue;

            const uint32_t at = toFrame(start);
            retriggerIfSounding(note.pitch, note.channel, start, toFrame, out);
            if (note.glideMs >= 0)
            {
                // Expression order: after this frame's offs, before its ons.
                out.add(at, (uint8_t) (0xB0 | note.channel), 65, note.glideMs > 0 ? 127 : 0, 3, 1);
                if (note.glideMs > 0)
                    out.add(at, (uint8_t) (0xB0 | note.channel), 5, ClipNote::portamentoTime(note.glideMs), 3, 1);
            }
            out.add(at, (uint8_t) (0x90 | note.channel), note.pitch, note.velocity, 3, 2);
            if (fActiveCount < kMaxActive)
                fActive[fActiveCount++] = { note.pitch, note.channel, start + note.lengthBeats };
            else
                out.add(at, (uint8_t) (0x80 | note.channel), note.pitch, 0, 3, 2); // no room to track: don't leave it hanging
        }

        // Then every off due in this window, including notes that began in it.
        dueOffs(endBeat, toFrame, out);
    }

    template <class ToFrame>
    void dueOffs(double endBeat, ToFrame& toFrame, EventBlock& out) noexcept
    {
        for (int i = fActiveCount; i-- > 0;)
        {
            if (fActive[i].offBeat < endBeat)
            {
                out.add(toFrame(fActive[i].offBeat), (uint8_t) (0x80 | fActive[i].channel), fActive[i].pitch, 0, 3, 0);
                fActive[i] = fActive[--fActiveCount];
            }
        }
    }

    /** The old note ends at its own off if that comes first, else where the new one starts. */
    template <class ToFrame>
    void retriggerIfSounding(uint8_t pitch, uint8_t channel, double startBeat, ToFrame& toFrame, EventBlock& out) noexcept
    {
        for (int i = fActiveCount; i-- > 0;)
        {
            if (fActive[i].pitch == pitch && fActive[i].channel == channel)
            {
                out.add(toFrame(std::min(fActive[i].offBeat, startBeat)), (uint8_t) (0x80 | channel), pitch, 0, 3, 0);
                fActive[i] = fActive[--fActiveCount];
            }
        }
    }

    bool inGroup(const ClipNote& n) const noexcept { return fGroup == kAllGroups || n.group == fGroup; }

    /**
     * After a group switch at `atBeat`: strike, at the block's first frame, the
     * new group's notes already under way there (begun before it, not yet
     * ended), each to end where it would have. Looping clips only; a note
     * with less than a 32nd of a beat left is let go.
     */
    void restrike(double atBeat, EventBlock& out) noexcept
    {
        const Clip& clip = *fCurrent;
        if (! clip.loop || clip.lengthBeats <= 0.0 || fGroup == kAllGroups)
            return;
        for (const ClipNote& note : clip.notes)
        {
            if (! inGroup(note))
                continue;
            // The latest time round the loop this note began, at or before atBeat.
            const double start = note.startBeat + std::floor((atBeat - note.startBeat) / clip.lengthBeats) * clip.lengthBeats;
            const double end = start + note.lengthBeats;
            if (start >= atBeat || end - atBeat < 1.0 / 32.0)
                continue; // begins in this window (emitWindow strikes it), or nearly over
            if (fActiveCount >= kMaxActive)
                return;
            if (note.glideMs >= 0) // a note struck mid-way jumps there: no slide into it
                out.add(0, (uint8_t) (0xB0 | note.channel), 65, 0, 3, 1);
            out.add(0, (uint8_t) (0x90 | note.channel), note.pitch, note.velocity, 3, 2);
            fActive[fActiveCount++] = { note.pitch, note.channel, end };
        }
    }

    void flushActive(EventBlock& out, uint32_t frame) noexcept
    {
        for (int i = 0; i < fActiveCount; ++i)
            out.add(frame, (uint8_t) (0x80 | fActive[i].channel), fActive[i].pitch, 0, 3, 0);
        fActiveCount = 0;
    }

    static constexpr uint32_t kRetire = 16;

    std::atomic<Clip*> fPending { nullptr };
    Clip* fDeferred = nullptr;              // audio thread
    Clip* fCurrent = nullptr;               // audio thread
    Clip* fRetired[kRetire] = {};
    std::atomic<uint32_t> fRetireWrite { 0 }, fRetireRead { 0 };

    Active fActive[kMaxActive];
    int fActiveCount = 0;

    std::atomic<double> fFallbackBpm { 120.0 }, fClipBeat { -1.0 }, fRunningBpm { 120.0 }, fSeek { -1.0 };
    std::atomic<bool> fFreeRun { false };
    std::atomic<int> fWantGroup { kAllGroups };
    int fGroup = kAllGroups;                // audio thread
    double fInternalBeat = 0.0, fExpectedNext = 0.0;
    bool fPositionValid = false, fWasRunning = false;
};

} // namespace enkerli

#endif // ENKERLI_CLIP_SCHEDULER_HPP_INCLUDED
