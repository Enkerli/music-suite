// A minimal CLAP host for the Take Player (bin/TakePlayer.clap), with the page closed, as when a project
// opens: its identity, its ports, that MIDI passes through untouched and in order, and that the take it had
// open comes back with the project. The harness is GloriArp's (../../gloriarp-dpf/tests/clap_host_test.cpp),
// itself Consort's.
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
    CLAP_VERSION, nullptr, "takeplayer-test-host", "test", "", "0.1",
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

    float peak = 0.0f;   // the loudest sample out since it was last reset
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

            // The stereo output, filled with a value no silence has, to see that every sample is written.
            std::vector<float> L(n, 9.0f), R(n, 9.0f);
            float* chans[2] = { L.data(), R.data() };
            clap_audio_buffer_t ob {};
            ob.data32 = chans; ob.channel_count = 2;
            clap_process_t pr {};
            pr.steady_time = frame; pr.frames_count = n;
            pr.audio_outputs = &ob; pr.audio_outputs_count = 1;
            pr.transport = songQuarters ? &tr : nullptr;
            pr.in_events = &inList; pr.out_events = &outList;
            const clap_process_status st = p->process(p, &pr);
            CHECK(st != CLAP_PROCESS_ERROR, "process error");
            CHECK(oe.ordered, "output events not in time order");
            for (uint32_t i = 0; i < n; ++i) peak = std::max(peak, std::max(std::fabs(L[i]), std::fabs(R[i])));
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

int main(int argc, char** argv)
{
    const char* path = argc > 1 ? argv[1] : "bin/TakePlayer.clap/TakePlayer.clap";
    void* lib = dlopen(path, RTLD_NOW | RTLD_LOCAL);
    if (! lib) { std::printf("cannot load %s: %s\n", path, dlerror()); return 2; }
    auto* entry = (const clap_plugin_entry_t*) dlsym(lib, "clap_entry");
    CHECK(entry && entry->init(path), "clap_entry init");
    auto* factory = (const clap_plugin_factory_t*) entry->get_factory(CLAP_PLUGIN_FACTORY_ID);
    CHECK(factory && factory->get_plugin_count(factory) == 1, "one plugin in the factory");
    const clap_plugin_descriptor_t* d = factory->get_plugin_descriptor(factory, 0);
    std::printf("plugin: %s (%s) %s\n", d->name, d->id, d->version);
    CHECK(! std::strcmp(d->id, "com.enkerli.takeplayer"), "CLAP id");
    CHECK(! std::strcmp(d->name, "Take Player"), "its name");
    bool instrument = false;
    for (const char* const* f = d->features; f && *f; ++f) if (! std::strcmp(*f, CLAP_PLUGIN_FEATURE_INSTRUMENT)) instrument = true;
    CHECK(instrument, "an instrument: the take's sound goes into the host");

    Session s;
    s.p = factory->create_plugin(factory, &gHost, d->id);
    CHECK(s.p && s.p->init(s.p), "create and init");
    auto* np = (const clap_plugin_note_ports_t*) s.p->get_extension(s.p, CLAP_EXT_NOTE_PORTS);
    CHECK(np && np->count(s.p, true) == 1 && np->count(s.p, false) == 1, "one note port in, one out");
    auto* ap = (const clap_plugin_audio_ports_t*) s.p->get_extension(s.p, CLAP_EXT_AUDIO_PORTS);
    clap_audio_port_info_t api {};
    CHECK(ap && ap->count(s.p, true) == 0 && ap->count(s.p, false) == 1 && ap->get(s.p, 0, false, &api) && api.channel_count == 2,
          "no audio in, one stereo out");
    auto* st = (const clap_plugin_state_t*) s.p->get_extension(s.p, CLAP_EXT_STATE);
    CHECK(st != nullptr, "state extension");

    // The Mac's window: only on the Mac code path built on Linux (`make glue`), whose page is a stand-in.
    auto* gui = (const clap_plugin_gui_t*) s.p->get_extension(s.p, CLAP_EXT_GUI);
#ifndef TAKEPLAYER_TEST_STUB_PAGE
    if (gui && gui->is_api_supported(s.p, CLAP_WINDOW_API_COCOA, false))
        std::puts("the Mac window: not opened (a real page needs a real view)");
    gui = nullptr;
#endif
    if (gui && gui->is_api_supported(s.p, CLAP_WINDOW_API_COCOA, false))
    {
        std::puts("the Mac window: created, sized, shown, closed");
        const char* api = nullptr; bool floating = true;
        CHECK(gui->get_preferred_api(s.p, &api, &floating) && ! std::strcmp(api, CLAP_WINDOW_API_COCOA) && ! floating, "cocoa, embedded");
        CHECK(gui->create(s.p, CLAP_WINDOW_API_COCOA, false), "gui create");
        uint32_t w = 0, h = 0;
        CHECK(gui->get_size(s.p, &w, &h) && w == 900 && h == 680, "the Take Player's size, got %ux%u", w, h);
        int view = 0;
        clap_window_t win {}; win.api = CLAP_WINDOW_API_COCOA; win.cocoa = &view;
        CHECK(gui->set_parent(s.p, &win), "shown in the host's view");
        gui->destroy(s.p);
    }

    CHECK(s.p->activate(s.p, s.sr, 1, 4096), "activate");
    CHECK(s.p->start_processing(s.p), "start processing");

    // 1. MIDI in passes through, every channel, at its own frame, with and without a transport.
    std::puts("MIDI passes through");
    s.timed = {
        { 0, 0x9F, 51, 70 }, { 10, 0x90, 60, 90 }, { 700, 0x80, 60, 0 }, { 1030, 0xB0, 1, 64 },
        { 1500, 0x8F, 51, 0 }, { 2000, 0xE3, 0, 64 },
    };   // in time order, as a host sends them
    double pos = 0.0;
    s.run(2048, 512, true, 120.0, 4, 4, &pos);
    CHECK(s.out.size() == 6, "six events out, got %zu", s.out.size());
    for (const Session::Timed& t : s.timed)
    {
        bool found = false;
        for (const Out& e : s.out) found = found || (e.frame == t.frame && e.s == t.s && e.d1 == t.d1 && e.d2 == t.d2);
        CHECK(found, "event %02x %d at frame %ld comes out where it went in", t.s, t.d1, t.frame);
    }
    CHECK(openNotes(s.out, "through") == 0, "nothing left sounding");
    s.timed.clear(); s.out.clear();
    s.run(4096, 512, false, 120.0, 4, 4, nullptr);
    CHECK(s.out.empty(), "with no take loaded: no MIDI of its own");
    CHECK(s.peak == 0.0f, "and silence, every sample written (peak %g)", s.peak);

    // 2. The session: the take that was open comes back.
    std::puts("the open take is kept with the project");
    CHECK(loadState(s, st, "{\"v\":1,\"take\":\"twirl-two-rings\"}"), "a session loads");
    const std::string saved = saveState(s, st);
    CHECK(saved.find("twirl-two-rings") != std::string::npos, "and saves as loaded");
    CHECK(loadState(s, st, "not json"), "a broken session still loads");
    CHECK(saveState(s, st).find("twirl-two-rings") == std::string::npos, "as no take");
    CHECK(count(saved, "\"take\"") == 1, "one take in the session");

    s.p->stop_processing(s.p);
    s.p->deactivate(s.p);
    s.p->destroy(s.p);
    entry->deinit();
    dlclose(lib);
    std::printf("%d checks, %d failures\n", gChecks, gFailures);
    return gFailures ? 1 : 0;
}
