// A minimal CLAP host: loads Consort's CLAP (bin/ on Linux, build-mac/ on the Mac) as a host would, drives it
// with a host transport and checks the MIDI it sends out. This tests DPF's
// real CLAP wrapper (and so the path clap-wrapper's AU/VST3 take on Apple),
// not only the core.
//
// Build: make -C tests clap CLAP=<path to the CLAP binary>

#include "../dpf/distrho/src/clap/entry.h"
#include "../dpf/distrho/src/clap/plugin-factory.h"
#include "../dpf/distrho/src/clap/ext/note-ports.h"
#include "../dpf/distrho/src/clap/ext/audio-ports.h"
#include "../dpf/distrho/src/clap/ext/state.h"
#include "../dpf/distrho/src/clap/stream.h"

#include <dlfcn.h>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <map>
#include <string>
#include <vector>

static int gFailures = 0, gChecks = 0;
#define CHECK(cond, ...) do { ++gChecks; if (!(cond)) { ++gFailures; std::printf("  FAIL %s:%d: ", __FILE__, __LINE__); std::printf(__VA_ARGS__); std::printf("\n"); } } while (0)

struct Out { long frame; uint8_t s, d1, d2; };

// ---- host side ----------------------------------------------------------
static const void* hostGetExtension(const clap_host_t*, const char*) { return nullptr; }
static void hostNoop(const clap_host_t*) {}
static clap_host_t gHost = {
    CLAP_VERSION, nullptr, "consort-test-host", "test", "", "0.1",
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

/** Arp note-ons (channel 0) as quarter-note positions. */
static std::vector<double> arpOnsQuarters(const std::vector<Out>& ev, long from, double bpm, double sr)
{
    std::vector<double> q;
    for (const Out& e : ev) if (e.frame >= from && isOn(e) && (e.s & 15) == 0) q.push_back((e.frame - from) * bpm / 60.0 / sr);
    return q;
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

static std::string note(double start, double length, int pitch, int channel)
{
    char buf[160];
    std::snprintf(buf, sizeof buf, "{\"startBeat\":%g,\"lengthBeats\":%g,\"pitch\":%d,\"velocity\":90,\"channel\":%d}", start, length, pitch, channel);
    return buf;
}

/** A session as the host keeps it: an 8-beat loop, an arp on channel 1 (quarters), a chord on 16 at 0 and 4. */
static std::string sessionJson()
{
    std::string notes;
    for (int i = 0; i < 8; ++i) notes += (notes.empty() ? "" : ",") + note(i, 0.5, 60 + (i % 4) * 4, 1);
    for (int b : { 0, 4 }) for (int p : { 48, 52, 55 }) notes += "," + note(b, 3.5, p, 16);
    return "{\"v\":1,\"ui\":{\"chords\":\"C\"},\"clip\":{\"notes\":[" + notes + "],\"lengthBeats\":8,\"loop\":true,\"keep\":true}}";
}

/** DPF's CLAP state: "__dpf_state_begin__", key, value, "__dpf_state_end__", NUL-separated, then 0xFE. */
static std::string dpfState(const std::string& json)
{
    std::string s = "__dpf_state_begin__"; s += '\0';
    s += "session"; s += '\0'; s += json; s += '\0';
    s += "__dpf_state_end__"; s += '\0'; s += '\xfe'; s += '\0';
    return s;
}

int main(int argc, char** argv)
{
    const char* path = argc > 1 ? argv[1] : "bin/Consort.clap/Consort.clap";
    void* lib = dlopen(path, RTLD_NOW | RTLD_LOCAL);
    if (! lib) { std::printf("cannot load %s: %s\n", path, dlerror()); return 2; }
    auto* entry = (const clap_plugin_entry_t*) dlsym(lib, "clap_entry");
    CHECK(entry && entry->init(path), "clap_entry init");
    auto* factory = (const clap_plugin_factory_t*) entry->get_factory(CLAP_PLUGIN_FACTORY_ID);
    CHECK(factory && factory->get_plugin_count(factory) == 1, "one plugin in the factory");
    const clap_plugin_descriptor_t* d = factory->get_plugin_descriptor(factory, 0);
    std::printf("plugin: %s (%s) %s\n", d->name, d->id, d->version);
    CHECK(! std::strcmp(d->id, "com.enkerli.arranger"), "CLAP id (the JUCE build's)");
    bool noteEffect = false;
    for (const char* const* f = d->features; f && *f; ++f) { std::printf("  feature: %s\n", *f); if (! std::strcmp(*f, CLAP_PLUGIN_FEATURE_NOTE_EFFECT)) noteEffect = true; }
    CHECK(noteEffect, "note-effect feature (clap-wrapper maps it to AU aumi)");

    Session s;
    s.p = factory->create_plugin(factory, &gHost, d->id);
    CHECK(s.p && s.p->init(s.p), "create and init");

    auto* np = (const clap_plugin_note_ports_t*) s.p->get_extension(s.p, CLAP_EXT_NOTE_PORTS);
    auto* ap = (const clap_plugin_audio_ports_t*) s.p->get_extension(s.p, CLAP_EXT_AUDIO_PORTS);
    CHECK(np && np->count(s.p, true) == 1 && np->count(s.p, false) == 1, "one note port in, one out");
    if (np)
    {
        clap_note_port_info_t info {};
        np->get(s.p, 0, false, &info);
        CHECK(info.supported_dialects & CLAP_NOTE_DIALECT_MIDI, "MIDI dialect out");
    }
    CHECK(! ap || (ap->count(s.p, true) == 0 && ap->count(s.p, false) == 0), "no audio ports");

    // The host restores a session (window closed, as when a project opens).
    auto* st = (const clap_plugin_state_t*) s.p->get_extension(s.p, CLAP_EXT_STATE);
    CHECK(st != nullptr, "state extension");
#ifdef __APPLE__
    // A session the JUCE Consort saved, as hosts hand it over (apple/ConsortGlue.cpp reads it): the
    // session alone (AU, AUv3, CLAP), and with JUCE's VST3 private data after it.
    {
        std::string vst3 = sessionJson();
        vst3.append(8, '\0');
        vst3 += std::string("\x01\x02tree", 6);
        vst3.append("\x06\0\0\0\0\0\0\0", 8);
        vst3 += "JUCEPrivateData";
        for (const std::string& juce : { sessionJson(), vst3 })
        {
            Session fresh;
            fresh.p = factory->create_plugin(factory, &gHost, d->id);
            CHECK(fresh.p && fresh.p->init(fresh.p), "create and init (for a JUCE session)");
            auto* fst = (const clap_plugin_state_t*) fresh.p->get_extension(fresh.p, CLAP_EXT_STATE);
            Bytes jin; jin.data = juce;
            clap_istream_t jis { &jin, Bytes::read };
            CHECK(fst && fst->load(fresh.p, &jis), "a JUCE session loads (%zu bytes)", juce.size());
            Bytes jout;
            clap_ostream_t jos { &jout, Bytes::write };
            CHECK(fst && fst->save(fresh.p, &jos) && jout.data.find("\"keep\":true") != std::string::npos
                  && jout.data.find("\"chords\":\"C\"") != std::string::npos,
                  "  ...and holds its clip and the page's state");
            fresh.p->destroy(fresh.p);
            fresh.p = nullptr;
        }
    }
#endif
    Bytes in; in.data = dpfState(sessionJson());
    clap_istream_t is { &in, Bytes::read };
    CHECK(st && st->load(s.p, &is), "session loads");
    Bytes saved;
    clap_ostream_t os { &saved, Bytes::write };
    CHECK(st && st->save(s.p, &os), "session saves");
    CHECK(saved.data.find("\"keep\":true") != std::string::npos && saved.data.find("\"chords\":\"C\"") != std::string::npos,
          "the saved session holds the clip and the page's state");

    CHECK(s.p->activate(s.p, s.sr, 1, 4096), "activate");
    CHECK(s.p->start_processing(s.p), "start processing");

    // 1. Host plays 4/4 at 120 from 0: arp on quarters 0..7, chord on channel 16 at 0 and 4.
    std::puts("host plays 4/4 at 120");
    double pos = 0.0;
    s.run((long) (8 * 24000) - 8, 512, true, 120.0, 4, 4, &pos);
    auto q = arpOnsQuarters(s.out, 0, 120.0, s.sr);
    CHECK(q.size() == 8, "8 arp ons, got %zu", q.size());
    for (size_t i = 0; i < q.size(); ++i) CHECK(std::fabs(q[i] - (double) i) < 0.001, "arp on %zu at quarter %.4f", i, q[i]);
    int chordOns = 0; for (auto& e : s.out) if (isOn(e) && (e.s & 15) == 15) ++chordOns;
    CHECK(chordOns == 6, "3-note chord twice on channel 16 (status 0x9F), got %d ons", chordOns);

    // 2. Host stops: everything closes, then silence.
    std::puts("host stops");
    s.run(4096, 512, false, 120.0, 4, 4, &pos);
    CHECK(openNotes(s.out, "stop") == 0, "notes left sounding after stop");
    size_t n = s.out.size();
    s.run(48000, 512, false, 120.0, 4, 4, &pos);
    CHECK(s.out.size() == n, "silent while stopped");

    // 3. 6/8 at quarter = 90: positions are quarter notes, whatever the meter.
    std::puts("host plays 6/8 at 90 from 0 (the CLAP beat-convention check)");
    long start = s.frame; pos = 0.0;
    s.run((long) (4 * 60.0 / 90.0 * s.sr) - 8, 480, true, 90.0, 6, 8, &pos);
    q = arpOnsQuarters(s.out, start, 90.0, s.sr);
    CHECK(q.size() == 4, "4 arp ons in 4 quarters of 6/8, got %zu", q.size());
    for (size_t i = 0; i < q.size(); ++i) CHECK(std::fabs(q[i] - (double) i) < 0.001, "6/8: arp on %zu at quarter %.4f (expected %zu)", i, q[i], i);
    s.run(4096, 512, false, 90.0, 6, 8, &pos);

    // 4. Starting mid-bar (host at quarter 2.5): the next arp note is the one at 3.
    std::puts("host starts at quarter 2.5");
    start = s.frame; pos = 2.5;
    s.run(24000, 256, true, 120.0, 4, 4, &pos);
    q = arpOnsQuarters(s.out, start, 120.0, s.sr);
    CHECK(q.size() == 1 && std::fabs(q[0] - 0.5) < 0.001, "one arp on, half a beat in (got %zu)", q.size());
    s.run(4096, 512, false, 120.0, 4, 4, &pos);
    CHECK(openNotes(s.out, "all") == 0, "every note closed");

    // 5. No transport at all: silence (free run is the page's to start).
    std::puts("no host transport");
    n = s.out.size();
    s.run(48000, 333, false, 0.0, 4, 4, nullptr);
    CHECK(s.out.size() == n, "silent with no transport");

    // 6. Incoming MIDI passes through, in order with the clip's.
    std::puts("incoming MIDI passes through");
    clap_event_midi_t m {};
    m.header = { sizeof(m), 100, CLAP_CORE_EVENT_SPACE_ID, CLAP_EVENT_MIDI, 0 };
    m.port_index = 0; m.data[0] = 0x92; m.data[1] = 70; m.data[2] = 99;
    s.pendingMidi.push_back(m);
    start = s.frame;
    s.run(512, 512, false, 120.0, 4, 4, &pos);
    bool found = false;
    for (auto& e : s.out) if (e.frame == start + 100 && e.s == 0x92 && e.d1 == 70 && e.d2 == 99) found = true;
    CHECK(found, "note 70 on channel 3 at frame 100 came through");

    s.p->stop_processing(s.p);
    s.p->deactivate(s.p);
    s.p->destroy(s.p);
    entry->deinit();
    dlclose(lib);
    std::printf("%d checks, %d failures\n", gChecks, gFailures);
    return gFailures ? 1 : 0;
}
