/*
 * ConsortCore: everything the Consort plugin does, without a framework, so
 * the DPF plugin is a thin shell and the tests drive the same code a host
 * does. A port of the JUCE build's ConsortProcessor and ConsortEditor
 * (plugins/arranger/Source, retired 2026-12-07: see the git history), message for message
 * (apps/arranger/src/bridge-contract.js):
 *
 *   - plays the chosen version as a host-synced looping clip, a MIDI channel
 *     per part (ClipScheduler), and keeps playing it with the window closed,
 *     because the clip is part of the saved state;
 *   - plays the clip's expression with its notes (ExpressionLane), and the
 *     setup the synth needs once;
 *   - plays auditions with the host: locked to its beats while it plays, on
 *     its own clock while it is stopped unless the page asks to wait for the
 *     host's Play; an audition that was playing with the host waits for it
 *     once it stops;
 *   - captures notes from MIDI in with their beat positions (recording);
 *   - writes the page's choices to the suite library folder, one new file per
 *     item, never replacing one (enkerliLibrarySave, SuiteLibrary.hpp): the
 *     record MTILT learns from (docs/SMALL_LOCAL_MODEL.md);
 *   - keeps the page's whole state in the session:
 *       { "v": 1, "ui": <the page's state>, "clip": <the chosen clip> }
 *     (the JUCE build's format, so one can be read by the other).
 *
 * Threads: the page's messages, the session and the 10 Hz idle come from
 * non-real-time threads (one lock between them); process() is the audio
 * thread's and never locks, allocates or frees.
 */

#ifndef CONSORT_CORE_HPP_INCLUDED
#define CONSORT_CORE_HPP_INCLUDED

#include "ClipScheduler.hpp"
#include "ExpressionLane.hpp"
#include "Json.hpp"
#include "SuiteLibrary.hpp"

#include <array>
#include <cstring>
#include <atomic>
#include <mutex>
#include <string>
#include <vector>

namespace consort {

using enkerli::Json;

/** What the core asks of the shell it runs in. Called on the thread that delivered the message. */
class Shell
{
public:
    virtual ~Shell() {}
    /** To the page: window.__ENKERLI__.receive(id, payload), payload already JSON. */
    virtual void emit(const char* id, const std::string& payloadJson) = 0;
    /** Save bytes through the native dialog (or the iPad's share sheet). */
    virtual void saveFile(const std::string& name, const std::vector<uint8_t>& bytes) = 0;
    /** Open a file through the native picker; the shell answers with fileOpened(…). */
    virtual void openFile(const std::string& patterns) = 0;
    /** The runtime facts for the page's "runtime" message (host, format, memory…), as a JSON object. */
    virtual Json runtime() = 0;
};

/** A MIDI message coming in, as the shell got it from the host. */
struct InEvent
{
    uint32_t frame;
    uint8_t data[3];
    uint8_t size;
};

class ConsortCore
{
public:
    struct Captured
    {
        double beat;   // host beat (quarter notes) while the host plays, else the free clock
        int note;
        int velocity;  // 0 for a note-off
        bool on;
    };

    // ── The page's messages (non-real-time) ────────────────────────────────

    /** One message from the page. False for an id the contract doesn't have. */
    bool handle(const std::string& id, const Json& p, Shell& shell)
    {
        if (id == "uiReady")
        {
            fPageReady = true;
            shell.emit("state", uiStateJson());
            shell.emit("runtime", shell.runtime().dump());
            return true;
        }
        if (id == "enkerliSetClip") { applyClip(p); return true; }
        if (id == "enkerliClearClip") { clearClip(); return true; }
        if (id == "enkerliState") { storeUiState(p); return true; }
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
        if (id == "enkerliLibrarySave")
        {
            // The page names the file and writes the envelope; the folder is
            // the suite's (SuiteLibrary.hpp), shared with GloriArp and the rest.
            const std::string file = p.text("file");
            std::string error;
            const bool ok = enkerli::suitelib::writeNewItem(file, p.text("text"), error);
            Json o = Json::object();
            o.set("file", Json::string(file));
            o.set("ok", Json::boolean(ok));
            if (! ok) o.set("error", Json::string(error));
            shell.emit("enkerliLibrarySaved", o.dump());
            return true;
        }
        if (id == "consortFreeRun") { setFreeRun(p.flag("on", false), p.number("bpm", 0.0)); return true; }
        if (id == "consortAudition") { setAudition(p.flag("on", false), p.number("bpm", 0.0)); return true; }
        if (id == "consortSeek") { fScheduler.seek(p.number("beat", 0.0)); return true; }
        if (id == "consortDirection") { setDirection(p.text("direction", "forward")); return true; }
        if (id == "consortWaitForHost") { setWaitForHost(p.flag("on", false)); return true; }
        if (id == "consortRecord") { setRecording(p.flag("on", false), p.number("bpm", 0.0)); return true; }
        return false;
    }

    /** "enkerli {"id":…, "payload":…}", as the page's DPF backend posts it (bridge.js). */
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

    /** A file the native picker read, for the page. */
    static std::string fileOpenedPayload(const std::string& name, const std::vector<uint8_t>& bytes)
    {
        Json o = Json::object();
        o.set("name", Json::string(name));
        o.set("b64", Json::string(enkerli::base64Encode(bytes.data(), bytes.size())));
        return o.dump();
    }

    /** The window closes: free run (recording over the chords, which the page holds) ends with it.
        An audition plays on: the host's Stop ends a free-running one, and the page offers Stop when it opens again. */
    void pageClosed()
    {
        fPageReady = false;
        setFreeRun(false, 0.0);
    }

    /** About 10 times a second while the page is up: transport, captured notes, and runtime every ~2 s. */
    void idle(Shell& shell)
    {
        reclaim();
        if (! fPageReady)
            return;
        shell.emit("transport", transportJson());
        if (++fRuntimeTick % 20 == 0)
            shell.emit("runtime", shell.runtime().dump());
        std::string captured;
        if (drainCaptured(captured))
            shell.emit("consortCapture", captured);
    }

    // ── The session ────────────────────────────────────────────────────────

    std::string sessionState() const
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        Json s = Json::object();
        s.set("v", Json::number(1));
        s.set("ui", fUiState);
        s.set("clip", fKeptClip);
        return s.dump();
    }

    /** A session's state: the page's, and the kept clip, which plays at once, window open or not. */
    void restoreSession(const std::string& text)
    {
        // Nothing to restore (DPF's default value, or a host sending the state it never got): keep what's here.
        if (text.find_first_not_of(" \t\r\n") == std::string::npos)
            return;
        bool ok = false;
        const Json s = Json::parse(text, &ok);
        const std::lock_guard<std::mutex> lock(fMutex);
        fUiState = ok ? s.get("ui") : Json();
        fKeptClip = ok ? s.get("clip") : Json();
        if (fKeptClip.isObject())
            playClip(fKeptClip);
        else
            stopClip();
    }

    std::string uiStateJson() const
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        return fUiState.dump();
    }

    bool hasKeptClip() const
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        return fKeptClip.isObject();
    }

    // ── Clips and clocks (non-real-time) ───────────────────────────────────

    void applyClip(const Json& clip)
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        if (clip.flag("keep", false))
            fKeptClip = clip;
        playClip(clip);
    }

    void clearClip()
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        fKeptClip = Json();
        stopClip();
    }

    void storeUiState(const Json& state)
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        fUiState = state;
    }

    /** Play without the host's transport (recording over the chords), at the page's tempo. */
    void setFreeRun(bool on, double bpm)
    {
        setTempo(bpm);
        fFreeRun.store(on, std::memory_order_relaxed);
        updateClock();
    }

    /** An audition starts or stops: with the host while it plays; while it is stopped on
        the plugin's own clock (at bpm), unless waitForHost: then silent until the host's Play. */
    void setAudition(bool on, double bpm)
    {
        setTempo(bpm);
        fAuditioning.store(on, std::memory_order_relaxed);
        fAuditionFree.store(on && ! fWaitForHost.load(std::memory_order_relaxed) && ! hostPlaying(),
                            std::memory_order_relaxed);
        updateClock();
    }

    void setWaitForHost(bool wait)
    {
        fWaitForHost.store(wait, std::memory_order_relaxed);
        if (wait)
            fAuditionFree.store(false, std::memory_order_relaxed);
        updateClock();
    }

    /** A recording starts (or stops): the free clock restarts at beat 0, in step with a free-running clip. */
    void setRecording(bool on, double bpm)
    {
        if (bpm > 0.0)
            fFallbackBpm.store(bpm, std::memory_order_relaxed);
        if (on)
            fRestartClock.store(true, std::memory_order_release);
    }

    /** Which way the clip plays (DrawnQurve's three: forward, reverse, pingpong), notes and expression alike.
        On its own clock a turn keeps its place; with the host it follows the host's position. */
    void setDirection(const std::string& name)
    {
        const enkerli::Direction d = enkerli::directionFromName(name);
        const std::lock_guard<std::mutex> lock(fMutex);
        fScheduler.setDirection(d);
        fExpression.setDirection(d);
    }
    std::string direction() const { return enkerli::directionName(fScheduler.direction()); }

    /** "off", "host" (playing with the host), "free" (its own clock) or "waiting". */
    const char* auditionState() const noexcept
    {
        if (! fAuditioning.load(std::memory_order_relaxed)) return "off";
        if (hostPlaying()) return "host";
        return fAuditionFree.load(std::memory_order_relaxed) ? "free" : "waiting";
    }

    bool hostPlaying() const noexcept { return fHostPlaying.load(std::memory_order_relaxed); }

    std::string transportJson() const
    {
        Json t = Json::object();
        t.set("bpm", Json::number(fScheduler.runningBpm()));
        t.set("playing", Json::boolean(hostPlaying()));
        t.set("beat", Json::number(fScheduler.clipBeat()));
        t.set("travel", Json::number(fScheduler.travelBeat()));
        t.set("direction", Json::string(direction()));
        t.set("audition", Json::string(auditionState()));
        return t.dump();
    }

    /** Pending captured notes as a consortCapture payload; false when there are none. */
    bool drainCaptured(std::string& payload)
    {
        int r = fReadPos.load(std::memory_order_relaxed);
        const int w = fWritePos.load(std::memory_order_acquire);
        if (r == w)
            return false;
        Json events = Json::array();
        while (r != w)
        {
            const Captured& c = fRing[(size_t) r];
            Json e = Json::object();
            e.set("beat", Json::number(c.beat));
            e.set("note", Json::number(c.note));
            e.set("velocity", Json::number(c.velocity));
            e.set("on", Json::boolean(c.on));
            events.push(std::move(e));
            r = (r + 1) % kCapacity;
        }
        fReadPos.store(r, std::memory_order_release);
        Json o = Json::object();
        o.set("events", std::move(events));
        payload = o.dump();
        return true;
    }

    /** Free what the audio thread has finished with (any non-real-time thread; the idle calls it). */
    void reclaim()
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        fScheduler.reclaim();
        fExpression.reclaim();
    }

    // ── The audio thread ───────────────────────────────────────────────────

    /** One block: `out` gets the setup, the expression and the clip's notes, sorted by frame
        (incoming MIDI is the shell's to pass through). `in` is captured, not changed. */
    void process(const enkerli::Transport& t, double sampleRate, uint32_t frames,
                 const InEvent* in, uint32_t inCount, enkerli::EventBlock& out) noexcept
    {
        const bool playing = t.valid && t.playing;
        fHostPlaying.store(playing, std::memory_order_relaxed);
        // The host stopping ends an audition's own clock: it waits for the host's
        // next Play (or for Play on the page) rather than carrying on.
        if (fHostWasPlaying && ! playing && fAuditionFree.exchange(false, std::memory_order_relaxed))
            updateClock();
        fHostWasPlaying = playing;

        capture(t, sampleRate, frames, in, inCount);

        // The setup first; then the block's expression, placed where the scheduler
        // put the clip, ahead of its notes (a note's bend before its note-on).
        fExpression.processSetup(out);
        fScheduler.process(t, sampleRate, frames, out);
        fExpression.process(fScheduler.travelBeat(), fScheduler.runningBpm() / 60.0 / sampleRate, frames, out);
        out.sort();
    }

    /** All the clip's sounding notes off (the plugin deactivates). Audio thread. */
    void panic(enkerli::EventBlock& out) noexcept { fScheduler.panic(out); }

    double clipBeat() const noexcept { return fScheduler.clipBeat(); }

private:
    // Under fMutex.
    void playClip(const Json& v)
    {
        const double length = v.number("lengthBeats", 0.0);
        const bool loop = v.flag("loop", true);

        std::vector<enkerli::ExpressionLane::Event> events;
        for (const Json& e : v.get("events").items())
        {
            if (! e.isArray() || e.size() < 3)
                continue;
            double nums[4] = {0, 0, 0, 0};
            const size_t n = std::min<size_t>(e.size(), 4);
            for (size_t i = 0; i < n; ++i)
                nums[i] = e[i].asNumber();
            enkerli::ExpressionLane::Event ev;
            ev.beat = nums[0];
            ev.message = enkerli::RawMessage::from(nums + 1, n - 1);
            events.push_back(ev);
        }
        fExpression.setEvents(std::move(events), length, loop);

        const Json& setup = v.get("setup");
        if (setup.isArray())
        {
            std::vector<enkerli::RawMessage> msgs;
            for (const Json& m : setup.items())
            {
                double nums[3] = {0, 0, 0};
                const size_t n = std::min<size_t>(m.size(), 3);
                for (size_t i = 0; i < n; ++i)
                    nums[i] = m[i].asNumber();
                const enkerli::RawMessage r = enkerli::RawMessage::from(nums, m.isArray() ? n : 0);
                if (r.size > 0)
                    msgs.push_back(r);
            }
            fExpression.setSetup(std::move(msgs));
        }

        enkerli::Clip clip;
        clip.lengthBeats = length;
        clip.loop = loop;
        for (const Json& n : v.get("notes").items())
            clip.notes.push_back(enkerli::ClipNote::fromPage(n.number("startBeat", 0.0), n.number("lengthBeats", 1.0),
                                                             (int) n.number("pitch", 60), (int) n.number("velocity", 96),
                                                             (int) n.number("channel", 1)));
        fScheduler.setClip(std::move(clip));
    }

    void stopClip()
    {
        fExpression.clear();
        fScheduler.clear();
    }

    void setTempo(double bpm)
    {
        if (bpm > 0.0)
        {
            fScheduler.setFallbackBpm(bpm);
            fFallbackBpm.store(bpm, std::memory_order_relaxed);
        }
    }

    void updateClock()
    {
        fScheduler.setRunWithoutTransport(fFreeRun.load(std::memory_order_relaxed)
                                          || fAuditionFree.load(std::memory_order_relaxed));
    }

    void capture(const enkerli::Transport& t, double sampleRate, uint32_t frames, const InEvent* in, uint32_t inCount) noexcept
    {
        if (sampleRate <= 0.0)
            return;
        double bpm = fFallbackBpm.load(std::memory_order_relaxed);
        if (t.valid && t.bpm > 0.0)
            bpm = t.bpm;
        const bool playing = t.valid && t.playing;
        if (fRestartClock.exchange(false, std::memory_order_acq_rel))
            fFreeClock = 0.0;
        const double beatsPerFrame = bpm / 60.0 / sampleRate;
        const double base = playing ? t.ppq : fFreeClock;

        for (uint32_t i = 0; i < inCount; ++i)
        {
            const InEvent& e = in[i];
            if (e.size < 3)
                continue;
            const int kind = e.data[0] & 0xF0;
            const double beat = base + e.frame * beatsPerFrame;
            if (kind == 0x90 && e.data[2] > 0)
                push({ beat, e.data[1], e.data[2], true });
            else if (kind == 0x80 || kind == 0x90)
                push({ beat, e.data[1], 0, false });
        }
        fFreeClock += frames * beatsPerFrame;
    }

    void push(const Captured& c) noexcept
    {
        const int w = fWritePos.load(std::memory_order_relaxed);
        const int next = (w + 1) % kCapacity;
        if (next == fReadPos.load(std::memory_order_acquire))
            return; // full: drop the newest (the page closes notes left open)
        fRing[(size_t) w] = c;
        fWritePos.store(next, std::memory_order_release);
    }

    enkerli::ClipScheduler fScheduler;
    enkerli::ExpressionLane fExpression;

    mutable std::mutex fMutex;
    Json fUiState, fKeptClip;
    bool fPageReady = false;
    int fRuntimeTick = 0;

    // Capture: the free clock (audio thread only) and the ring.
    static constexpr int kCapacity = 2048;
    std::array<Captured, (size_t) kCapacity> fRing {};
    std::atomic<int> fWritePos { 0 }, fReadPos { 0 };
    std::atomic<bool> fRestartClock { false };
    std::atomic<double> fFallbackBpm { 120.0 };
    double fFreeClock = 0.0;

    // Who runs the clip while the host is stopped.
    std::atomic<bool> fFreeRun { false }, fAuditioning { false }, fAuditionFree { false }, fWaitForHost { false };
    std::atomic<bool> fHostPlaying { false };
    bool fHostWasPlaying = false; // audio thread only
};

} // namespace consort

#endif // CONSORT_CORE_HPP_INCLUDED
