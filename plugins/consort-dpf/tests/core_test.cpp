// Consort's core (core/ConsortCore.hpp), checked as the JUCE build's
// processor was (plugins/arranger/Tests/ProcessorTests.cpp, retired: git history), case for case,
// plus the page's messages, the session format and the JSON underneath.
// Build: make -C tests core   (also with sanitizers: core-asan, core-tsan)

#include "../core/ConsortCore.hpp"
#include "../core/JuceSession.hpp"

#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <new>
#include <set>
#include <string>
#include <thread>
#include <utility>
#include <vector>

// ---- allocation counting: process() must not allocate --------------------
static thread_local bool gCounting = false;
static std::atomic<long> gAllocs { 0 };
void* operator new(std::size_t n)
{
    if (gCounting) gAllocs.fetch_add(1);
    if (void* p = std::malloc(n ? n : 1)) return p;
    throw std::bad_alloc();
}
void operator delete(void* p) noexcept { if (gCounting) gAllocs.fetch_add(1); std::free(p); }
void operator delete(void* p, std::size_t) noexcept { operator delete(p); }
// The nothrow forms too (libstdc++'s stable_sort uses them): every new here pairs with the delete above.
void* operator new(std::size_t n, const std::nothrow_t&) noexcept
{
    if (gCounting) gAllocs.fetch_add(1);
    return std::malloc(n ? n : 1);
}
void operator delete(void* p, const std::nothrow_t&) noexcept { operator delete(p); }
void* operator new[](std::size_t n) { return operator new(n); }
void* operator new[](std::size_t n, const std::nothrow_t&) noexcept { return operator new(n, std::nothrow); }
void operator delete[](void* p) noexcept { operator delete(p); }
void operator delete[](void* p, std::size_t) noexcept { operator delete(p); }

static int gFailures = 0, gChecks = 0;
#define CHECK(cond, ...) do { ++gChecks; if (!(cond)) { ++gFailures; std::printf("  FAIL %s:%d: ", __FILE__, __LINE__); std::printf(__VA_ARGS__); std::printf("\n"); } } while (0)

using consort::ConsortCore;
using enkerli::Json;

struct Msg { long at; uint8_t d[3]; uint8_t size; };

struct FakeShell : consort::Shell
{
    std::vector<std::pair<std::string, std::string>> sent;
    std::string savedName;
    std::vector<uint8_t> savedBytes;
    std::string openPatterns;
    void emit(const char* id, const std::string& payload) override { sent.emplace_back(id, payload); }
    void saveFile(const std::string& name, const std::vector<uint8_t>& bytes) override { savedName = name; savedBytes = bytes; }
    void openFile(const std::string& patterns) override { openPatterns = patterns; }
    Json runtime() override { Json o = Json::object(); o.set("framework", Json::string("dpf")); return o; }
    const std::string* last(const char* id) const
    {
        for (auto it = sent.rbegin(); it != sent.rend(); ++it) if (it->first == id) return &it->second;
        return nullptr;
    }
};

/** A host: a transport and blocks of a size. */
struct Host
{
    bool playing = false;
    bool valid = true;
    double bpm = 120.0, ppq = 0.0, sr = 48000.0;
    enkerli::EventBlock* block = new enkerli::EventBlock();
    ~Host() { delete block; }

    /** Every message out of `blocks` blocks, with its absolute frame. */
    std::vector<Msg> run(ConsortCore& c, int blocks, uint32_t size = 512, std::vector<consort::InEvent> in = {})
    {
        std::vector<Msg> out;
        out.reserve(4096);
        for (int b = 0; b < blocks; ++b)
        {
            enkerli::Transport t; t.valid = valid; t.playing = playing; t.ppq = ppq; t.bpm = bpm;
            block->clear();
            gCounting = true;
            c.process(t, sr, size, b == 0 ? in.data() : nullptr, b == 0 ? (uint32_t) in.size() : 0, *block);
            gCounting = false;
            for (uint32_t i = 0; i < block->size(); ++i)
            {
                const auto& e = (*block)[i];
                out.push_back({ (long) b * size + e.frame, { e.data[0], e.data[1], e.data[2] }, e.size });
            }
            if (playing) ppq += size * bpm / 60.0 / sr;
        }
        return out;
    }

    std::set<std::pair<int, int>> ons(ConsortCore& c, int blocks)
    {
        std::set<std::pair<int, int>> s;
        for (const Msg& m : run(c, blocks))
            if ((m.d[0] & 0xF0) == 0x90 && m.d[2] > 0) s.insert({ (m.d[0] & 15) + 1, m.d[1] });
        return s;
    }

    /** Host beats of each note-on of `pitch` while the host plays. */
    std::vector<double> onsetsAt(ConsortCore& c, int blocks, int pitch, uint32_t size = 512)
    {
        std::vector<double> at;
        const double startPpq = ppq;
        const double perFrame = bpm / 60.0 / sr;
        for (const Msg& m : run(c, blocks, size))
            if ((m.d[0] & 0xF0) == 0x90 && m.d[2] > 0 && m.d[1] == pitch && playing)
                at.push_back(startPpq + m.at * perFrame);
        return at;
    }
};

static std::string note(double start, double length, int pitch, int channel)
{
    char buf[160];
    std::snprintf(buf, sizeof buf, "{\"startBeat\":%g,\"lengthBeats\":%g,\"pitch\":%d,\"velocity\":90,\"channel\":%d}", start, length, pitch, channel);
    return buf;
}

static Json clip(std::initializer_list<std::string> notes, double length, bool keep, const char* extra = "")
{
    std::string s = "{\"notes\":[";
    bool first = true;
    for (const auto& n : notes) { if (! first) s += ","; s += n; first = false; }
    char tail[64];
    std::snprintf(tail, sizeof tail, "],\"lengthBeats\":%g,\"loop\":true,\"keep\":%s", length, keep ? "true" : "false");
    s += tail;
    s += extra;
    s += "}";
    bool ok = false;
    Json j = Json::parse(s, &ok);
    if (! ok) { std::printf("bad test clip %s\n", s.c_str()); std::exit(2); }
    return j;
}

static void testPlaybackAndSession()
{
    std::puts("playback and the session");
    ConsortCore p;
    Host head;
    // The chosen version: three parts on channels 1-3, and the chords on 16.
    p.applyClip(clip({ note(0, 1, 72, 1), note(0, 1, 67, 2), note(0, 1, 60, 3), note(0, 4, 48, 16) }, 4, true));
    CHECK(head.ons(p, 20).empty(), "silent while the host is stopped");

    p.setFreeRun(true, 120.0);
    auto ons = head.ons(p, 20);
    CHECK(ons.count({ 1, 72 }) && ons.count({ 2, 67 }) && ons.count({ 3, 60 }) && ons.count({ 16, 48 }),
          "free run plays every part on its own channel");
    p.setFreeRun(false, 0.0);

    // An audition replaces what plays, not what the session keeps.
    p.applyClip(clip({ note(0, 1, 84, 1) }, 4, false));
    Json saved = Json::parse(p.sessionState());
    CHECK(saved.get("clip").get("notes").size() == 4, "an audition leaves the kept clip alone");

    // The page's state round-trips untouched.
    p.storeUiState(Json::parse("{\"v\":1,\"chords\":\"Dm7 | G7 | Cmaj7\",\"name\":\"caf\\u00e9 \\u2028 \\\"q\\\"\"}"));
    p.applyClip(clip({ note(0, 1, 72, 1), note(0, 1, 67, 2), note(0, 1, 60, 3), note(0, 4, 48, 16) }, 4, true));
    const std::string session = p.sessionState();
    CHECK(Json::parse(session).get("v").asNumber() == 1, "the session says its version");

    // A new instance (a session reopening): it plays with the host, window closed.
    ConsortCore q;
    Host host; host.playing = true;
    q.restoreSession(session);
    const Json ui = Json::parse(q.uiStateJson());
    CHECK(ui.text("chords") == "Dm7 | G7 | Cmaj7", "the page's state comes back");
    CHECK(ui.text("name") == "caf\xc3\xa9 \xe2\x80\xa8 \"q\"", "  ...unicode and quotes intact");
    ons = host.ons(q, 20);
    CHECK(ons.count({ 1, 72 }) && ons.count({ 16, 48 }), "a reopened session plays with the host, no window");

    q.clearClip();
    CHECK(! Json::parse(q.sessionState()).get("clip").isObject(), "nothing chosen: nothing kept");
    CHECK(host.ons(q, 20).empty(), "nothing chosen: silent");

    // A JUCE build's session (same format, pretty-printed) reads the same.
    ConsortCore r;
    r.restoreSession("{\n  \"v\": 1,\n  \"ui\": {\"chords\": \"C\"},\n  \"clip\": " + clip({ note(0, 1, 62, 1) }, 4, true).dump() + "\n}");
    Host h2; h2.playing = true;
    CHECK(Json::parse(r.uiStateJson()).text("chords") == "C" && h2.ons(r, 20).count({ 1, 62 }), "a JUCE build's session reads the same");
    // ...and as the JUCE build saved it, through the stream DPF's CLAP reads (core/JuceSession.hpp):
    // VST3 adds JUCE's private data after the session; AU, AUv3 and CLAP give the session alone.
    const std::string juceSession = "{\"v\":1,\"ui\":{\"chords\":\"F\"},\"clip\":" + clip({ note(0, 1, 65, 1) }, 4, true).dump() + "}";
    std::string vst3 = juceSession;
    vst3.append(8, '\0');
    vst3 += std::string("\x01\x02tree", 6);
    vst3.append("\x06\0\0\0\0\0\0\0", 8);
    vst3 += "JUCEPrivateData";
    for (const std::string& saved : { juceSession, vst3, "\n " + juceSession })
    {
        std::string stream;
        CHECK(consort::sessionFromJuce(saved, stream), "a JUCE state becomes DPF's stream");
        // DPF's stream: key, value, ... split by NULs; the session is the value after "session".
        const std::string head = std::string("__dpf_state_begin__\0session\0", 28);
        CHECK(stream.compare(0, head.size(), head) == 0, "  ...the one state, \"session\"");
        const std::string value = stream.substr(head.size(), stream.find('\0', head.size()) - head.size());
        CHECK(value == juceSession, "  ...the session alone, without JUCE's private data");
        ConsortCore j;
        j.restoreSession(value);
        Host h3; h3.playing = true;
        CHECK(Json::parse(j.uiStateJson()).text("chords") == "F" && h3.ons(j, 20).count({ 1, 65 }), "  ...and it plays");
    }
    std::string untouched;
    CHECK(! consort::sessionFromJuce(std::string("__dpf_state_begin__\0session\0{}\0__dpf_state_end__\0", 49), untouched)
          && ! consort::sessionFromJuce("", untouched), "DPF's own stream, or nothing, is left alone");
    ConsortCore bad;
    bad.restoreSession("not json");
    CHECK(bad.uiStateJson() == "null" && ! bad.hasKeptClip(), "a damaged session: nothing, and no crash");
}

static void testCapture()
{
    std::puts("capture");
    ConsortCore p;
    Host host; host.playing = true; host.ppq = 8.0;
    std::vector<consort::InEvent> in = { { 24000, { 0x90, 64, 100 }, 3 }, { 36000, { 0x80, 64, 0 }, 3 } };
    host.run(p, 1, 48000, in);
    std::string payload;
    CHECK(p.drainCaptured(payload), "captured something");
    Json got = Json::parse(payload).get("events");
    CHECK(got.size() == 2 && std::abs(got[0].number("beat", 0) - 9.0) < 1e-9 && got[0].flag("on", false)
              && got[0].number("velocity", 0) == 100 && std::abs(got[1].number("beat", 0) - 9.5) < 1e-9 && ! got[1].flag("on", true),
          "captured notes carry the host's beat");

    // With the host stopped, a recording counts from its own start.
    host.playing = false;
    host.bpm = 60.0;
    p.setRecording(true, 60.0);
    host.run(p, 1, 48000);
    host.run(p, 1, 48000, { { 12000, { 0x90, 67, 80 }, 3 } });
    CHECK(p.drainCaptured(payload), "captured again");
    got = Json::parse(payload).get("events");
    CHECK(got.size() == 1 && std::abs(got[0].number("beat", 0) - 1.25) < 1e-9, "host stopped: beats from the recording's start");
    CHECK(! p.drainCaptured(payload), "nothing more");
    // A note-on with velocity 0 is a note-off.
    host.run(p, 1, 512, { { 0, { 0x91, 60, 0 }, 3 } });
    p.drainCaptured(payload);
    CHECK(! Json::parse(payload).get("events")[0].flag("on", true), "velocity 0 is an off");
}

static void testAuditions()
{
    std::puts("auditions follow the host");
    ConsortCore p;
    Host host;
    p.applyClip(clip({ note(2, 1, 70, 1) }, 4, false));
    p.setAudition(true, 120.0);
    CHECK(host.ons(p, 200).count({ 1, 70 }) == 1, "host stopped: an audition runs on its own clock");
    CHECK(std::string(p.auditionState()) == "free", "  ...and says so");

    host.playing = true;
    host.ppq = 8.0;
    const auto at = host.onsetsAt(p, 200, 70);
    bool locked = ! at.empty();
    for (double b : at) locked &= std::abs(std::fmod(b, 4.0) - 2.0) < 1e-3;
    CHECK(locked && std::abs(at.front() - 10.0) < 1e-3, "the host starts: the audition locks to its beats, bar-aligned");
    CHECK(std::string(p.auditionState()) == "host", "  ...and says so");

    host.playing = false;
    host.run(p, 2);
    CHECK(host.ons(p, 200).empty() && std::string(p.auditionState()) == "waiting", "the host stops: the audition waits for its Play");
    host.playing = true;
    CHECK(! host.onsetsAt(p, 200, 70).empty(), "  ...and plays again with it");
    host.playing = false;
    host.run(p, 2);

    p.setAudition(false, 0.0);
    p.setWaitForHost(true);
    p.setAudition(true, 120.0);
    CHECK(host.ons(p, 200).empty() && std::string(p.auditionState()) == "waiting", "wait for the host: silent while it is stopped");
    host.playing = true;
    host.ppq = 0.0;
    const auto first = host.onsetsAt(p, 200, 70);
    CHECK(! first.empty() && std::abs(first.front() - 2.0) < 1e-3, "  ...and in time with it once it plays");
    p.setAudition(false, 0.0);
    CHECK(std::string(p.auditionState()) == "off", "stopping an audition");

    // The window closes while an audition runs on its own clock (the host stopped): it plays on.
    ConsortCore q;
    Host h2;
    q.applyClip(clip({ note(0, 1, 72, 1), note(2, 1, 74, 1) }, 4, false));
    q.setAudition(true, 120.0);
    CHECK(! h2.ons(q, 100).empty(), "an audition on its own clock plays");
    q.pageClosed();
    CHECK(h2.ons(q, 200).count({ 1, 74 }) >= 1 && std::string(q.auditionState()) == "free", "  ...and plays on with the window closed");
    // The kept clip, the host playing, window closed: it plays too.
    ConsortCore k;
    Host h3;
    k.applyClip(clip({ note(0, 1, 60, 1) }, 4, true));
    k.pageClosed();
    h3.playing = true;
    CHECK(h3.ons(k, 200).count({ 1, 60 }) >= 1, "the kept clip plays with the host, window closed");
    k.storeUiState(Json::parse("{\"v\":1,\"chords\":\"C\"}"));
    k.restoreSession("");
    CHECK(k.hasKeptClip() && Json::parse(k.uiStateJson()).text("chords") == "C", "an empty session from the host leaves the clip and the page's state alone");
}

static void testExpression()
{
    std::puts("expression");
    ConsortCore p;
    Host host;
    const char* extra = ",\"events\":[[0,225,0,72],[0,209,100],[0.5,225,0,66],[1.5,225,0,60]],\"setup\":[[176,101,0],[176,100,6],[176,6,14]]";
    const Json c = clip({ note(0, 2, 64, 2) }, 2, false, extra);
    p.applyClip(c);
    p.setFreeRun(true, 120.0);
    const auto out = host.run(p, 290);
    int setupCount = 0, ons = 0, onsBent = 0;
    bool pressureTwoBytes = false, halfBeat = false;
    int bend = -1;
    for (const Msg& m : out)
    {
        const int kind = m.d[0] & 0xF0, ch = (m.d[0] & 15) + 1;
        if (kind == 0xB0 && m.d[1] == 100 && m.d[2] == 6) ++setupCount;
        if (kind == 0xE0 && ch == 2) bend = m.d[2] * 128 + m.d[1];
        if (kind == 0x90 && m.d[2] > 0) { ++ons; if (bend == 72 * 128) ++onsBent; }
        if (kind == 0xD0 && ch == 2 && m.d[1] == 100) pressureTwoBytes = m.size == 2;
        if (kind == 0xE0 && m.d[2] == 66 && std::abs((double) (m.at % 48000) - 12000.0) <= 1.0) halfBeat = true;
    }
    CHECK(setupCount == 1 && ! out.empty() && (out.front().d[0] & 0xF0) == 0xB0, "the setup goes out once, first");
    CHECK(ons >= 3 && onsBent == ons, "a note's bend comes before its note-on, every loop (%d of %d)", onsBent, ons);
    CHECK(pressureTwoBytes, "channel pressure is a two-byte message");
    CHECK(halfBeat, "events land on their beat");

    p.applyClip(c);
    int again = 0;
    for (const Msg& m : host.run(p, 10)) again += (m.d[0] & 0xF0) == 0xB0 && m.d[1] == 100;
    CHECK(again == 0, "an unchanged setup isn't sent again");

    p.setFreeRun(false, 0.0);
    host.playing = true;
    host.ppq = 4.0;
    bool locked = false, any = false;
    for (const Msg& m : host.run(p, 100))
        if ((m.d[0] & 0xF0) == 0xE0 && m.d[2] == 60)
        {
            any = true;
            const double beat = 4.0 + m.at * 120.0 / 60.0 / 48000.0;
            locked = std::abs(std::fmod(beat, 2.0) - 1.5) < 1e-3;
        }
    CHECK(any && locked, "with the host, events follow its beats");

    p.applyClip(clip({ note(0, 1, 60, 1) }, 2, false));
    bool controllers = false;
    for (const Msg& m : host.run(p, 100)) controllers |= (m.d[0] & 0xF0) == 0xE0 || (m.d[0] & 0xF0) == 0xD0;
    CHECK(! controllers, "a clip without events sends no controllers");
}

static void testMessages()
{
    std::puts("the page's messages (bridge-contract.js)");
    ConsortCore p;
    FakeShell shell;
    const auto wire = [&](const std::string& s) { return p.handleWire(s.data(), s.size(), shell); };

    CHECK(wire("enkerli {\"id\":\"uiReady\",\"payload\":{}}"), "uiReady is handled");
    CHECK(shell.last("state") && *shell.last("state") == "null", "uiReady answers with state (null at first)");
    CHECK(shell.last("runtime") && Json::parse(*shell.last("runtime")).text("framework") == "dpf", "  ...and the runtime");

    CHECK(wire("enkerli {\"id\":\"enkerliState\",\"payload\":{\"chords\":\"F\"}}"), "enkerliState");
    shell.sent.clear();
    wire("enkerli {\"id\":\"uiReady\",\"payload\":{}}");
    CHECK(Json::parse(*shell.last("state")).text("chords") == "F", "the state comes back on the next uiReady");

    CHECK(wire("enkerli {\"id\":\"enkerliSetClip\",\"payload\":" + clip({ note(0, 1, 65, 3) }, 4, true).dump() + "}"), "enkerliSetClip");
    CHECK(p.hasKeptClip(), "  ...keep: kept");
    CHECK(wire("enkerli {\"id\":\"enkerliClearClip\",\"payload\":{}}") && ! p.hasKeptClip(), "enkerliClearClip");

    CHECK(wire("enkerli {\"id\":\"enkerliSaveFile\",\"payload\":{\"name\":\"a/b:c.mid\",\"b64\":\"TVRoZA==\"}}"), "enkerliSaveFile");
    CHECK(shell.savedName == "a-b-c.mid" && shell.savedBytes == std::vector<uint8_t>({ 'M', 'T', 'h', 'd' }), "  ...decoded, name made safe");
    CHECK(wire("enkerli {\"id\":\"enkerliOpenFile\",\"payload\":{\"patterns\":\"*.musicxml;*.mxl\"}}") && shell.openPatterns == "*.musicxml;*.mxl", "enkerliOpenFile");
    const Json opened = Json::parse(ConsortCore::fileOpenedPayload("x.mxl", { 1, 2, 3, 250 }));
    std::vector<uint8_t> back;
    CHECK(opened.text("name") == "x.mxl" && enkerli::base64Decode(opened.text("b64"), back) && back == std::vector<uint8_t>({ 1, 2, 3, 250 }), "fileOpened round-trips");

    CHECK(wire("enkerli {\"id\":\"consortAudition\",\"payload\":{\"on\":true,\"bpm\":90}}") && std::string(p.auditionState()) == "free", "consortAudition");
    CHECK(wire("enkerli {\"id\":\"consortSeek\",\"payload\":{\"beat\":2.5}}"), "consortSeek");
    CHECK(wire("enkerli {\"id\":\"consortWaitForHost\",\"payload\":{\"on\":true}}") && std::string(p.auditionState()) == "waiting", "consortWaitForHost");
    CHECK(wire("enkerli {\"id\":\"consortFreeRun\",\"payload\":{\"on\":true,\"bpm\":100}}"), "consortFreeRun");
    CHECK(wire("enkerli {\"id\":\"consortRecord\",\"payload\":{\"on\":true}}"), "consortRecord");

    {
        // enkerliLibrarySave: the page's choice logs, into the suite library folder
        // (SuiteLibrary.hpp, shared with GloriArp). A new file each time, never over one.
        namespace fs = std::filesystem;
        const fs::path dir = fs::temp_directory_path() / ("consort-lib-test-" + std::to_string((long) std::rand()));
        fs::remove_all(dir);
        setenv("ENKERLI_LIBRARY_DIR", dir.string().c_str(), 1);
        const std::string item = R"({"envelope":"enkerli-library-item","envelopeVersion":1,"id":"c0ffee12-x","kind":"choice-log",)"
                                 R"("format":"enkerli-choice-log","formatVersion":1,"title":"Consort: melody","app":"consort"})";
        Json save = Json::object();
        save.set("file", Json::string("consort-melody-c0ffee12.json"));
        save.set("text", Json::string(item));
        const auto send = [&](const Json& payload) {
            Json m = Json::object();
            m.set("id", Json::string("enkerliLibrarySave"));
            m.set("payload", payload);
            return wire("enkerli " + m.dump());
        };
        CHECK(send(save), "enkerliLibrarySave is handled");
        CHECK(shell.last("enkerliLibrarySaved") && Json::parse(*shell.last("enkerliLibrarySaved")).flag("ok", false), "  ...answers ok");
        std::string text, error;
        CHECK(enkerli::suitelib::readItem("consort-melody-c0ffee12.json", text, error) && text == item, "  ...the file holds the envelope as sent");
        save.set("text", Json::string("{}"));
        send(save);
        CHECK(! Json::parse(*shell.last("enkerliLibrarySaved")).flag("ok", true), "  ...the same name again is refused");
        CHECK(enkerli::suitelib::readItem("consort-melody-c0ffee12.json", text, error) && text == item, "  ...and the first is untouched");
        save.set("file", Json::string("../escape.json"));
        send(save);
        CHECK(! Json::parse(*shell.last("enkerliLibrarySaved")).flag("ok", true) && ! fs::exists(dir / "escape.json"), "  ...a name that leaves items/ is refused");

        // enkerliLibraryList / enkerliLibraryLoad: the same answers every shell gives (LibraryMessages.hpp).
        const auto ask = [&](const char* id, const Json& payload) {
            Json m = Json::object();
            m.set("id", Json::string(id));
            m.set("payload", payload);
            return wire("enkerli " + m.dump());
        };
        const std::string style = R"({"envelope":"enkerli-library-item","envelopeVersion":1,"id":"aaaa1111","kind":"style-model",)"
                                  R"("format":"gloriarp-style-model","formatVersion":1,"title":"Funk","savedAt":"2026-12-13T10:00:00Z","facets":{"bars":2}})";
        std::string err;
        enkerli::suitelib::writeNewItem("funk-aaaa1111.json", style, err);
        CHECK(ask("enkerliLibraryList", Json::object()), "enkerliLibraryList is handled");
        const Json all = Json::parse(*shell.last("enkerliLibrary"));
        CHECK(all.get("items").size() == 2 && all.text("dir") == dir.string(), "  ...lists every item, with the folder");
        CHECK(all.get("items")[0].text("file") == "funk-aaaa1111.json" && all.get("items")[0].get("facets").number("bars", 0) == 2,
              "  ...newest first, with facets");
        CHECK(all.get("items")[1].text("app") == "consort", "  ...and the app that wrote it");
        Json only = Json::object();
        Json kinds = Json::array();
        kinds.push(Json::string("choice-log"));
        only.set("kinds", kinds);
        ask("enkerliLibraryList", only);
        const Json some = Json::parse(*shell.last("enkerliLibrary"));
        CHECK(some.get("items").size() == 1 && some.get("items")[0].text("kind") == "choice-log", "  ...or only the kinds asked for");
        Json load = Json::object();
        load.set("file", Json::string("funk-aaaa1111.json"));
        CHECK(ask("enkerliLibraryLoad", load), "enkerliLibraryLoad is handled");
        CHECK(Json::parse(*shell.last("enkerliLibraryItem")).text("text") == style, "  ...answers the item's text");
        load.set("file", Json::string("missing-00000000.json"));
        ask("enkerliLibraryLoad", load);
        const Json missing = Json::parse(*shell.last("enkerliLibraryItem"));
        CHECK(! missing.has("text") && ! missing.text("error").empty() && missing.text("file") == "missing-00000000.json", "  ...or an error, with the file");

        // enkerliLibraryChange / enkerliLibraryEmptyTrash (LIBRARY_SPEC §11): one record per bulk edit,
        // the listing shows items as they are now, the trash apart, and only emptying removes.
        Json change = Json::object();
        Json both = Json::array();
        both.push(Json::string("aaaa1111"));
        both.push(Json::string("c0ffee12-x"));
        change.set("items", both);
        Json tags = Json::array();
        tags.push(Json::string("groove"));
        change.set("addTags", tags);
        change.set("rating", Json::number(3));
        CHECK(ask("enkerliLibraryChange", change), "enkerliLibraryChange is handled");
        CHECK(Json::parse(*shell.last("enkerliLibraryChanged")).flag("ok", false), "  ...answers ok");
        ask("enkerliLibraryList", Json::object());
        const Json edited = Json::parse(*shell.last("enkerliLibrary"));
        CHECK(edited.get("items").size() == 2 && edited.get("items")[0].get("tags").dump() == "[\"groove\"]"
              && edited.get("items")[1].number("rating", 0) == 3, "  ...and the listing shows both items as they are now");
        CHECK(enkerli::suitelib::readItem("funk-aaaa1111.json", text, error) && text == style, "  ...without touching either file");
        Json bad = Json::object();
        bad.set("items", both);
        bad.set("remove", Json::boolean(true));
        ask("enkerliLibraryChange", bad);
        CHECK(! Json::parse(*shell.last("enkerliLibraryChanged")).flag("ok", true), "  ...a page can't remove with a change");
        Json trash = Json::object();
        Json one = Json::array();
        one.push(Json::string("aaaa1111"));
        trash.set("items", one);
        trash.set("trash", Json::boolean(true));
        ask("enkerliLibraryChange", trash);
        ask("enkerliLibraryList", Json::object());
        CHECK(Json::parse(*shell.last("enkerliLibrary")).get("items").size() == 1, "  ...an item in the trash leaves the listing");
        Json trashShelf = Json::object();
        trashShelf.set("trash", Json::boolean(true));
        ask("enkerliLibraryList", trashShelf);
        const Json inTrash = Json::parse(*shell.last("enkerliLibrary"));
        CHECK(inTrash.get("items").size() == 1 && inTrash.get("items")[0].flag("trashed", false), "  ...and is listed in the trash");
        CHECK(ask("enkerliLibraryEmptyTrash", Json::object()), "enkerliLibraryEmptyTrash is handled");
        const Json emptied = Json::parse(*shell.last("enkerliLibraryEmptied"));
        CHECK(emptied.flag("ok", false) && emptied.number("items", 0) == 1 && ! fs::exists(dir / "items" / "funk-aaaa1111.json")
              && fs::exists(dir / "items" / "consort-melody-c0ffee12.json"), "  ...empties only what was in the trash");
        fs::remove_all(dir);
        unsetenv("ENKERLI_LIBRARY_DIR");
    }

    CHECK(! wire("enkerli {\"id\":\"nonsense\",\"payload\":{}}"), "an unknown id is refused");
    CHECK(! wire("enkerli {broken"), "broken JSON is refused");
    CHECK(! wire("setstate a b"), "a message without the prefix is refused");

    shell.sent.clear();
    for (int i = 0; i < 20; ++i) p.idle(shell);
    int transports = 0, runtimes = 0;
    for (auto& s : shell.sent)
    {
        if (s.first == "transport")
        {
            ++transports;
            const Json t = Json::parse(s.second);
            CHECK(t.get("bpm").isNumber() && t.get("playing").isBool() && t.get("beat").isNumber() && t.get("audition").isString(), "transport has its four fields");
        }
        runtimes += s.first == "runtime";
    }
    CHECK(transports == 20 && runtimes == 1, "idle: transport each time, runtime every 20 (%d, %d)", transports, runtimes);

    p.pageClosed();
    shell.sent.clear();
    p.idle(shell);
    CHECK(shell.sent.empty(), "nothing sent once the page has closed");
}

static void testJson()
{
    std::puts("JSON");
    bool ok = false;
    const Json j = Json::parse(" {\"a\": [1, -2.5e3, true, null, \"x\\ny\\u00e9\\ud83c\\udfb7\"], \"b\": {}} ", &ok);
    CHECK(ok && j.get("a").size() == 5 && j.get("a")[1].asNumber() == -2500 && j.get("a")[4].asString() == "x\ny\xc3\xa9\xf0\x9f\x8e\xb7", "parses");
    CHECK(Json::parse(j.dump()).dump() == j.dump(), "writes what it reads");
    CHECK(j.dump() == "{\"a\":[1,-2500,true,null,\"x\\nyé🎷\"],\"b\":{}}", "compact output: %s", j.dump().c_str());
    for (const char* badText : { "", "{", "[1,]", "{\"a\" 1}", "tru", "\"open", "1 2", "{\"a\":1,}" })
    {
        Json::parse(badText, &ok);
        CHECK(! ok, "refuses %s", badText);
    }
    std::string deep(300, '[');
    Json::parse(deep, &ok);
    CHECK(! ok, "refuses nesting too deep");
    CHECK(Json::number(0.1).dump() == "0.10000000000000001" && Json::number(3).dump() == "3", "numbers");
}

static void testThreads()
{
    std::puts("clips and messages from another thread while playing");
    ConsortCore p;
    p.setFreeRun(true, 120.0);
    std::atomic<bool> done { false };
    std::thread page([&] {
        FakeShell shell;
        for (int i = 0; i < 300 && ! done; ++i)
        {
            p.applyClip(clip({ note(0, 0.5, 60 + i % 12, 1), note(1, 0.5, 64, 2) }, 2, i % 3 == 0,
                             ",\"events\":[[0,224,0,64],[1,224,0,70]],\"setup\":[[176,101,0]]"));
            p.idle(shell);
            std::this_thread::sleep_for(std::chrono::microseconds(200));
        }
    });
    Host host;
    const long before = gAllocs.load();
    host.run(p, 4000, 128);
    done = true;
    page.join();
    CHECK(gAllocs.load() == before, "no allocation or free in process() (%ld)", gAllocs.load() - before);
}

static void testDirection()
{
    std::puts("direction");
    using XL = enkerli::ExpressionLane;
    using Lane = XL::Lane;
    auto ev = [](double beat, int a, int b, int c) {
        XL::Event e;
        e.beat = beat;
        e.message.bytes[0] = (uint8_t) a; e.message.bytes[1] = (uint8_t) b; e.message.bytes[2] = (uint8_t) c;
        e.message.size = 3;
        return e;
    };
    Lane base;
    base.lengthBeats = 2.0;
    base.loop = true;
    // A bend stream (72, 66, 60) and two controllers that must not mix.
    base.events = { ev(0, 0xE1, 0, 72), ev(0.5, 0xE1, 0, 66), ev(1.5, 0xE1, 0, 60), ev(0.25, 0xB1, 74, 10), ev(1.0, 0xB1, 74, 20),
                    ev(0.75, 0xB1, 1, 99) };
    // In reverse, at x the value is forward's at L - x.
    const Lane rev = XL::directed(base, enkerli::Direction::Reverse);
    auto valueAt = [](const Lane& l, double x, int status, int d1) {
        int v = -1;
        for (const auto& e : l.events)
            if (e.beat <= x + 1e-9 && e.message.bytes[0] == status && ((status & 0xF0) != 0xB0 || e.message.bytes[1] == d1))
                v = (status & 0xF0) == 0xE0 ? e.message.bytes[2] : e.message.bytes[2];
        return v;
    };
    bool mirrored = rev.lengthBeats == 2.0;
    for (double x : { 0.1, 0.3, 0.6, 0.9, 1.1, 1.4, 1.6, 1.9 })
    {
        const double f = 2.0 - x;
        mirrored = mirrored && valueAt(rev, x, 0xE1, 0) == valueAt(base, f, 0xE1, 0);
        // CC74's forward value before its first change is its last (looping).
        const int fwd74 = f < 0.25 ? 20 : valueAt(base, f, 0xB1, 74);
        mirrored = mirrored && valueAt(rev, x, 0xB1, 74) == fwd74;
    }
    CHECK(mirrored, "reverse: each controller holds, back to front, what it held forward");
    int mod = 0;
    for (const auto& e : rev.events) mod += e.message.bytes[0] == 0xB1 && e.message.bytes[1] == 1;
    CHECK(mod == 2, "a stream of one change is its value from the start and where it came (%d)", mod);

    const Lane pp = XL::directed(base, enkerli::Direction::PingPong);
    CHECK(pp.lengthBeats == 4.0 && valueAt(pp, 1.6, 0xE1, 0) == 60 && valueAt(pp, 2.1, 0xE1, 0) == 60
              && valueAt(pp, 3.6, 0xE1, 0) == 72, "ping-pong: there, then back");

    // The core: notes play back to front, expression with them, and the page hears where it is going.
    ConsortCore p;
    Host host;
    FakeShell shell;
    const char* extra = ",\"events\":[[0,225,0,72],[1,225,0,60]]";
    p.applyClip(clip({ note(0, 0.5, 60, 2), note(1, 0.5, 64, 2) }, 2, false, extra));
    bool ok = false;
    p.handle("consortDirection", Json::parse("{\"direction\":\"reverse\"}", &ok), shell);
    CHECK(p.direction() == "reverse", "the page chooses reverse");
    p.setFreeRun(true, 120.0);
    std::vector<int> order;
    int bendAtOn = -1, bend = -1;
    for (const Msg& m : host.run(p, 90))
    {
        const int kind = m.d[0] & 0xF0;
        if (kind == 0xE0) bend = m.d[2];
        if (kind == 0x90 && m.d[2] > 0) { order.push_back(m.d[1]); if (m.d[1] == 64 && bendAtOn < 0) bendAtOn = bend; }
    }
    CHECK(order.size() >= 2 && order[0] == 64 && order[1] == 60, "reverse: the second note first");
    CHECK(bendAtOn == 60, "its bend is the one it had forward (%d)", bendAtOn);
    const Json t = Json::parse(p.transportJson(), &ok);
    CHECK(ok && t.get("direction").asString() == "reverse" && t.number("travel", -1) >= 0.0, "the transport carries direction and travel");
    p.setFreeRun(false, 0.0);
}

int main()
{
    testPlaybackAndSession();
    testCapture();
    testAuditions();
    testExpression();
    testDirection();
    testMessages();
    testJson();
    testThreads();
    std::printf("%d checks, %d failures\n", gChecks, gFailures);
    return gFailures == 0 ? 0 : 1;
}
