// A minimal CLAP host for GloriArp (bin/GloriArp.clap), with the page closed, as
// when a project opens: it feeds MIDI in under a host transport and checks
// that the bars are captured into the session, that input passes through (but
// not the chord channel), and that a kept take loops on host time.
// The harness is Consort's (../../consort-dpf/tests/clap_host_test.cpp).
//
// Build and run: make -C tests clap

#include "../../consort-dpf/dpf/distrho/src/clap/entry.h"
#include "../../consort-dpf/dpf/distrho/src/clap/plugin-factory.h"
#include "../../consort-dpf/dpf/distrho/src/clap/ext/note-ports.h"
#include "../../consort-dpf/dpf/distrho/src/clap/ext/audio-ports.h"
#include "../../consort-dpf/dpf/distrho/src/clap/ext/state.h"
#include "../../consort-dpf/dpf/distrho/src/clap/ext/gui.h"
#include "../../consort-dpf/dpf/distrho/src/clap/stream.h"

#include <dlfcn.h>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <map>
#include <string>
#include <vector>
#include <chrono>
#include <thread>

static int gFailures = 0, gChecks = 0;
#define CHECK(cond, ...) do { ++gChecks; if (!(cond)) { ++gFailures; std::printf("  FAIL %s:%d: ", __FILE__, __LINE__); std::printf(__VA_ARGS__); std::printf("\n"); } } while (0)

struct Out { long frame; uint8_t s, d1, d2; };

// ---- host side ----------------------------------------------------------
static const void* hostGetExtension(const clap_host_t*, const char*) { return nullptr; }
static void hostNoop(const clap_host_t*) {}
static clap_host_t gHost = {
    CLAP_VERSION, nullptr, "gloriarp-test-host", "test", "", "0.1",
    hostGetExtension, hostNoop, hostNoop, hostNoop,
};

struct InEvents
{
    std::vector<const clap_event_header_t*> list;
    static uint32_t size(const clap_input_events_t* l) { return (uint32_t) ((InEvents*) l->ctx)->list.size(); }
    static const clap_event_header_t* get(const clap_input_events_t* l, uint32_t i) { return ((InEvents*) l->ctx)->list[i]; }
};

struct OutEvents
{
    long blockStart = 0;
    std::vector<Out>* sink = nullptr;
    uint32_t lastTime = 0;
    bool ordered = true;
    static bool push(const clap_output_events_t* l, const clap_event_header_t* h)
    {
        auto* self = (OutEvents*) l->ctx;
        if (h->time < self->lastTime) self->ordered = false;
        self->lastTime = h->time;
        if (h->space_id == CLAP_CORE_EVENT_SPACE_ID && h->type == CLAP_EVENT_MIDI)
        {
            auto* m = (const clap_event_midi_t*) h;
            self->sink->push_back({ self->blockStart + (long) h->time, m->data[0], m->data[1], m->data[2] });
        }
        else if (h->space_id == CLAP_CORE_EVENT_SPACE_ID && (h->type == CLAP_EVENT_NOTE_ON || h->type == CLAP_EVENT_NOTE_OFF))
        {
            auto* n = (const clap_event_note_t*) h;
            const uint8_t st = (uint8_t) ((h->type == CLAP_EVENT_NOTE_ON ? 0x90 : 0x80) | (n->channel & 15));
            self->sink->push_back({ self->blockStart + (long) h->time, st, (uint8_t) n->key, (uint8_t) std::lround(n->velocity * 127) });
        }
        return true;
    }
};

struct Session
{
    const clap_plugin_t* p = nullptr;
    double sr = 48000.0;
    long frame = 0;
    std::vector<Out> out;
    std::vector<clap_event_midi_t> pendingMidi;
    struct Timed { long frame; uint8_t s, d1, d2; };
    std::vector<Timed> timed;

    /** Play `frames` in blocks of `block`, transport as given (nullptr: none). */
    void run(long frames, uint32_t block, bool playing, double bpm, int num, int den, double* songQuarters)
    {
        long done = 0;
        while (done < frames)
        {
            const uint32_t n = (uint32_t) std::min<long>(block, frames - done);
            clap_event_transport_t tr {};
            tr.header = { sizeof(tr), 0, CLAP_CORE_EVENT_SPACE_ID, CLAP_EVENT_TRANSPORT, 0 };
            tr.flags = CLAP_TRANSPORT_HAS_TEMPO | CLAP_TRANSPORT_HAS_BEATS_TIMELINE | CLAP_TRANSPORT_HAS_TIME_SIGNATURE
                     | (playing ? CLAP_TRANSPORT_IS_PLAYING : 0);
            tr.tempo = bpm;
            tr.tsig_num = (uint16_t) num; tr.tsig_denom = (uint16_t) den;
            if (songQuarters) tr.song_pos_beats = (clap_beattime) std::llround(*songQuarters * (double) CLAP_BEATTIME_FACTOR);

            for (const Timed& t : timed)
                if (t.frame >= frame && t.frame < frame + (long) n)
                {
                    clap_event_midi_t m {};
                    m.header = { sizeof(m), (uint32_t) (t.frame - frame), CLAP_CORE_EVENT_SPACE_ID, CLAP_EVENT_MIDI, 0 };
                    m.data[0] = t.s; m.data[1] = t.d1; m.data[2] = t.d2;
                    pendingMidi.push_back(m);
                }
            InEvents in;
            for (auto& e : pendingMidi) in.list.push_back(&e.header);
            clap_input_events_t inList { &in, InEvents::size, InEvents::get };
            OutEvents oe; oe.blockStart = frame; oe.sink = &out;
            clap_output_events_t outList { &oe, OutEvents::push };

            clap_process_t pr {};
            pr.steady_time = frame; pr.frames_count = n;
            pr.transport = songQuarters ? &tr : nullptr;
            pr.in_events = &inList; pr.out_events = &outList;
            const clap_process_status st = p->process(p, &pr);
            CHECK(st != CLAP_PROCESS_ERROR, "process error");
            CHECK(oe.ordered, "output events not in time order");
            pendingMidi.clear();

            frame += n; done += n;
            if (songQuarters && playing) *songQuarters += n * bpm / 60.0 / sr;
        }
    }
};

static bool isOn(const Out& e) { return (e.s & 0xF0) == 0x90 && e.d2 > 0; }
static bool isOff(const Out& e) { return (e.s & 0xF0) == 0x80 || ((e.s & 0xF0) == 0x90 && e.d2 == 0); }

static int openNotes(const std::vector<Out>& ev, const char* what)
{
    std::map<int, int> sounding;
    for (const Out& e : ev)
    {
        const int key = (e.s & 15) * 128 + e.d1;
        if (isOn(e)) { CHECK(sounding[key] == 0, "%s: on over sounding note", what); sounding[key] = 1; }
        else if (isOff(e)) { CHECK(sounding[key] == 1, "%s: off without on (ch %d note %d)", what, e.s & 15, e.d1); sounding[key] = 0; }
    }
    int open = 0; for (auto& kv : sounding) open += kv.second; return open;
}

struct Bytes
{
    std::string data; size_t pos = 0;
    static int64_t read(const clap_istream_t* s, void* buf, uint64_t n)
    {
        auto* b = (Bytes*) s->ctx;
        const size_t k = std::min<size_t>((size_t) n, b->data.size() - b->pos);
        std::memcpy(buf, b->data.data() + b->pos, k); b->pos += k; return (int64_t) k;
    }
    static int64_t write(const clap_ostream_t* s, const void* buf, uint64_t n)
    {
        ((Bytes*) s->ctx)->data.append((const char*) buf, (size_t) n); return (int64_t) n;
    }
};


/** DPF's CLAP state: "__dpf_state_begin__", key, value, "__dpf_state_end__", NUL-separated, then 0xFE. */
static std::string dpfState(const std::string& json)
{
    std::string s = "__dpf_state_begin__"; s += '\0';
    s += "session"; s += '\0'; s += json; s += '\0';
    s += "__dpf_state_end__"; s += '\0'; s += '\xfe'; s += '\0';
    return s;
}

static std::string saveState(Session& s, const clap_plugin_state_t* st)
{
    Bytes out;
    clap_ostream_t os { &out, Bytes::write };
    CHECK(st && st->save(s.p, &os), "session saves");
    return out.data;
}

static bool loadState(Session& s, const clap_plugin_state_t* st, const std::string& json)
{
    Bytes in; in.data = dpfState(json);
    clap_istream_t is { &in, Bytes::read };
    return st && st->load(s.p, &is);
}

static int count(const std::string& hay, const std::string& needle)
{
    int n = 0;
    for (size_t at = hay.find(needle); at != std::string::npos; at = hay.find(needle, at + 1)) ++n;
    return n;
}

/** Note-ons on a channel (0-based) as quarter-note positions from frame `from`. */
static std::vector<double> onsQuarters(const std::vector<Out>& ev, long from, int ch, double bpm, double sr)
{
    std::vector<double> q;
    for (const Out& e : ev) if (e.frame >= from && isOn(e) && (e.s & 15) == ch) q.push_back((e.frame - from) * bpm / 60.0 / sr);
    return q;
}

int main(int argc, char** argv)
{
    const char* path = argc > 1 ? argv[1] : "bin/GloriArp.clap/GloriArp.clap";
    void* lib = dlopen(path, RTLD_NOW | RTLD_LOCAL);
    if (! lib) { std::printf("cannot load %s: %s\n", path, dlerror()); return 2; }
    auto* entry = (const clap_plugin_entry_t*) dlsym(lib, "clap_entry");
    CHECK(entry && entry->init(path), "clap_entry init");
    auto* factory = (const clap_plugin_factory_t*) entry->get_factory(CLAP_PLUGIN_FACTORY_ID);
    CHECK(factory && factory->get_plugin_count(factory) == 1, "one plugin in the factory");
    const clap_plugin_descriptor_t* d = factory->get_plugin_descriptor(factory, 0);
    std::printf("plugin: %s (%s) %s\n", d->name, d->id, d->version);
    CHECK(! std::strcmp(d->id, "com.enkerli.gloriarp"), "CLAP id");
    bool noteEffect = false;
    for (const char* const* f = d->features; f && *f; ++f) if (! std::strcmp(*f, CLAP_PLUGIN_FEATURE_NOTE_EFFECT)) noteEffect = true;
    CHECK(noteEffect, "note-effect feature");

    Session s;
    s.p = factory->create_plugin(factory, &gHost, d->id);
    CHECK(s.p && s.p->init(s.p), "create and init");
    auto* np = (const clap_plugin_note_ports_t*) s.p->get_extension(s.p, CLAP_EXT_NOTE_PORTS);
    CHECK(np && np->count(s.p, true) == 1 && np->count(s.p, false) == 1, "one note port in, one out");
    auto* st = (const clap_plugin_state_t*) s.p->get_extension(s.p, CLAP_EXT_STATE);
    CHECK(st != nullptr, "state extension");

    // The Mac's window (apple/GloriArpGlue.cpp adds the GUI to DPF's CLAP): checked
    // only when this is the Mac code path built on Linux (`make glue`, which
    // defines GLORIARP_TEST_STUB_PAGE), whose page is a stand-in, so a made-up
    // parent view is safe. The real Mac CLAP would put WKWebView in that made-up
    // view, so it is skipped there; DPF's own Linux UI is X11: skipped too.
    auto* gui = (const clap_plugin_gui_t*) s.p->get_extension(s.p, CLAP_EXT_GUI);
#ifndef GLORIARP_TEST_STUB_PAGE
    if (gui && gui->is_api_supported(s.p, CLAP_WINDOW_API_COCOA, false))
        std::puts("the Mac window: not opened (a real page needs a real view)");
    gui = nullptr;
#endif
    if (gui && gui->is_api_supported(s.p, CLAP_WINDOW_API_COCOA, false))
    {
        std::puts("the Mac window: created, sized, shown, closed");
        const char* api = nullptr; bool floating = true;
        CHECK(gui->get_preferred_api(s.p, &api, &floating) && ! std::strcmp(api, CLAP_WINDOW_API_COCOA) && ! floating, "cocoa, embedded");
        CHECK(! gui->is_api_supported(s.p, CLAP_WINDOW_API_COCOA, true), "no floating window");
        CHECK(gui->create(s.p, CLAP_WINDOW_API_COCOA, false), "gui create");
        uint32_t w = 0, h = 0;
        CHECK(gui->get_size(s.p, &w, &h) && w == 620 && h == 460, "GloriArp's size, got %ux%u", w, h);
        CHECK(gui->set_size(s.p, 700, 500) && gui->get_size(s.p, &w, &h) && w == 700 && h == 500, "resized");
        int view = 0;
        clap_window_t win {}; win.api = CLAP_WINDOW_API_COCOA; win.cocoa = &view;
        CHECK(gui->set_parent(s.p, &win), "shown in the host's view");
        gui->destroy(s.p);
    }

    CHECK(s.p->activate(s.p, s.sr, 1, 4096), "activate");
    CHECK(s.p->start_processing(s.p), "start processing");
    const double bpm = 120.0;
    const long q = (long) (s.sr * 60.0 / bpm);   // frames per quarter

    // 1. The host plays two bars of 4/4 with a clip on channel 1 and E♭7 held on channel 16.
    std::puts("listening: two bars in, a chord on channel 16");
    s.timed = {
        { 0, 0x90, 60, 90 }, { q / 2, 0x80, 60, 0 },
        { 2 * q, 0x90, 63, 80 }, { 3 * q, 0x80, 63, 0 },
        { 5 * q, 0x90, 62, 100 }, { 5 * q + q / 4, 0x80, 62, 0 },
        { 0, 0x9F, 51, 70 }, { 0, 0x9F, 55, 70 }, { 0, 0x9F, 61, 70 },
        { 8 * q - 10, 0x8F, 51, 0 }, { 8 * q - 10, 0x8F, 55, 0 }, { 8 * q - 10, 0x8F, 61, 0 },
    };
    double pos = 0.0;
    s.run(9 * q, 512, true, bpm, 4, 4, &pos);       // into bar 3, so bar 2 has closed
    s.timed.clear();
    int ch1 = 0, ch16 = 0;
    for (auto& e : s.out) { if (isOn(e) && (e.s & 15) == 0) ++ch1; if ((e.s & 15) == 15) ++ch16; }
    CHECK(ch1 == 3, "the clip's 3 notes pass through, got %d", ch1);
    CHECK(ch16 == 0, "the chord channel stays in, got %d events", ch16);

    // The plugin assembles bars off the audio thread: wait for both (up to 5 s;
    // a busy CI runner can take longer than a fixed pause), then read them.
    std::string saved;
    for (int i = 0; i < 100; ++i) {
        std::this_thread::sleep_for(std::chrono::milliseconds(50));
        saved = saveState(s, st);
        const size_t at = saved.find("\"pending\"");
        if (at != std::string::npos && count(saved.substr(at), "\"serial\"") >= 2) break;
    }
    const size_t pending = saved.find("\"pending\"");
    CHECK(pending != std::string::npos, "the session has pending bars");
    const std::string tailOf = pending == std::string::npos ? "" : saved.substr(pending);
    CHECK(count(tailOf, "\"serial\"") == 2, "two bars waiting for the page, got %d", count(tailOf, "\"serial\""));
    CHECK(tailOf.find("\"pitch\":60") != std::string::npos && tailOf.find("\"pitch\":62") != std::string::npos, "with the notes heard");
    CHECK(count(tailOf, "\"pitch\":51") == 2, "E♭7's root in both bars' chord notes, got %d", count(tailOf, "\"pitch\":51"));

    // 2. Stop: what came in is closed, and nothing more is heard.
    std::puts("host stops");
    s.run(4096, 512, false, bpm, 4, 4, &pos);
    CHECK(openNotes(s.out, "stop") == 0, "notes left sounding after stop");

    // 3. A session with a kept take and Play on: it loops on host time.
    std::puts("a kept take loops under the host's transport");
    const std::string take = "{\"v\":1,\"settings\":{\"listening\":false,\"playing\":true,\"patternChannel\":0,\"chordChannel\":16,\"thru\":true},"
        "\"ui\":{\"bars\":1},\"live\":null,\"pending\":[],"
        "\"clip\":{\"lengthQ\":4,\"notes\":[{\"start\":0,\"len\":0.5,\"pitch\":72,\"vel\":100,\"ch\":2},{\"start\":2.5,\"len\":0.5,\"pitch\":74,\"vel\":90,\"ch\":2}]}}";
    CHECK(loadState(s, st, take), "session with a take loads");
    saved = saveState(s, st);
    CHECK(saved.find("\"pitch\":74") != std::string::npos && saved.find("\"pending\":[]") != std::string::npos, "it saves as loaded");
    long start = s.frame; pos = 0.0;
    s.run(8 * q - 8, 512, true, bpm, 4, 4, &pos);
    auto on = onsQuarters(s.out, start, 1, bpm, s.sr);
    const double want[] = { 0, 2.5, 4, 6.5 };
    CHECK(on.size() == 4, "4 ons over two loops, got %zu", on.size());
    for (size_t i = 0; i < on.size() && i < 4; ++i) CHECK(std::fabs(on[i] - want[i]) < 0.001, "on %zu at quarter %.4f", i, on[i]);
    s.run(4096, 512, false, bpm, 4, 4, &pos);
    CHECK(openNotes(s.out, "all") == 0, "every note closed after stop");

    // 4. 6/8 at quarter = 90 from quarter 1: CLAP positions are quarters, whatever the meter.
    std::puts("6/8 at 90, starting at quarter 1");
    start = s.frame; pos = 1.0;
    s.run((long) (4 * 60.0 / 90.0 * s.sr) - 8, 480, true, 90.0, 6, 8, &pos);
    on = onsQuarters(s.out, start, 1, 90.0, s.sr);
    CHECK(on.size() == 2 && std::fabs(on[0] - 1.5) < 0.001 && std::fabs(on[1] - 3.0) < 0.001,
          "ons at 2.5 and 4 (1.5 and 3 from the start), got %zu", on.size());
    s.run(4096, 512, false, 90.0, 6, 8, &pos);

    s.p->stop_processing(s.p);
    s.p->deactivate(s.p);
    s.p->destroy(s.p);
    entry->deinit();
    dlclose(lib);
    std::printf("%d checks, %d failures\n", gChecks, gFailures);
    return gFailures ? 1 : 0;
}
