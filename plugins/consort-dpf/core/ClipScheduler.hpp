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
 * Direction (the suite's shared playback, after DrawnQurve): Forward, Reverse
 * or Ping-pong. The scheduler plays a *directed* copy of the clip, made on the
 * non-real-time side whenever the clip or the direction changes: Reverse
 * mirrors each note (a note over [s, e] plays over [L - e, L - s]), and
 * Ping-pong plays the clip forward, then mirrored, over twice its length.
 * Its clock counts *travel*: beats gone by along that copy. clipBeat() stays
 * the position in the clip itself, so chord-following and playheads read the
 * clip; travelBeat() is the travel, which a page extrapolates between reports.
 * Reverse starts at the clip's end. A change of direction on its own clock (or
 * a piece's own clock, Transport::own) keeps the place in the clip and goes on
 * from there; under a host, the host's position decides, as in DrawnQurve.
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
#include <string>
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

/** Which way a clip plays (see Direction above). */
enum class Direction : uint8_t { Forward = 0, Reverse = 1, PingPong = 2 };

/** "forward", "reverse", "pingpong" (the page's words); anything else is Forward. */
inline Direction directionFromName(const std::string& name) noexcept
{
    if (name == "reverse") return Direction::Reverse;
    if (name == "pingpong") return Direction::PingPong;
    return Direction::Forward;
}

inline const char* directionName(Direction d) noexcept
{
    return d == Direction::Reverse ? "reverse" : d == Direction::PingPong ? "pingpong" : "forward";
}

/** Travel (beats gone by along a directed clip) → where in the clip itself, for a clip of length L. */
inline double clipPosition(double travel, double L, Direction d) noexcept
{
    if (! (L > 0.0)) return travel;
    if (travel < 0.0) travel = 0.0;
    switch (d)
    {
        case Direction::Reverse: {
            const double u = std::fmod(travel, L);
            return u <= 0.0 ? 0.0 : L - u;
        }
        case Direction::PingPong: {
            const double u = std::fmod(travel, 2.0 * L);
            return u < L ? u : 2.0 * L - u;
        }
        default:
            return std::fmod(travel, L);
    }
}

/** Whether the clip is heard forward at this travel. */
inline bool movingForward(double travel, double L, Direction d) noexcept
{
    if (d == Direction::Reverse) return false;
    if (d == Direction::PingPong && L > 0.0) return std::fmod(std::max(0.0, travel), 2.0 * L) < L;
    return true;
}

/** The travel, within one round, at which a direction plays clip position `c`; Ping-pong takes the
    forward half when `forward`, else the way back. */
inline double travelFor(double c, double L, Direction d, bool forward) noexcept
{
    if (! (L > 0.0)) return c;
    c = std::clamp(c, 0.0, L);
    switch (d)
    {
        case Direction::Reverse: return c <= 0.0 ? 0.0 : L - c;
        case Direction::PingPong: return forward ? c : 2.0 * L - c;
        default: return c >= L ? 0.0 : c;
    }
}

struct Clip
{
    std::vector<ClipNote> notes;
    double lengthBeats = 0.0;
    bool loop = true;
    // What setDirection() made it from: the clip's own length (0: as lengthBeats) and its direction.
    double baseLengthBeats = 0.0;
    Direction direction = Direction::Forward;

    double baseLength() const noexcept { return baseLengthBeats > 0.0 ? baseLengthBeats : lengthBeats; }

    /** A copy that plays `d` (see Direction above). Forward, or a clip with no length, is the clip itself. */
    static Clip directed(const Clip& base, Direction d)
    {
        Clip c = base;
        const double L = base.lengthBeats;
        c.baseLengthBeats = L;
        c.direction = d;
        if (d == Direction::Forward || ! (L > 0.0))
        {
            c.direction = Direction::Forward;
            return c;
        }
        auto mirrored = [&](ClipNote n, double shift) {
            double start = L - (n.startBeat + n.lengthBeats);
            if (start < 0.0)
                start = base.loop ? start + L : 0.0; // a tail past the end comes round, as it would forward
            n.startBeat = start + shift;
            return n;
        };
        c.notes.clear();
        if (d == Direction::Reverse)
        {
            for (const ClipNote& n : base.notes)
                c.notes.push_back(mirrored(n, 0.0));
            return c;
        }
        // Ping-pong: forward over [0, L), then mirrored over [L, 2L).
        c.lengthBeats = 2.0 * L;
        for (const ClipNote& n : base.notes)
            c.notes.push_back(n);
        for (const ClipNote& n : base.notes)
            c.notes.push_back(mirrored(n, L));
        return c;
    }
};

/** What the host says this block, already read from its time position. */
struct Transport
{
    bool valid = false;   // false: no host transport at all (the iPad app)
    bool playing = false;
    double ppq = 0.0;     // beat at the block's first frame
    double bpm = 120.0;
    bool own = false;     // the piece's own clock, filled in host-style: a change of direction keeps the place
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

    /** Takes effect at the next block, in the direction set. An unplayed pending clip is replaced. */
    void setClip(Clip clip)
    {
        fBase = std::move(clip);
        publish(Clip::directed(fBase, fDirection));
    }

    void clear() { setClip(Clip{}); }

    /** Forward, Reverse or Ping-pong, from the next block (see Direction above). Same thread as setClip. */
    void setDirection(Direction d)
    {
        fDirectionShown.store((uint8_t) d, std::memory_order_relaxed);
        if (d == fDirection)
            return;
        fDirection = d;
        if (! fBase.notes.empty())
            publish(Clip::directed(fBase, fDirection));
    }

    /** The direction set last. Any thread. */
    Direction direction() const noexcept { return (Direction) fDirectionShown.load(std::memory_order_relaxed); }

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

    /** A piece's own clock went back to its start (Transport::own): the clip starts there again, in its
        direction (Reverse from its end), whatever turns came before. Any thread. */
    void rewind() noexcept { fRewind.store(true, std::memory_order_relaxed); }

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

    /** Beats gone by along the directed clip, within one round (Ping-pong's is twice the clip); -1 when not
        running. The same as clipBeat() going forward. */
    double travelBeat() const noexcept { return fTravelBeat.load(std::memory_order_relaxed); }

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
            fTravelBeat.store(-1.0, std::memory_order_relaxed);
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
            fTurned = false;
            fClipBeat.store(-1.0, std::memory_order_relaxed);
            fTravelBeat.store(-1.0, std::memory_order_relaxed);
            return;
        }

        const double beatsPerFrame = bpm / 60.0 / sampleRate;
        const double blockBeats = beatsPerFrame * frames;

        double blockStart;
        if (hostPlaying)
        {
            // A host's position decides; a piece's own clock may carry an offset from a change of
            // direction, kept through a pause and let go of by rewind() or a jump.
            if (! t.own || fRewind.exchange(false, std::memory_order_relaxed))
                fTravelOffset = 0.0;
            blockStart = t.ppq + fTravelOffset;
            // A jump (loop, relocate) invalidates held notes.
            if (fPositionValid && std::abs(blockStart - fExpectedNext) > blockBeats)
            {
                flushActive(out, 0);
                fTravelOffset = 0.0;
                blockStart = t.ppq;
            }
            fSeek.store(-1.0, std::memory_order_relaxed);
            if (fTurned && t.own)
            {
                const double to = turnedTravel(blockStart);
                fTravelOffset += to - blockStart;
                blockStart = to;
            }
        }
        else
        {
            // A new clip while running (a change heard at once) keeps its place; a new start begins at 0.
            if (! fPositionValid && ! fWasRunning)
                fInternalBeat = 0.0;
            if (fTurned && fWasRunning)
                fInternalBeat = turnedTravel(fInternalBeat);
            const double to = fSeek.exchange(-1.0, std::memory_order_relaxed);
            if (to >= 0.0)
            {
                // A seek names a place in the clip; the travel that plays it there, going the clip's way.
                flushActive(out, 0);
                const Direction d = fCurrent->direction;
                fInternalBeat = d == Direction::Forward ? to
                              : travelFor(to, fCurrent->baseLength(), d, d != Direction::Reverse);
            }
            if (fCurrent->loop && fInternalBeat >= fCurrent->lengthBeats)
                fInternalBeat = std::fmod(fInternalBeat, fCurrent->lengthBeats);
            blockStart = fInternalBeat;
        }
        fTurned = false;
        const double blockEnd = blockStart + blockBeats;
        const int want = fWantGroup.load(std::memory_order_relaxed);
        if (want != fGroup)
        {
            fGroup = want;
            flushActive(out, 0);
            restrike(blockStart, out);
        }

        const double wrapped = fCurrent->loop ? std::fmod(std::max(0.0, blockStart), fCurrent->lengthBeats) : blockStart;
        fTravelBeat.store(wrapped, std::memory_order_relaxed);
        fClipBeat.store(fCurrent->direction == Direction::Forward
                            ? wrapped
                            : clipPosition(std::min(wrapped, fCurrent->lengthBeats), fCurrent->baseLength(), fCurrent->direction),
                        std::memory_order_relaxed);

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
        // Only the direction changed (the same clip, turned): the next block keeps the place in the clip.
        // Read before the old clip is retired: once retired, another thread may free it.
        const bool turned = fCurrent != nullptr && fCurrent->loop && fDeferred->loop
                            && fCurrent->direction != fDeferred->direction
                            && fCurrent->baseLength() == fDeferred->baseLength() && fCurrent->baseLength() > 0.0;
        const Direction from = fCurrent != nullptr ? fCurrent->direction : Direction::Forward;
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
        if (turned)
        {
            fTurned = true;
            fTurnedFrom = from;
        }
        fCurrent = fDeferred;
        fDeferred = nullptr;
        fPositionValid = false;
    }

    /** After a change of direction: the travel, in the new direction, at the clip position that
        `travel` had in the old one, going on the way it was going where it can. */
    double turnedTravel(double travel) const noexcept
    {
        const double L = fCurrent->baseLength();
        const double c = clipPosition(travel, L, fTurnedFrom);
        return travelFor(c, L, fCurrent->direction, movingForward(travel, L, fTurnedFrom));
    }

    void publish(Clip clip)
    {
        reclaim();
        Clip* const fresh = new Clip(std::move(clip));
        delete fPending.exchange(fresh, std::memory_order_acq_rel); // the audio thread never took it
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

    std::atomic<double> fFallbackBpm { 120.0 }, fClipBeat { -1.0 }, fTravelBeat { -1.0 }, fRunningBpm { 120.0 }, fSeek { -1.0 };
    std::atomic<bool> fFreeRun { false }, fRewind { false };
    std::atomic<int> fWantGroup { kAllGroups };
    int fGroup = kAllGroups;                // audio thread
    double fInternalBeat = 0.0, fExpectedNext = 0.0;
    bool fPositionValid = false, fWasRunning = false;
    // A change of direction (audio thread): where from, and an own clock's offset to keep the place.
    bool fTurned = false;
    Direction fTurnedFrom = Direction::Forward;
    double fTravelOffset = 0.0;
    // The non-real-time side's clip, before direction, and the direction (setClip's thread).
    Clip fBase;
    Direction fDirection = Direction::Forward;
    std::atomic<uint8_t> fDirectionShown { 0 };
};

} // namespace enkerli

#endif // ENKERLI_CLIP_SCHEDULER_HPP_INCLUDED
