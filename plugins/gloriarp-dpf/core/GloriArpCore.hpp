/*
 * GloriArpCore: everything the GloriArp plugin does natively, without a
 * framework, so the DPF plugin is a thin shell and the tests drive the same
 * code a host does.
 *
 * The engine (learning and generating) is the suite's TypeScript
 * (packages/learner, its live.ts), running in the plugin's page. This core is
 * what has to keep working with the window closed:
 *
 *   - LISTEN: notes coming in while the host plays are captured against the
 *     host's bars. Each finished bar is kept, whole (CapturedBar in live.ts),
 *     until the page has learned it, so bars heard with the window closed
 *     are learned the next time it opens, and a saved session keeps them.
 *     A chord channel (16 by default) is captured beside the pattern: the
 *     chords it was played against, and the chords to follow.
 *   - PLAY: the page's latest take loops with the host's transport
 *     (Consort's ClipScheduler), window open or not, and is kept in the
 *     session so it plays as soon as a project opens.
 *   - TAP: with Tap to play on, notes on the tap channel (15 by default)
 *     choose a memorized chord at once: from the tap base note (36, a pad
 *     controller's first pad) up, eight chords, and the ninth note a rest.
 *     The page renders one loop per chord, all on one rhythm, as groups of
 *     one clip (ClipScheduler's groups); a tap switches the group, so the
 *     new chord sounds in the same groove without waiting for the page.
 *     Each tap is kept, with when it came, for the page's choice records.
 *     Tap notes are never learned and never pass through.
 *   - STEER: with Tap to play and Follow at once on, a chord on the chord
 *     channel chooses the memorized chord with the same pitch classes, at
 *     once, as a tap does: ProgGenie (or a keyboard) steers the groove
 *     without waiting for a bar to finish. The page sends a map from
 *     pitch-class sets to slots, aliases included (a D-9 voicing and Dm9).
 *     A chord the map doesn't have goes to the page, which memorizes it,
 *     renders its loop and sends the map again; the core then switches to
 *     it. Letting go of the chord keeps the groove on it, as a held chord.
 *   - the session: { "v": 1, "settings": …, "ui": …, "live": …, "pending": […], "clip": …, "chordMap": […] }.
 *
 * Threads: process() is the audio thread's and never locks, allocates or
 * frees; it only writes a ring. service() (a worker thread, about 50 times a
 * second) turns the ring into bars. The page's messages, the session and the
 * page's idle come from other non-real-time threads; one lock between them.
 */

#ifndef GLORIARP_CORE_HPP_INCLUDED
#define GLORIARP_CORE_HPP_INCLUDED

#include "../../consort-dpf/core/ClipScheduler.hpp"
#include "../../consort-dpf/core/Json.hpp"
#include "../../consort-dpf/core/StandaloneMidi.hpp"
#include "../../consort-dpf/core/SuiteLibrary.hpp"

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <deque>
#include <mutex>
#include <string>
#include <vector>

namespace gloriarp {

using enkerli::Json;

/** What the core asks of the shell it runs in. */
class Shell
{
public:
    virtual ~Shell() {}
    /** To the page: window.__ENKERLI__.receive(id, payload), payload already JSON. */
    virtual void emit(const char* id, const std::string& payloadJson) = 0;
    /** Save bytes through the native dialog. */
    virtual void saveFile(const std::string& name, const std::vector<uint8_t>& bytes) = 0;
    /** Open a file through the native picker; the shell answers with fileOpened(…). */
    virtual void openFile(const std::string& patterns) = 0;
};

/** A MIDI message coming in, as the shell got it from the host. */
struct InEvent
{
    uint32_t frame;
    uint8_t data[3];
    uint8_t size;
};

/** The host's bar at the block's first frame, in quarter notes (the shell reads it from DPF). */
struct HostBar
{
    bool valid = false;
    int index = 0;          // 0-based
    double startQ = 0.0;    // where the bar began, quarter notes
    double lengthQ = 4.0;
    int num = 4, den = 4;
};

/** One note of a finished bar; times in quarters from the bar's start, channel 1-16. */
struct BarNote
{
    double start, len;
    int pitch, vel, ch;
};

struct Bar
{
    uint64_t serial = 0;    // the core's count, for the page's acknowledgement
    int index = 0;          // the host's bar
    int num = 4, den = 4;
    std::vector<BarNote> notes, chordNotes;
};

/** One tap: which memorized chord (0-7, or kRestSlot), and when, in host quarters. */
struct Tap
{
    int slot;
    double q;
};

class GloriArpCore
{
public:
    static constexpr size_t kMaxPending = 512;   // bars kept for the page: about 17 minutes of 4/4 at 120
    static constexpr int kSlots = 8;             // memorized chords
    static constexpr int kRestSlot = 8;          // the ninth tap note: play nothing
    static constexpr size_t kMaxTaps = 4096;     // taps kept for the page
    static constexpr size_t kMapSize = 32;       // pitch-class sets the chord channel can steer by

    // ── Settings (any thread; the audio thread reads them) ─────────────────

    void setListening(bool on) noexcept { fListening.store(on, std::memory_order_relaxed); }
    void setPatternChannel(int ch) noexcept { fPatternChannel.store(std::clamp(ch, 0, 16), std::memory_order_relaxed); }
    void setChordChannel(int ch) noexcept { fChordChannel.store(std::clamp(ch, 0, 16), std::memory_order_relaxed); }
    void setThru(bool on) noexcept { fThru.store(on, std::memory_order_relaxed); }
    /** In the Mac app, also hear a port it plays to (off: what it plays never comes back in). */
    void setListenToOwnPort(bool on) noexcept
    {
        fListenToOwnPort.store(on, std::memory_order_relaxed);
        enkerli::standalone_midi::listenToOwnPort(on);
    }
    void setTapping(bool on)
    {
        fTapping.store(on, std::memory_order_relaxed);
        updateGroup();
    }
    void setSteering(bool on) noexcept { fSteering.store(on, std::memory_order_relaxed); }
    void setTapChannel(int ch) noexcept { fTapChannel.store(std::clamp(ch, 1, 16), std::memory_order_relaxed); }
    void setTapBase(int note) noexcept { fTapBase.store(std::clamp(note, 0, 127 - kSlots), std::memory_order_relaxed); }
    void setPlaying(bool on)
    {
        fPlaying.store(on, std::memory_order_relaxed);
        const std::lock_guard<std::mutex> lock(fMutex);
        applyPlayback();
    }

    /** Its own clock, for where no host gives a transport (the Mac and iPad apps): 4/4 at clockBpm, from bar 1.
     *  A pause holds its place (the suite's shared playback: docs, @enkerli/ui/playback); restartClock() goes back to bar 1. */
    void setClock(bool on) noexcept { fClockOn.store(on, std::memory_order_relaxed); }
    void restartClock() noexcept
    {
        fClockRewind.store(true, std::memory_order_relaxed);
        fScheduler.rewind();
    }
    /** Which way the kept clip plays (DrawnQurve's three: forward, reverse, pingpong). A turn keeps its place on
     *  its own clock; under a host it follows the host's position. */
    void setDirection(const std::string& name) { fScheduler.setDirection(enkerli::directionFromName(name)); }
    std::string direction() const { return enkerli::directionName(fScheduler.direction()); }
    void setClockBpm(double bpm) noexcept { if (bpm > 0.0) fClockBpm.store(std::clamp(bpm, 20.0, 400.0), std::memory_order_relaxed); }
    bool clockOn() const noexcept { return fClockOn.load(std::memory_order_relaxed); }
    double clockBpm() const noexcept { return fClockBpm.load(std::memory_order_relaxed); }

    bool listening() const noexcept { return fListening.load(std::memory_order_relaxed); }
    bool playing() const noexcept { return fPlaying.load(std::memory_order_relaxed); }
    int patternChannel() const noexcept { return fPatternChannel.load(std::memory_order_relaxed); }
    int chordChannel() const noexcept { return fChordChannel.load(std::memory_order_relaxed); }
    bool thru() const noexcept { return fThru.load(std::memory_order_relaxed); }
    bool listenToOwnPort() const noexcept { return fListenToOwnPort.load(std::memory_order_relaxed); }
    bool tapping() const noexcept { return fTapping.load(std::memory_order_relaxed); }
    bool steering() const noexcept { return fSteering.load(std::memory_order_relaxed); }
    /** The chord-channel notes held now, as a pitch-class set (bit 0 = C). */
    uint16_t heldChord() const noexcept { return fHeldMask.load(std::memory_order_relaxed); }

    /** The memorized chord a pitch-class set steers to (0-7), or -1. Lock-free: the audio thread calls it. */
    int slotForChord(uint16_t mask) const noexcept
    {
        if (mask == 0)
            return -1;
        for (const auto& e : fChordMap)
        {
            const uint32_t v = e.load(std::memory_order_relaxed);
            if (v == 0)
                break;
            if ((uint16_t) (v >> 8) == mask)
                return (int) (v & 0xFF) - 1;
        }
        return -1;
    }

    /**
     * The page's map from pitch-class sets to slots: [{ "mask": 0-4095, "slot": 0-7 }].
     * Then the chord held now is matched again, so a chord that had to be
     * memorized first sounds as soon as its loop is in.
     */
    void setChordMap(const Json& entries)
    {
        size_t i = 0;
        for (const Json& e : entries.items())
        {
            if (i >= kMapSize)
                break;
            const int mask = (int) e.number("mask", 0.0), s = (int) e.number("slot", -1.0);
            if (mask <= 0 || mask > 0xFFF || s < 0 || s >= kSlots)
                continue;
            fChordMap[i++].store(((uint32_t) mask << 8) | (uint32_t) (s + 1), std::memory_order_relaxed);
        }
        for (size_t k = i; k < kMapSize; ++k)
            fChordMap[k].store(0, std::memory_order_relaxed);
        {
            const std::lock_guard<std::mutex> lock(fMutex);
            fChordMapJson = entries.isArray() ? entries : Json::array();
        }
        if (tapping() && steering())
        {
            const int s = slotForChord(heldChord());
            if (s >= 0)
                choose(s);
        }
    }
    int tapChannel() const noexcept { return fTapChannel.load(std::memory_order_relaxed); }
    int tapBase() const noexcept { return fTapBase.load(std::memory_order_relaxed); }
    /** The memorized chord playing now (0-7), kRestSlot for a rest. */
    int slot() const noexcept { return fSlot.load(std::memory_order_relaxed); }

    /** Which slot a note on the tap channel chooses, or -1 for none. */
    int tapSlotFor(int pitch) const noexcept
    {
        const int i = pitch - tapBase();
        return i >= 0 && i <= kRestSlot ? i : -1;
    }

    /** Choose a memorized chord (0-7) or a rest from the page; kept as a tap like a played one. */
    void tapFromPage(int s)
    {
        if (s < 0 || s > kRestSlot)
            return;
        choose(s);
        const std::lock_guard<std::mutex> lock(fMutex);
        keepTap(Tap { s, fLastPpq.load(std::memory_order_relaxed) });
    }

    std::vector<Tap> taps() const { const std::lock_guard<std::mutex> lock(fMutex); return { fTaps.begin(), fTaps.end() }; }

    /** Should an incoming event pass through to the output? The chord channel never does: it steers. */
    bool passes(const uint8_t* data, uint32_t size) const noexcept
    {
        if (size == 0)
            return false;
        const int status = data[0] & 0xF0;
        const bool channelMsg = data[0] < 0xF0;
        if (channelMsg && (status == 0x80 || status == 0x90) && (data[0] & 0x0F) + 1 == chordChannel())
            return false;
        if (channelMsg && (status == 0x80 || status == 0x90) && tapping() && (data[0] & 0x0F) + 1 == tapChannel())
            return false;
        return thru() || ! channelMsg;
    }

    // ── The page's messages (non-real-time) ────────────────────────────────

    bool handle(const std::string& id, const Json& p, Shell& shell)
    {
        if (id == "uiReady")
        {
            fPageReady = true;
            shell.emit("gloriarpSession", sessionForPage());
            return true;
        }
        if (id == "gloriarpSettings") { applySettings(p); return true; }
        if (id == "gloriarpRestartClock") { restartClock(); return true; }
        if (id == "gloriarpUi") { const std::lock_guard<std::mutex> lock(fMutex); fUi = p; return true; }
        if (id == "gloriarpLive") { const std::lock_guard<std::mutex> lock(fMutex); fLive = p; return true; }
        if (id == "gloriarpLearned") { acknowledge((uint64_t) p.number("upTo", 0.0)); return true; }
        if (id == "gloriarpSetClip") { setClip(p); return true; }
        if (id == "gloriarpTap") { tapFromPage((int) p.number("slot", -1.0)); return true; }
        if (id == "gloriarpChordMap") { setChordMap(p.get("entries")); return true; }
        if (id == "gloriarpTapsKept")
        {
            // The page has the first `count` taps (all of them when it gives no count);
            // taps that came in since it was sent stay, to be sent next.
            const std::lock_guard<std::mutex> lock(fMutex);
            const double n = p.number("count", (double) fTaps.size());
            const size_t kept = std::min(fTaps.size(), (size_t) std::max(0.0, n));
            fTaps.erase(fTaps.begin(), fTaps.begin() + (std::ptrdiff_t) kept);
            fTapsSent = fTapsSent > kept ? fTapsSent - kept : 0;
            return true;
        }
        if (id == "gloriarpForgetPending") { const std::lock_guard<std::mutex> lock(fMutex); fPending.clear(); return true; }
        if (id == "enkerliSaveFile")
        {
            std::string name = p.text("name", "export.bin");
            for (char& c : name)
                if (c == '/' || c == '\\' || c == ':')
                    c = '-';
            std::vector<uint8_t> bytes;
            if (enkerli::base64Decode(p.text("b64"), bytes))
                shell.saveFile(name, bytes);
            return true;
        }
        if (id == "enkerliOpenFile") { shell.openFile(p.text("patterns", "*")); return true; }
        if (id == "gloriarpLibraryList") { shell.emit("gloriarpLibrary", libraryListing()); return true; }
        if (id == "gloriarpLibraryLoad")
        {
            const std::string file = p.text("file");
            std::string text, error;
            Json o = Json::object();
            o.set("file", Json::string(file));
            if (enkerli::suitelib::readItem(file, text, error)) o.set("text", Json::string(text));
            else o.set("error", Json::string(error));
            shell.emit("gloriarpLibraryItem", o.dump());
            return true;
        }
        if (id == "gloriarpLibrarySave")
        {
            const std::string file = p.text("file");
            std::string error;
            const bool ok = enkerli::suitelib::writeNewItem(file, p.text("text"), error);
            Json o = Json::object();
            o.set("file", Json::string(file));
            o.set("ok", Json::boolean(ok));
            if (! ok) o.set("error", Json::string(error));
            shell.emit("gloriarpLibrarySaved", o.dump());
            shell.emit("gloriarpLibrary", libraryListing());
            return true;
        }
        return false;
    }

    /**
     * What GloriArp has saved in the suite library folder, newest first: its
     * models, GloriArp styles and takes. Each item's file, id, kind, format,
     * title, savedAt and facets, without its payload.
     */
    static std::string libraryListing()
    {
        struct Entry { std::string savedAt; Json summary; };
        std::vector<Entry> entries;
        for (const std::string& file : enkerli::suitelib::listItemFiles())
        {
            std::string text, error;
            if (! enkerli::suitelib::readItem(file, text, error))
                continue;
            bool ok = false;
            const Json item = Json::parse(text.data(), text.size(), &ok);
            if (! ok || item.text("envelope") != "enkerli-library-item" || ! isLearnerSave(item))
                continue;
            Json e = Json::object();
            e.set("file", Json::string(file));
            e.set("id", Json::string(item.text("id")));
            e.set("kind", Json::string(item.text("kind")));
            e.set("format", Json::string(item.text("format")));
            e.set("title", Json::string(item.text("title", file)));
            e.set("savedAt", Json::string(item.text("savedAt")));
            e.set("facets", item.get("facets"));
            entries.push_back({ item.text("savedAt"), std::move(e) });
        }
        std::stable_sort(entries.begin(), entries.end(), [](const Entry& a, const Entry& b) { return a.savedAt > b.savedAt; });
        Json list = Json::array();
        for (Entry& e : entries)
            list.push(std::move(e.summary));
        Json o = Json::object();
        o.set("dir", Json::string(enkerli::suitelib::libraryDir().string()));
        o.set("items", std::move(list));
        return o.dump();
    }

    /** A model, a GloriArp style or a take, as GloriArp writes them (packages/learner/src/library.ts; formats kept from Learner). */
    static bool isLearnerSave(const Json& item)
    {
        const std::string kind = item.text("kind"), format = item.text("format");
        return (kind == "style-model" && (format == "enkerli.learner" || format == "gloriarp-style-model"))
            || (kind == "clip" && format == "learner-take");
    }

    /** "enkerli {"id":…, "payload":…}", as the page's DPF backend posts it. */
    bool handleWire(const char* msg, size_t length, Shell& shell)
    {
        static const char prefix[] = "enkerli ";
        const size_t n = sizeof prefix - 1;
        if (length < n || std::memcmp(msg, prefix, n) != 0)
            return false;
        bool ok = false;
        const Json m = Json::parse(msg + n, length - n, &ok);
        if (! ok || ! m.get("id").isString())
            return false;
        return handle(m.get("id").asString(), m.get("payload"), shell);
    }

    static std::string fileOpenedPayload(const std::string& name, const std::vector<uint8_t>& bytes)
    {
        Json o = Json::object();
        o.set("name", Json::string(name));
        o.set("b64", Json::string(enkerli::base64Encode(bytes.data(), bytes.size())));
        return o.dump();
    }

    void pageClosed() { fPageReady = false; }

    /** About 10 times a second while the page is up: bars it hasn't seen, and the transport. */
    void idle(Shell& shell)
    {
        if (! fPageReady)
            return;
        std::string bars;
        if (unsentBars(bars))
            shell.emit("gloriarpBars", bars);
        std::string taps;
        if (unsentTaps(taps))
            shell.emit("gloriarpTaps", taps);
        std::string heard;
        if (unsentChord(heard))
            shell.emit("gloriarpChordHeard", heard);
        Json t = Json::object();
        t.set("playing", Json::boolean(fHostPlaying.load(std::memory_order_relaxed)));
        t.set("bar", Json::number(fHostBar.load(std::memory_order_relaxed)));
        t.set("bpm", Json::number(fScheduler.runningBpm()));
        t.set("beat", Json::number(fScheduler.clipBeat()));
        t.set("travel", Json::number(fScheduler.travelBeat()));
        // the Mac app's guard against hearing its own playback is there: the page shows its switch
        t.set("guard", Json::boolean(enkerli::standalone_midi::available()));
        t.set("direction", Json::string(direction()));
        t.set("hearing", Json::number(fHeard.load(std::memory_order_relaxed)));
        t.set("slot", Json::number(slot()));
        t.set("host", Json::boolean(! fHostless.load(std::memory_order_relaxed)));
        t.set("clock", Json::boolean(clockOn()));
        shell.emit("transport", t.dump());
    }

    // ── The session ────────────────────────────────────────────────────────

    std::string sessionState() const
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        Json s = Json::object();
        s.set("v", Json::number(1));
        s.set("settings", settingsJson());
        s.set("ui", fUi);
        s.set("live", fLive);
        Json pending = Json::array();
        for (const Bar& b : fPending)
            pending.push(barJson(b));
        s.set("pending", std::move(pending));
        s.set("clip", fClip);
        s.set("chordMap", fChordMapJson);
        return s.dump();
    }

    void restoreSession(const std::string& text)
    {
        if (text.find_first_not_of(" \t\r\n") == std::string::npos)
            return;
        bool ok = false;
        const Json s = Json::parse(text, &ok);
        if (! ok || ! s.isObject())
            return;
        applySettings(s.get("settings"));
        {
            const std::lock_guard<std::mutex> lock(fMutex);
            fUi = s.get("ui");
            fLive = s.get("live");
            fPending.clear();
            for (const Json& b : s.get("pending").items())
                fPending.push_back(barFromJson(b));
            fSerial = fPending.empty() ? fSerial : std::max(fSerial, fPending.back().serial);
            fSentUpTo = 0;
            fClip = s.get("clip");
            applyPlayback();
        }
        setChordMap(s.get("chordMap"));
    }

    // ── Bars (non-real-time) ───────────────────────────────────────────────

    /** Turn what the audio thread captured into bars. A worker thread calls it often. */
    void service()
    {
        Event e;
        std::vector<Bar> finished;
        std::vector<Tap> taps;
        while (pop(e))
        {
            if (e.kind == kTap)
                taps.push_back(Tap { e.pitch, e.q });
            else if (e.kind == kChord)
            {
                const std::lock_guard<std::mutex> lock(fMutex);
                fHeardChord = { (uint16_t) e.bar, (int) e.pitch, true };
            }
            else
                consume(e, finished);
        }
        fScheduler.reclaim();
        if (finished.empty() && taps.empty())
            return;
        const std::lock_guard<std::mutex> lock(fMutex);
        for (const Tap& t : taps)
            keepTap(t);
        for (Bar& b : finished)
        {
            b.serial = ++fSerial;
            fPending.push_back(std::move(b));
        }
        while (fPending.size() > kMaxPending)
            fPending.pop_front();
    }

    size_t pendingCount() const { const std::lock_guard<std::mutex> lock(fMutex); return fPending.size(); }
    std::vector<Bar> pendingBars() const { const std::lock_guard<std::mutex> lock(fMutex); return { fPending.begin(), fPending.end() }; }

    // ── The audio thread ───────────────────────────────────────────────────

    /** One block: capture what came in (when listening and the host plays), then the take's notes into `out`, sorted. */
    void process(const enkerli::Transport& host, const HostBar& hostBar, double sampleRate, uint32_t frames,
                 const InEvent* in, uint32_t inCount, enkerli::EventBlock& out) noexcept
    {
        // No host transport at all: its own clock stands in for one, when it runs.
        enkerli::Transport t = host;
        HostBar hb = hostBar;
        fHostless.store(! host.valid, std::memory_order_relaxed);
        if (! host.valid)
            runClock(t, hb, sampleRate, frames);
        const bool hostPlaying = t.valid && t.playing;
        fHostPlaying.store(hostPlaying, std::memory_order_relaxed);
        fLastPpq.store(t.ppq, std::memory_order_relaxed);
        readTaps(t, sampleRate, in, inCount);
        steer(in, inCount);
        capture(t, hb, sampleRate, in, inCount, hostPlaying);
        fScheduler.process(t, sampleRate, frames, out);
        out.sort();
    }

    void panic(enkerli::EventBlock& out) noexcept { fScheduler.panic(out); }

private:
    /** Its own clock, as a host's transport for this block, then one block on. A pause holds its place. */
    void runClock(enkerli::Transport& t, HostBar& hb, double sampleRate, uint32_t frames) noexcept
    {
        if (fClockRewind.exchange(false, std::memory_order_relaxed))
            fClockQ = 0.0;
        if (! clockOn() || sampleRate <= 0.0)
            return;
        const double bpm = clockBpm();
        const int bar = (int) std::floor(fClockQ / 4.0);
        t.valid = true;
        t.playing = true;
        t.own = true;
        t.bpm = bpm;
        t.ppq = fClockQ;
        hb.valid = true;
        hb.index = bar;
        hb.num = 4;
        hb.den = 4;
        hb.lengthQ = 4.0;
        hb.startQ = bar * 4.0;
        fClockQ += frames * bpm / 60.0 / sampleRate;
    }

    // ── The ring: audio thread → service() ─────────────────────────────────

    enum Kind : uint8_t { kOn, kOff, kBar, kStop, kTap, kChord };

    struct Event
    {
        Kind kind;
        uint8_t pitch, vel, ch;   // ch 1-16
        bool chord;
        int bar;                  // the host's bar the event falls in
        double q;                 // host quarters
        double barStartQ, barLenQ;
        uint8_t num, den;
    };

    static constexpr int kCapacity = 4096;
    std::array<Event, (size_t) kCapacity> fRing {};
    std::atomic<int> fWritePos { 0 }, fReadPos { 0 };

    void push(const Event& e) noexcept
    {
        const int w = fWritePos.load(std::memory_order_relaxed);
        const int next = (w + 1) % kCapacity;
        if (next == fReadPos.load(std::memory_order_acquire))
            return; // full: drop (the service thread is far behind)
        fRing[(size_t) w] = e;
        fWritePos.store(next, std::memory_order_release);
    }

    bool pop(Event& e) noexcept
    {
        const int r = fReadPos.load(std::memory_order_relaxed);
        if (r == fWritePos.load(std::memory_order_acquire))
            return false;
        e = fRing[(size_t) r];
        fReadPos.store((r + 1) % kCapacity, std::memory_order_release);
        return true;
    }

    /** Taps in this block: each chooses its chord at once (the last one wins) and goes to the ring for the page. */
    void readTaps(const enkerli::Transport& t, double sampleRate, const InEvent* in, uint32_t inCount) noexcept
    {
        if (! tapping())
            return;
        const int ch = tapChannel();
        const double bpm = t.bpm > 0.0 ? t.bpm : 120.0;
        const double qPerFrame = sampleRate > 0.0 ? bpm / 60.0 / sampleRate : 0.0;
        for (uint32_t i = 0; i < inCount; ++i)
        {
            const InEvent& m = in[i];
            if (m.size < 3 || (m.data[0] & 0xF0) != 0x90 || m.data[2] == 0 || (m.data[0] & 0x0F) + 1 != ch)
                continue;
            const int s = tapSlotFor(m.data[1]);
            if (s < 0)
                continue;
            choose(s);
            Event e {};
            e.kind = kTap;
            e.pitch = (uint8_t) s;
            e.q = t.ppq + m.frame * qPerFrame;
            push(e);
        }
    }

    /**
     * The chord channel steering (Follow at once): keeps which of its notes
     * are held, and when a block brings a new note, chooses the memorized
     * chord with the same pitch classes. A chord the map doesn't have goes to
     * the page once the block after it brings no more notes (a chord's notes
     * can straddle two blocks), with its lowest note as the bass.
     */
    void steer(const InEvent* in, uint32_t inCount) noexcept
    {
        const int chords = chordChannel();
        bool struck = false;
        for (uint32_t i = 0; i < inCount; ++i)
        {
            const InEvent& m = in[i];
            if (m.size < 3 || chords == 0 || (m.data[0] & 0x0F) + 1 != chords)
                continue;
            const int status = m.data[0] & 0xF0;
            const uint8_t pitch = m.data[1] & 0x7F;
            if (status == 0x90 && m.data[2] > 0)
            {
                if (fHeldCount[pitch] < 255)
                    ++fHeldCount[pitch];
                struck = true;
            }
            else if ((status == 0x80 || status == 0x90) && fHeldCount[pitch] > 0)
                --fHeldCount[pitch];
        }
        uint16_t mask = 0;
        int low = -1;
        for (int p = 0; p < 128; ++p)
            if (fHeldCount[p] > 0)
            {
                mask |= (uint16_t) (1u << (p % 12));
                if (low < 0)
                    low = p;
            }
        fHeldMask.store(mask, std::memory_order_relaxed);
        if (! tapping() || ! steering())
        {
            fMissPending = false;
            return;
        }
        if (struck)
        {
            const int s = slotForChord(mask);
            if (s >= 0)
            {
                choose(s);
                fMissPending = false;
            }
            else
                fMissPending = mask != 0;
            return;
        }
        if (fMissPending)
        {
            fMissPending = false;
            if (mask != 0 && slotForChord(mask) < 0)
            {
                Event e {};
                e.kind = kChord;
                e.bar = (int) mask;
                e.pitch = (uint8_t) std::max(0, low);
                push(e);
            }
        }
    }

    void capture(const enkerli::Transport& t, const HostBar& hb, double sampleRate,
                 const InEvent* in, uint32_t inCount, bool hostPlaying) noexcept
    {
        const bool on = hostPlaying && hb.valid && hb.lengthQ > 0.0 && listening();
        if (! on)
        {
            if (fWasCapturing)
                push(Event { kStop, 0, 0, 0, false, 0, t.ppq, 0.0, 0.0, 0, 0 });
            fWasCapturing = false;
            fHostBar.store(hostPlaying && hb.valid ? hb.index : -1, std::memory_order_relaxed);
            return;
        }
        fHostBar.store(hb.index, std::memory_order_relaxed);
        const Event barEvent { kBar, 0, 0, 0, false, hb.index, hb.startQ, hb.startQ, hb.lengthQ,
                               (uint8_t) hb.num, (uint8_t) hb.den };
        // A new bar, or a jump (the host looped or moved): the service closes what came before.
        if (! fWasCapturing || hb.index != fLastBar)
            push(barEvent);
        fWasCapturing = true;
        fLastBar = hb.index;

        const double bpm = t.bpm > 0.0 ? t.bpm : 120.0;
        const double qPerFrame = sampleRate > 0.0 ? bpm / 60.0 / sampleRate : 0.0;
        const int pattern = patternChannel(), chords = chordChannel();
        for (uint32_t i = 0; i < inCount; ++i)
        {
            const InEvent& m = in[i];
            if (m.size < 3)
                continue;
            const int status = m.data[0] & 0xF0;
            if (status != 0x80 && status != 0x90)
                continue;
            const int ch = (m.data[0] & 0x0F) + 1;
            if (tapping() && ch == tapChannel())
                continue; // taps choose chords; they are not playing to learn
            const bool isChord = chords != 0 && ch == chords;
            if (! isChord && pattern != 0 && ch != pattern)
                continue;
            const double q = t.ppq + m.frame * qPerFrame;
            // A block can cross the bar line: what falls after it belongs to the next bar.
            Event e = barEvent;
            if (q >= hb.startQ + hb.lengthQ - 1e-9)
            {
                e.bar = hb.index + 1;
                e.barStartQ = hb.startQ + hb.lengthQ;
            }
            e.q = q;
            e.pitch = m.data[1];
            e.ch = (uint8_t) ch;
            e.chord = isChord;
            const bool noteOn = status == 0x90 && m.data[2] > 0;
            e.kind = noteOn ? kOn : kOff;
            e.vel = noteOn ? m.data[2] : 0;
            push(e);
            if (noteOn && ! isChord)
                fHeard.fetch_add(1, std::memory_order_relaxed);
        }
    }

    // ── Assembling bars (service thread) ───────────────────────────────────

    struct Open
    {
        int pitch, ch;
        bool chord;
        double startQ;
        int vel;
        int bar;
    };

    struct OpenBar
    {
        Bar bar;
        double startQ = 0.0, lengthQ = 4.0;
    };

    std::vector<Open> fSounding;     // notes on, not yet off
    std::vector<OpenBar> fOpen;      // bars still being heard (at most two: this one and the next)

    OpenBar* openBar(int index, double startQ, double lengthQ, int num, int den)
    {
        for (OpenBar& b : fOpen)
            if (b.bar.index == index)
                return &b;
        OpenBar b;
        b.bar.index = index;
        b.bar.num = num;
        b.bar.den = den;
        b.startQ = startQ;
        b.lengthQ = lengthQ;
        fOpen.push_back(std::move(b));
        return &fOpen.back();
    }

    void addNote(OpenBar& b, const Open& o, double endQ)
    {
        const double start = std::max(0.0, o.startQ - b.startQ);
        const double len = std::max(1.0 / 128.0, std::min(endQ, b.startQ + b.lengthQ) - o.startQ);
        (o.chord ? b.bar.chordNotes : b.bar.notes).push_back(BarNote { start, len, o.pitch, o.vel, o.ch });
    }

    /** Close every open bar before `index` (all of them for -1): it is finished. */
    void closeBefore(int index, std::vector<Bar>& finished, bool carryChords)
    {
        std::sort(fOpen.begin(), fOpen.end(), [](const OpenBar& a, const OpenBar& b) { return a.bar.index < b.bar.index; });
        while (! fOpen.empty() && (index < 0 || fOpen.front().bar.index < index))
        {
            OpenBar b = std::move(fOpen.front());
            fOpen.erase(fOpen.begin());
            const double end = b.startQ + b.lengthQ;
            // Notes still sounding: cut at the bar line. A held chord goes on into the next bar,
            // as if played again there, so that bar knows what it was played against.
            for (auto it = fSounding.begin(); it != fSounding.end();)
            {
                if (it->bar != b.bar.index) { ++it; continue; }
                addNote(b, *it, end);
                if (it->chord && carryChords && index >= 0)
                {
                    it->startQ = end;
                    it->bar = b.bar.index + 1;
                    ++it;
                }
                else
                    it = fSounding.erase(it);
            }
            if (! b.bar.notes.empty() || ! b.bar.chordNotes.empty())
            {
                std::sort(b.bar.notes.begin(), b.bar.notes.end(), [](const BarNote& x, const BarNote& y) { return x.start < y.start; });
                finished.push_back(std::move(b.bar));
            }
        }
    }

    void consume(const Event& e, std::vector<Bar>& finished)
    {
        switch (e.kind)
        {
        case kTap:
        case kChord:
            return; // service() takes taps and heard chords before they get here
        case kStop:
            // The host stopped (or listening did): a bar cut short is not a bar to learn.
            fOpen.clear();
            fSounding.clear();
            fLastBarSeen = -1;
            return;
        case kBar:
            if (fLastBarSeen >= 0 && e.bar != fLastBarSeen + 1 && e.bar != fLastBarSeen)
            {
                // A jump: the bar we were in is unfinished. Drop it, keep nothing sounding.
                fOpen.clear();
                fSounding.clear();
            }
            else
                closeBefore(e.bar, finished, true);
            fLastBarSeen = e.bar;
            openBar(e.bar, e.barStartQ, e.barLenQ, e.num, e.den);
            return;
        case kOn:
        {
            openBar(e.bar, e.barStartQ, e.barLenQ, e.num, e.den);
            // The same key again before its off: the first one ends here.
            for (auto it = fSounding.begin(); it != fSounding.end(); ++it)
                if (it->pitch == e.pitch && it->ch == e.ch)
                {
                    if (OpenBar* b = find(it->bar))
                        addNote(*b, *it, e.q);
                    fSounding.erase(it);
                    break;
                }
            fSounding.push_back(Open { e.pitch, e.ch, e.chord, e.q, e.vel, e.bar });
            return;
        }
        case kOff:
            for (auto it = fSounding.begin(); it != fSounding.end(); ++it)
                if (it->pitch == e.pitch && it->ch == e.ch)
                {
                    if (OpenBar* b = find(it->bar))
                        addNote(*b, *it, e.q);
                    fSounding.erase(it);
                    break;
                }
            return;
        }
    }

    OpenBar* find(int index)
    {
        for (OpenBar& b : fOpen)
            if (b.bar.index == index)
                return &b;
        return nullptr;
    }

    // ── Under fMutex ───────────────────────────────────────────────────────

    static Json barJson(const Bar& b)
    {
        auto notes = [](const std::vector<BarNote>& v) {
            Json a = Json::array();
            for (const BarNote& n : v)
            {
                Json o = Json::object();
                o.set("start", Json::number(std::round(n.start * 1e4) / 1e4));
                o.set("len", Json::number(std::round(n.len * 1e4) / 1e4));
                o.set("pitch", Json::number(n.pitch));
                o.set("vel", Json::number(n.vel));
                o.set("ch", Json::number(n.ch));
                a.push(std::move(o));
            }
            return a;
        };
        Json o = Json::object();
        o.set("serial", Json::number((double) b.serial));
        o.set("index", Json::number(b.index));
        o.set("num", Json::number(b.num));
        o.set("den", Json::number(b.den));
        o.set("notes", notes(b.notes));
        o.set("chordNotes", notes(b.chordNotes));
        return o;
    }

    static Bar barFromJson(const Json& j)
    {
        auto notes = [](const Json& a) {
            std::vector<BarNote> v;
            for (const Json& n : a.items())
                v.push_back(BarNote { n.number("start", 0.0), n.number("len", 0.25), (int) n.number("pitch", 60),
                                      (int) n.number("vel", 96), (int) n.number("ch", 1) });
            return v;
        };
        Bar b;
        b.serial = (uint64_t) j.number("serial", 0.0);
        b.index = (int) j.number("index", 0.0);
        b.num = (int) j.number("num", 4.0);
        b.den = (int) j.number("den", 4.0);
        b.notes = notes(j.get("notes"));
        b.chordNotes = notes(j.get("chordNotes"));
        return b;
    }

    Json settingsJson() const
    {
        Json s = Json::object();
        s.set("listening", Json::boolean(listening()));
        s.set("playing", Json::boolean(playing()));
        s.set("patternChannel", Json::number(patternChannel()));
        s.set("chordChannel", Json::number(chordChannel()));
        s.set("thru", Json::boolean(thru()));
        s.set("listenToOwnPort", Json::boolean(listenToOwnPort()));
        s.set("tapping", Json::boolean(tapping()));
        s.set("tapChannel", Json::number(tapChannel()));
        s.set("tapBase", Json::number(tapBase()));
        s.set("steer", Json::boolean(steering()));
        s.set("clock", Json::boolean(clockOn()));
        s.set("clockBpm", Json::number(clockBpm()));
        s.set("direction", Json::string(direction()));
        return s;
    }

    void applySettings(const Json& s)
    {
        if (! s.isObject())
            return;
        setListening(s.flag("listening", listening()));
        setPatternChannel((int) s.number("patternChannel", patternChannel()));
        setChordChannel((int) s.number("chordChannel", chordChannel()));
        setThru(s.flag("thru", thru()));
        setListenToOwnPort(s.flag("listenToOwnPort", listenToOwnPort()));
        setTapChannel((int) s.number("tapChannel", tapChannel()));
        setTapBase((int) s.number("tapBase", tapBase()));
        setSteering(s.flag("steer", steering()));
        setClockBpm(s.number("clockBpm", clockBpm()));
        setClock(s.flag("clock", clockOn()));
        const Json& dir = s.get("direction");
        if (dir.isString())
            setDirection(dir.asString());
        setTapping(s.flag("tapping", tapping()));
        setPlaying(s.flag("playing", playing()));
    }

    std::string sessionForPage()
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        Json o = Json::object();
        o.set("settings", settingsJson());
        o.set("ui", fUi);
        o.set("live", fLive);
        Json pending = Json::array();
        for (const Bar& b : fPending)
            pending.push(barJson(b));
        o.set("pending", std::move(pending));
        o.set("clip", fClip);
        fSentUpTo = fPending.empty() ? fSentUpTo : fPending.back().serial;
        return o.dump();
    }

    bool unsentBars(std::string& payload)
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        Json bars = Json::array();
        for (const Bar& b : fPending)
            if (b.serial > fSentUpTo)
                bars.push(barJson(b));
        if (bars.size() == 0)
            return false;
        fSentUpTo = fPending.back().serial;
        Json o = Json::object();
        o.set("bars", std::move(bars));
        payload = o.dump();
        return true;
    }

    bool unsentTaps(std::string& payload)
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        if (fTapsSent >= fTaps.size())
            return false;
        Json a = Json::array();
        for (size_t i = fTapsSent; i < fTaps.size(); ++i)
        {
            Json o = Json::object();
            o.set("slot", Json::number(fTaps[i].slot));
            o.set("q", Json::number(std::round(fTaps[i].q * 1e4) / 1e4));
            a.push(std::move(o));
        }
        fTapsSent = fTaps.size();
        Json o = Json::object();
        o.set("taps", std::move(a));
        payload = o.dump();
        return true;
    }

    /** Under fMutex. */
    void keepTap(const Tap& t)
    {
        fTaps.push_back(t);
        while (fTaps.size() > kMaxTaps)
        {
            fTaps.pop_front();
            if (fTapsSent > 0)
                --fTapsSent;
        }
    }

    /** The last chord heard that the map didn't have, once, for the page. */
    bool unsentChord(std::string& payload)
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        if (! fHeardChord.unsent)
            return false;
        fHeardChord.unsent = false;
        Json o = Json::object();
        o.set("mask", Json::number(fHeardChord.mask));
        o.set("bass", Json::number(fHeardChord.bass));
        payload = o.dump();
        return true;
    }

    /** A tap's choice: which group of the clip plays (any thread). */
    void choose(int s) noexcept
    {
        fSlot.store(s, std::memory_order_relaxed);
        updateGroup();
    }

    /** With Tap to play on, the chosen slot's group (or a rest); otherwise every note. */
    void updateGroup() noexcept
    {
        if (! tapping())
        {
            fScheduler.selectGroup(enkerli::ClipScheduler::kAllGroups);
            return;
        }
        const int s = slot();
        fScheduler.selectGroup(s >= 0 && s < kSlots ? s : enkerli::ClipScheduler::kSilentGroup);
    }

    void acknowledge(uint64_t upTo)
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        while (! fPending.empty() && fPending.front().serial <= upTo)
            fPending.pop_front();
    }

    void setClip(const Json& clip)
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        fClip = clip;
        applyPlayback();
    }

    /** The kept clip to the scheduler while PLAY is on; nothing otherwise (its notes end). */
    void applyPlayback()
    {
        if (! playing() || ! fClip.isObject())
        {
            fScheduler.clear();
            return;
        }
        enkerli::Clip clip;
        clip.lengthBeats = fClip.number("lengthQ", 0.0);
        clip.loop = true;
        for (const Json& n : fClip.get("notes").items())
        {
            enkerli::ClipNote cn = enkerli::ClipNote::fromPage(n.number("start", 0.0), n.number("len", 0.25),
                                                               (int) n.number("pitch", 60), (int) n.number("vel", 96),
                                                               (int) n.number("ch", 1));
            cn.group = (uint8_t) std::clamp((int) n.number("group", 0.0), 0, kSlots - 1);
            // A slide (GloriArp's shaping): the page sends glide on every note when slides are on.
            const Json& glide = n.get("glide");
            if (glide.isNumber())
                cn.glideMs = (int16_t) std::clamp((int) std::lround(glide.asNumber()), 0, 2000);
            clip.notes.push_back(cn);
        }
        fScheduler.setClip(std::move(clip));
    }

    enkerli::ClipScheduler fScheduler;

    mutable std::mutex fMutex;
    Json fUi, fLive, fClip, fChordMapJson = Json::array();
    struct HeardChord { uint16_t mask = 0; int bass = 0; bool unsent = false; };
    HeardChord fHeardChord;
    std::deque<Bar> fPending;
    std::deque<Tap> fTaps;
    size_t fTapsSent = 0;
    uint64_t fSerial = 0, fSentUpTo = 0;
    bool fPageReady = false;

    std::atomic<bool> fListening { true }, fPlaying { false }, fThru { true }, fListenToOwnPort { false }, fTapping { false }, fSteering { false };
    std::array<std::atomic<uint32_t>, kMapSize> fChordMap {};   // (mask << 8) | (slot + 1); 0 ends the list
    std::atomic<uint16_t> fHeldMask { 0 };
    std::atomic<int> fPatternChannel { 0 }, fChordChannel { 16 }, fTapChannel { 15 }, fTapBase { 36 };
    std::atomic<int> fSlot { kRestSlot };     // nothing until the first tap
    std::atomic<double> fLastPpq { 0.0 };

    // Audio thread only.
    std::array<uint8_t, 128> fHeldCount {};   // chord-channel notes held, by pitch
    bool fMissPending = false;
    bool fWasCapturing = false;
    int fLastBar = -1;
    // Service thread only.
    int fLastBarSeen = -1;
    // For the page.
    std::atomic<bool> fHostPlaying { false };
    std::atomic<bool> fHostless { false };
    // Its own clock: set from the page, run on the audio thread (fClockQ, quarters since bar 1).
    std::atomic<bool> fClockOn { false };
    std::atomic<double> fClockBpm { 120.0 };
    std::atomic<bool> fClockRewind { false };
    double fClockQ = 0.0;
    std::atomic<int> fHostBar { -1 };
    std::atomic<uint32_t> fHeard { 0 };
};

} // namespace gloriarp

#endif // GLORIARP_CORE_HPP_INCLUDED
