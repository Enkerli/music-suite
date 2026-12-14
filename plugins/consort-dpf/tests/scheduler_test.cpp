// Tests for core/ClipScheduler.hpp, driven as a host would drive it.
// Build: make -C tests   (also built with -fsanitize=thread and =address,undefined)

#include "../core/ClipScheduler.hpp"

#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <map>
#include <new>
#include <random>
#include <string>
#include <thread>
#include <vector>

// ---- allocation counting: process() must not allocate --------------------
static thread_local bool gCounting = false; // per thread: only the audio thread's process() counts
static std::atomic<long> gAllocsWhileCounting { 0 };
void* operator new(std::size_t n)
{
    if (gCounting) gAllocsWhileCounting.fetch_add(1);
    if (void* p = std::malloc(n ? n : 1)) return p;
    throw std::bad_alloc();
}
void operator delete(void* p) noexcept
{
    if (gCounting) gAllocsWhileCounting.fetch_add(1); // frees count too
    std::free(p);
}
void operator delete(void* p, std::size_t) noexcept { operator delete(p); }

// ---- tiny test framework -------------------------------------------------
static int gFailures = 0, gChecks = 0;
#define CHECK(cond, ...) do { ++gChecks; if (!(cond)) { ++gFailures; std::printf("  FAIL %s:%d: ", __FILE__, __LINE__); std::printf(__VA_ARGS__); std::printf("\n"); } } while (0)

using namespace enkerli;

struct Out { long frame; uint8_t s, d1, d2; };

/** A host: plays blocks of random size, at a tempo, from a ppq; collects absolute-frame events. */
struct Host
{
    ClipScheduler& sch;
    double sr = 48000.0, bpm = 120.0;
    std::mt19937 rng { 1234 };
    long frame = 0;           // absolute frame at block start
    double ppq = 0.0;
    bool own = false;          // a piece's own clock, filled in host-style
    std::vector<Out> events;
    EventBlock* block = new EventBlock();
    explicit Host(ClipScheduler& s) : sch(s) {}
    ~Host() { delete block; }

    void run(long frames, bool playing = true, bool valid = true, int minBlock = 1, int maxBlock = 1024)
    {
        std::uniform_int_distribution<int> d(minBlock, maxBlock);
        long done = 0;
        while (done < frames)
        {
            const uint32_t n = (uint32_t) std::min<long>(d(rng), frames - done);
            Transport t; t.valid = valid; t.playing = playing; t.ppq = ppq; t.bpm = bpm; t.own = own;
            block->clear();
            gCounting = true;
            sch.process(t, sr, n, *block);
            block->sort();
            gCounting = false;
            uint32_t last = 0;
            for (uint32_t i = 0; i < block->size(); ++i)
            {
                const MidiEvent& e = (*block)[i];
                CHECK(e.frame < n, "event frame %u outside block of %u", e.frame, n);
                CHECK(e.frame >= last, "events out of order");
                last = e.frame;
                events.push_back({ frame + (long) e.frame, e.data[0], e.data[1], e.data[2] });
            }
            CHECK(block->dropped() == 0, "events dropped");
            frame += n; done += n;
            if (playing) ppq += n * bpm / 60.0 / sr;
        }
    }
    long beatToFrame(double beat) const { return (long) (beat * 60.0 / bpm * sr); }
};

static bool isOn(const Out& e) { return (e.s & 0xF0) == 0x90 && e.d2 > 0; }
static bool isOff(const Out& e) { return (e.s & 0xF0) == 0x80 || ((e.s & 0xF0) == 0x90 && e.d2 == 0); }

/** Every on is closed, no off without an on, no on over a sounding note. Returns sounding count at the end. */
static int checkBalance(const std::vector<Out>& ev, const char* what)
{
    std::map<int, int> sounding;
    for (const Out& e : ev)
    {
        const int key = (e.s & 0x0F) * 128 + e.d1;
        if (isOn(e)) { CHECK(sounding[key] == 0, "%s: on over a sounding note (ch %d, %d)", what, e.s & 15, e.d1); sounding[key]++; }
        else if (isOff(e)) { CHECK(sounding[key] == 1, "%s: off without on (ch %d, %d) at %ld", what, e.s & 15, e.d1, e.frame); sounding[key] = 0; }
    }
    int open = 0;
    for (auto& kv : sounding) open += kv.second;
    return open;
}

static Clip fourNotes(double len = 0.5, int pageChannel = 1)
{
    Clip c; c.lengthBeats = 4; c.loop = true;
    for (int i = 0; i < 4; ++i) c.notes.push_back(ClipNote::fromPage(i, len, 60 + 4 * i, 100, pageChannel));
    return c;
}

static void testTiming()
{
    std::puts("timing over two loops, random blocks");
    ClipScheduler s; s.setClip(fourNotes());
    Host h(s); h.run(h.beatToFrame(8.0) - 1); // stop a frame short: beat 8 is the next loop's first note
    int ons = 0;
    for (const Out& e : h.events)
        if (isOn(e))
        {
            const long expected = h.beatToFrame(ons);
            CHECK(std::labs(e.frame - expected) <= 1, "on %d at %ld, expected %ld", ons, e.frame, expected);
            CHECK(e.s == 0x90, "channel: page 1 should be status 0x90, got %02x", e.s);
            ++ons;
        }
    CHECK(ons == 8, "8 ons over two loops, got %d", ons);
    CHECK(checkBalance(h.events, "timing") == 0, "notes left sounding");
}

static void testShortNotes()
{
    std::puts("notes shorter than a block end in their own block");
    Clip c; c.lengthBeats = 1; c.loop = true;
    c.notes.push_back(ClipNote::fromPage(0.25, 0.001, 64, 90, 2));
    ClipScheduler s; s.setClip(c);
    Host h(s); h.run(h.beatToFrame(4.0), true, true, 4096, 4096);
    int pairs = 0;
    for (size_t i = 0; i + 1 < h.events.size(); ++i)
        if (isOn(h.events[i]) && isOff(h.events[i + 1]))
        {
            CHECK(h.events[i + 1].frame - h.events[i].frame <= 48, "off %ld frames after on", h.events[i + 1].frame - h.events[i].frame);
            ++pairs;
        }
    CHECK(pairs == 4, "4 short notes, got %d", pairs);
    CHECK(checkBalance(h.events, "short") == 0, "left sounding");
}

static void testRetrigger()
{
    std::puts("a note on a sounding pitch retriggers it");
    Clip c; c.lengthBeats = 4; c.loop = false;
    c.notes.push_back(ClipNote::fromPage(0.0, 2.0, 60, 100, 1));
    c.notes.push_back(ClipNote::fromPage(1.0, 0.5, 60, 100, 1));
    ClipScheduler s; s.setClip(c);
    Host h(s); h.run(h.beatToFrame(4.0));
    std::vector<std::string> seq;
    for (const Out& e : h.events) seq.push_back(std::string(isOn(e) ? "on@" : "off@") + std::to_string((long) std::lround(e.frame / 24000.0 * 2) / 2.0).substr(0, 3));
    CHECK(seq.size() == 4, "4 events, got %zu", seq.size());
    if (seq.size() == 4)
        CHECK(seq[0] == "on@0.0" && seq[1] == "off@1.0" && seq[2] == "on@1.0" && seq[3] == "off@1.5",
              "sequence %s %s %s %s", seq[0].c_str(), seq[1].c_str(), seq[2].c_str(), seq[3].c_str());
    CHECK(checkBalance(h.events, "retrigger") == 0, "left sounding");
}

static void testJumpAndStop()
{
    std::puts("a transport jump and a stop end held notes");
    ClipScheduler s; s.setClip(fourNotes(0.9));
    Host h(s);
    h.run(h.beatToFrame(1.5));
    h.ppq = 0.2;                             // the host loops back
    h.run(h.beatToFrame(1.0));
    CHECK(checkBalance(h.events, "jump") <= 1, "at most the note now playing");
    h.run(2048, false);                      // stop
    CHECK(checkBalance(h.events, "stop") == 0, "notes left sounding after stop");
    const size_t n = h.events.size();
    h.run(48000, false);
    CHECK(h.events.size() == n, "events while stopped");
}

static void testFreeRunWithoutHost()
{
    std::puts("no host transport (the iPad app): own clock at the fallback tempo");
    ClipScheduler s; s.setClip(fourNotes()); s.setFallbackBpm(90.0);
    Host h(s); h.bpm = 90.0;
    h.run(48000, false, false);
    CHECK(h.events.empty(), "silent until told to run");
    s.setRunWithoutTransport(true);
    h.frame = 0; h.events.clear();
    h.run(h.beatToFrame(4.0) - 16, false, false); // stop short of beat 4, where the next loop starts
    int ons = 0;
    for (const Out& e : h.events) if (isOn(e)) { CHECK(std::labs(e.frame - h.beatToFrame(ons)) <= 1, "free-run on %d late", ons); ++ons; }
    CHECK(ons == 4, "4 ons at 90 bpm, got %d", ons);
}

static void testSeekAndSwapKeepPlace()
{
    std::puts("free run: a seek moves the clock; a new clip while running keeps its place");
    ClipScheduler s; s.setClip(fourNotes()); s.setFallbackBpm(120.0); s.setRunWithoutTransport(true);
    Host h(s); h.bpm = 120.0;
    h.run(h.beatToFrame(0.5), false, false, 64, 64);
    s.seek(2.0);
    const long at = h.frame;
    h.run(64, false, false, 64, 64);
    bool onAt2 = false;
    for (const Out& e : h.events) if (isOn(e) && e.frame == at && e.d1 == 68) onAt2 = true;
    CHECK(onAt2, "the note at beat 2 starts at the seek");
    CHECK(std::abs(s.clipBeat() - 2.0) < 0.01, "clip beat after seek: %f", s.clipBeat());
    h.run(h.beatToFrame(0.5), false, false, 64, 64);           // now about beat 2.5
    s.setClip(fourNotes(0.4));
    h.run(64, false, false, 64, 64);
    CHECK(s.clipBeat() > 2.4 && s.clipBeat() < 2.7, "a swap keeps its place: %f", s.clipBeat());
    s.seek(9.0);                                                  // past the 4-beat loop: wraps
    h.run(64, false, false, 64, 64);
    CHECK(std::abs(s.clipBeat() - 1.0) < 0.01, "a seek past the end wraps: %f", s.clipBeat());
    s.setRunWithoutTransport(false);
    h.run(2048, false, false);
    s.reclaim();
    CHECK(checkBalance(h.events, "seek") == 0, "left sounding after seeks and stop");
}

static void testPageChannels()
{
    std::puts("page channels 1-16 become 0-15, clamped");
    CHECK(ClipNote::fromPage(0, 1, 60, 100, 1).channel == 0, "1 -> 0");
    CHECK(ClipNote::fromPage(0, 1, 60, 100, 16).channel == 15, "16 -> 15");
    CHECK(ClipNote::fromPage(0, 1, 60, 100, 0).channel == 0, "0 clamps to 0");
    CHECK(ClipNote::fromPage(0, 1, 60, 100, 17).channel == 15, "17 clamps to 15");
    CHECK(ClipNote::fromPage(0, 1, 200, 0, 1).pitch == 127, "pitch clamps");
    CHECK(ClipNote::fromPage(0, 1, 60, 0, 1).velocity == 1, "velocity 0 clamps to 1 (never a disguised note-off)");
}

static void testSwapStress()
{
    std::puts("clips swapped from another thread while playing");
    ClipScheduler s; s.setClip(fourNotes());
    Host h(s);
    std::atomic<bool> stop { false };
    std::thread ui([&] {
        int i = 0;
        while (! stop.load()) { s.setClip(fourNotes(0.1 + (i % 7) * 0.2, 1 + i % 16)); ++i; std::this_thread::yield(); }
    });
    h.run(48000L * 20, true, true, 16, 512);
    stop = true; ui.join();
    h.run(2048, false);
    s.reclaim();
    CHECK(checkBalance(h.events, "swap") == 0, "left sounding after swaps and stop");
}

/** Two groups of one held chord each (a 4-beat loop): group 0 is C E G, group 1 is D F A. */
static Clip twoChords()
{
    Clip c; c.lengthBeats = 4.0; c.loop = true;
    const int a[] = { 60, 64, 67 }, b[] = { 62, 65, 69 };
    for (int p : a) { ClipNote n = ClipNote::fromPage(0.0, 3.5, p, 90, 1); n.group = 0; c.notes.push_back(n); }
    for (int p : b) { ClipNote n = ClipNote::fromPage(0.0, 3.5, p, 90, 1); n.group = 1; c.notes.push_back(n); }
    return c;
}

static void testGroups()
{
    std::puts("groups: one plays at a time, a switch strikes the new chord at once");
    {
        ClipScheduler s; s.setClip(twoChords()); s.selectGroup(0);
        Host h(s);
        h.run(h.beatToFrame(1.0));
        int ons0 = 0, ons1 = 0;
        for (const Out& e : h.events) if (isOn(e)) (e.d1 == 60 || e.d1 == 64 || e.d1 == 67 ? ons0 : ons1)++;
        CHECK(ons0 == 3 && ons1 == 0, "group 0 alone: %d/%d", ons0, ons1);
        const size_t before = h.events.size();
        const long switchAt = h.frame;
        s.selectGroup(1);
        h.run(h.beatToFrame(1.0));
        int offs0 = 0, ons1Now = 0;
        long firstOn = -1;
        for (size_t i = before; i < h.events.size(); ++i)
        {
            const Out& e = h.events[i];
            if (isOff(e) && (e.d1 == 60 || e.d1 == 64 || e.d1 == 67)) ++offs0;
            if (isOn(e) && (e.d1 == 62 || e.d1 == 65 || e.d1 == 69)) { ++ons1Now; if (firstOn < 0) firstOn = e.frame; }
        }
        CHECK(offs0 == 3, "the old chord ends at the switch (%d offs)", offs0);
        CHECK(ons1Now == 3, "the new chord is struck mid-loop (%d ons)", ons1Now);
        CHECK(firstOn >= switchAt && firstOn - switchAt < 1024, "struck within a block of the switch (%ld frames)", firstOn - switchAt);
        s.selectGroup(ClipScheduler::kSilentGroup);
        h.run(h.beatToFrame(6.0));
        int lateOns = 0;
        for (const Out& e : h.events) if (isOn(e) && e.frame > switchAt + h.beatToFrame(1.5)) ++lateOns;
        CHECK(lateOns == 0, "a rest plays nothing (%d ons)", lateOns);
        h.run(2048, false);
        CHECK(checkBalance(h.events, "groups") == 0, "left sounding after groups");
    }
    {
        // No group chosen: every note plays, as before groups existed.
        ClipScheduler s; s.setClip(twoChords());
        Host h(s);
        h.run(h.beatToFrame(1.0));
        int ons = 0;
        for (const Out& e : h.events) if (isOn(e)) ++ons;
        CHECK(ons == 6, "all groups by default (%d ons)", ons);
        h.run(2048, false);
        CHECK(checkBalance(h.events, "all groups") == 0, "balanced");
    }
    {
        // Switching from another thread while playing never leaves a note hanging.
        ClipScheduler s; s.setClip(twoChords()); s.selectGroup(0);
        Host h(s);
        std::atomic<bool> stop { false };
        std::thread ui([&] { int i = 0; while (! stop.load()) { s.selectGroup(i++ % 3 == 2 ? ClipScheduler::kSilentGroup : i % 2); std::this_thread::yield(); } });
        h.run(48000L * 5, true, true, 16, 512);
        stop = true; ui.join();
        h.run(2048, false);
        CHECK(checkBalance(h.events, "group stress") == 0, "left sounding after switching");
    }
}

static bool isCC(const Out& e, int cc) { return (e.s & 0xF0) == 0xB0 && e.d1 == cc; }

static void testSlides()
{
    std::puts("slides: portamento before a note that carries one, nothing for the rest");
    {
        // Consort's notes (no glide) send no controller at all.
        ClipScheduler s; s.setClip(fourNotes());
        Host h(s); h.run(h.beatToFrame(4.0));
        int ccs = 0;
        for (const Out& e : h.events) if ((e.s & 0xF0) == 0xB0) ++ccs;
        CHECK(ccs == 0, "no glide, no controllers (%d)", ccs);
    }
    {
        // A line on page channel 3: the second note slides in (120 ms), the others don't.
        Clip c = fourNotes(1.0, 3);
        for (ClipNote& n : c.notes) n.glideMs = 0;
        c.notes[1].glideMs = 120;
        ClipScheduler s; s.setClip(c);
        Host h(s); h.run(h.beatToFrame(4.0) - 1);
        int ons = 0, slidesOn = 0, slidesOff = 0;
        for (size_t i = 0; i < h.events.size(); ++i)
        {
            const Out& e = h.events[i];
            if (isCC(e, 65))
            {
                CHECK(e.s == 0xB2, "portamento on the note's channel (status %02x)", e.s);
                // The note it belongs to follows at the same frame, after any time.
                size_t j = i + 1;
                if (j < h.events.size() && isCC(h.events[j], 5))
                {
                    CHECK(e.d2 == 127, "CC5 only after portamento on");
                    CHECK(h.events[j].d2 == ClipNote::portamentoTime(120), "time 120 ms as CC5 %d", h.events[j].d2);
                    ++j;
                }
                CHECK(j < h.events.size() && isOn(h.events[j]) && h.events[j].frame == e.frame, "the note follows its portamento");
                if (j < h.events.size() && isOn(h.events[j]))
                {
                    const bool second = h.events[j].d1 == 64;
                    CHECK((e.d2 == 127) == second, "only the second note slides (note %d, CC65 %d)", h.events[j].d1, e.d2);
                }
                (e.d2 ? slidesOn : slidesOff)++;
            }
            if (isOn(e)) ++ons;
        }
        CHECK(ons == 4 && slidesOn == 1 && slidesOff == 3, "4 notes, 1 slide, 3 not (%d, %d, %d)", ons, slidesOn, slidesOff);
        CHECK(ClipNote::portamentoTime(0) == 0 && ClipNote::portamentoTime(2000) == 127 && ClipNote::portamentoTime(9000) == 127, "CC5 scale");
        h.run(2048, false);
        CHECK(checkBalance(h.events, "slides") == 0, "left sounding after slides");
    }
}

/** The ons heard, as (beat, pitch), from frame 0. */
static std::vector<std::pair<double, int>> onsOf(const Host& h)
{
    std::vector<std::pair<double, int>> res;
    for (const Out& e : h.events)
        if (isOn(e)) res.push_back({ e.frame * h.bpm / 60.0 / h.sr, e.d1 });
    return res;
}

static void testDirections()
{
    std::puts("direction: Reverse mirrors the clip, Ping-pong goes there and back");
    {
        // fourNotes: 60 @0, 64 @1, 68 @2, 72 @3, half a beat each. Mirrored: 72 @0.5, 68 @1.5, 64 @2.5, 60 @3.5.
        ClipScheduler s; s.setDirection(Direction::Reverse); s.setClip(fourNotes()); s.setRunWithoutTransport(true);
        Host h(s);
        h.run(h.beatToFrame(1.0), false, false, 64, 64);
        CHECK(s.clipBeat() > 2.9 && s.clipBeat() < 3.1, "reverse starts at the end and goes back: %f", s.clipBeat());
        CHECK(s.travelBeat() > 0.9 && s.travelBeat() < 1.1, "travel goes on: %f", s.travelBeat());
        h.run(h.beatToFrame(3.0) - 64, false, false, 64, 64);
        const auto ons = onsOf(h);
        const int want[4] = { 72, 68, 64, 60 };
        CHECK(ons.size() == 4, "4 ons in reverse, got %zu", ons.size());
        for (size_t i = 0; i < ons.size() && i < 4; ++i)
        {
            CHECK(ons[i].second == want[i], "reverse on %zu: pitch %d", i, ons[i].second);
            CHECK(std::abs(ons[i].first - (0.5 + (double) i)) < 0.01, "reverse on %zu at %f", i, ons[i].first);
        }
        s.setRunWithoutTransport(false);
        h.run(2048, false, false);
        CHECK(checkBalance(h.events, "reverse") == 0, "left sounding after reverse");
    }
    {
        ClipScheduler s; s.setClip(fourNotes()); s.setDirection(Direction::PingPong); s.setRunWithoutTransport(true);
        Host h(s);
        h.run(h.beatToFrame(8.0) - 64, false, false, 64, 64);
        const auto ons = onsOf(h);
        const int want[8] = { 60, 64, 68, 72, 72, 68, 64, 60 };
        const double at[8] = { 0, 1, 2, 3, 4.5, 5.5, 6.5, 7.5 };
        CHECK(ons.size() == 8, "8 ons in one round of ping-pong, got %zu", ons.size());
        for (size_t i = 0; i < ons.size() && i < 8; ++i)
        {
            CHECK(ons[i].second == want[i], "ping-pong on %zu: pitch %d", i, ons[i].second);
            CHECK(std::abs(ons[i].first - at[i]) < 0.01, "ping-pong on %zu at %f", i, ons[i].first);
        }
        CHECK(s.clipBeat() > 0.0 && s.clipBeat() < 0.1, "ping-pong is back near the start: %f", s.clipBeat());
        CHECK(s.direction() == Direction::PingPong, "the direction set is the one shown");
        s.setRunWithoutTransport(false);
        h.run(2048, false, false);
        CHECK(checkBalance(h.events, "ping-pong") == 0, "left sounding after ping-pong");
    }
    {
        std::puts("a turn keeps the place in the clip, on its own clock and the host-style own clock");
        for (int own = 0; own < 2; ++own)
        {
            ClipScheduler s; s.setClip(fourNotes());
            if (! own) s.setRunWithoutTransport(true);
            Host h(s); h.own = own != 0;
            const bool valid = own != 0, playing = own != 0;
            h.run(h.beatToFrame(1.25), playing, valid, 64, 64);
            const double before = s.clipBeat();
            s.setDirection(Direction::Reverse);
            const size_t heard = h.events.size();
            h.run(64, playing, valid, 64, 64);
            CHECK(std::abs(s.clipBeat() - before) < 0.02, "turned at %f, now at %f (own %d)", before, s.clipBeat(), own);
            h.run(h.beatToFrame(0.5), playing, valid, 64, 64);
            CHECK(s.clipBeat() < before, "and going back: %f (own %d)", s.clipBeat(), own);
            // Going back from 1.25, the next note struck is the first one (60), mirrored to start at 0.5 in the clip.
            h.run(h.beatToFrame(0.5), playing, valid, 64, 64);
            int first = -1;
            for (size_t i = heard; i < h.events.size(); ++i) if (isOn(h.events[i])) { first = h.events[i].d1; break; }
            CHECK(first == 60, "first note after the turn: %d (own %d)", first, own);
            s.setDirection(Direction::Forward);
            h.run(64, playing, valid, 64, 64);
            const double back = s.clipBeat();
            h.run(h.beatToFrame(0.25), playing, valid, 64, 64);
            CHECK(s.clipBeat() > back, "forward again from where it was: %f then %f (own %d)", back, s.clipBeat(), own);
            if (own)
            {
                // Back to its start: Reverse begins at the clip's end again.
                s.setDirection(Direction::Reverse);
                h.run(64, playing, valid, 64, 64);
                s.rewind(); h.ppq = 0.0;
                h.run(h.beatToFrame(0.5), playing, valid, 64, 64);
                CHECK(s.clipBeat() > 3.4 && s.clipBeat() < 3.6, "a rewind starts reverse at the end: %f", s.clipBeat());
            }
            if (! own) s.setRunWithoutTransport(false);
            h.run(2048, false, valid);
            CHECK(checkBalance(h.events, "turn") == 0, "left sounding after turns (own %d)", own);
        }
    }
    {
        std::puts("under a host, the host's position decides the direction's place");
        ClipScheduler s; s.setClip(fourNotes());
        Host h(s);
        h.run(h.beatToFrame(1.25), true, true, 64, 64);
        s.setDirection(Direction::Reverse);
        h.run(64, true, true, 64, 64);
        CHECK(std::abs(s.clipBeat() - (4.0 - std::fmod(h.ppq - 64 * h.bpm / 60.0 / h.sr, 4.0))) < 0.02,
              "anchored to the host: %f at ppq %f", s.clipBeat(), h.ppq);
        h.run(2048, false);
        CHECK(checkBalance(h.events, "host turn") == 0, "left sounding after a host turn");
    }
}

int main()
{
    testTiming();
    testShortNotes();
    testRetrigger();
    testJumpAndStop();
    testFreeRunWithoutHost();
    testSeekAndSwapKeepPlace();
    testPageChannels();
    testSwapStress();
    testGroups();
    testSlides();
    testDirections();
    CHECK(gAllocsWhileCounting.load() == 0, "process() allocated or freed %ld times", gAllocsWhileCounting.load());
    std::printf("%d checks, %d failures\n", gChecks, gFailures);
    return gFailures ? 1 : 0;
}
