// LearnerCore without a host: drive process() as DPF would, block by block,
// and check the bars the page would get, the take that loops, and the session.
// Build and run: make -C tests (plain, then with sanitizers).

#include "../core/LearnerCore.hpp"

#include <cstdio>
#include <cstdlib>
#include <thread>

using namespace learner;

static int failures = 0;
#define CHECK(c) do { if (! (c)) { std::fprintf(stderr, "FAIL %s:%d: %s\n", __FILE__, __LINE__, #c); ++failures; } } while (0)
#define NEAR(a, b) CHECK(std::fabs((a) - (b)) < 1e-3)

struct NullShell : Shell
{
    std::vector<std::pair<std::string, std::string>> sent;
    void emit(const char* id, const std::string& p) override { sent.emplace_back(id, p); }
    void saveFile(const std::string&, const std::vector<uint8_t>&) override {}
    void openFile(const std::string&) override {}
};

// A host at 120 bpm, 48 kHz, 4/4, blocks of 480 frames (0.02 quarter each... 480 / 24000 = 0.02 s = 0.04 q).
struct Host
{
    static constexpr double kRate = 48000.0, kBpm = 120.0;
    static constexpr uint32_t kBlock = 480;
    double q = 0.0;
    bool playing = true;
    int num = 4, den = 4;
    enkerli::EventBlock out;
    std::vector<enkerli::MidiEvent> heard;   // everything the core sent out

    double qPerFrame() const { return kBpm / 60.0 / kRate; }

    /** Run until quarter `untilQ`, sending each (q, status, d1, d2) at its frame. */
    void run(LearnerCore& core, double untilQ, std::vector<std::array<double, 4>> events = {})
    {
        std::sort(events.begin(), events.end(), [](auto& a, auto& b) { return a[0] < b[0]; });
        size_t next = 0;
        while (q < untilQ - 1e-9)
        {
            const double end = q + kBlock * qPerFrame();
            InEvent in[64];
            uint32_t n = 0;
            while (next < events.size() && events[next][0] < end - 1e-9 && n < 64)
            {
                const auto& e = events[next++];
                InEvent& m = in[n++];
                m.frame = (uint32_t) std::max(0.0, std::round((e[0] - q) / qPerFrame()));
                m.data[0] = (uint8_t) e[1]; m.data[1] = (uint8_t) e[2]; m.data[2] = (uint8_t) e[3];
                m.size = 3;
            }
            enkerli::Transport t;
            t.valid = true; t.playing = playing; t.bpm = kBpm; t.ppq = q;
            const double barLen = num * 4.0 / den;
            HostBar hb;
            hb.valid = true;
            hb.index = (int) std::floor(q / barLen + 1e-9);
            hb.startQ = hb.index * barLen;
            hb.lengthQ = barLen;
            hb.num = num; hb.den = den;
            out.clear();
            core.process(t, hb, kRate, kBlock, in, n, out);
            for (uint32_t i = 0; i < out.size(); ++i)
                heard.push_back(out[i]);
            q = end;
            core.service();
        }
    }
};

static std::array<double, 4> on(double q, int ch, int p, int v = 100) { return { q, (double) (0x90 | (ch - 1)), (double) p, (double) v }; }
static std::array<double, 4> off(double q, int ch, int p) { return { q, (double) (0x80 | (ch - 1)), (double) p, 0 }; }

int main()
{
    // 1. Two bars of a pattern on channel 1, E♭7 held on channel 16 across both; the third bar is cut short by Stop.
    {
        LearnerCore core;
        Host host;
        std::vector<std::array<double, 4>> ev;
        for (int b = 0; b < 3; ++b)
            for (int k = 0; k < 4; ++k)
            {
                const double s = b * 4.0 + k;
                ev.push_back(on(s, 1, 51 + k));
                ev.push_back(off(s + 0.25, 1, 51 + k));
            }
        for (int p : { 51, 55, 58, 61 })
        {
            ev.push_back(on(0.0, 16, p, 70));
            ev.push_back(off(8.0, 16, p));       // released on the downbeat of bar 3
        }
        host.run(core, 10.5, ev);
        host.playing = false;
        host.run(core, 11.0);

        const auto bars = core.pendingBars();
        CHECK(bars.size() == 2);                 // bar 3 was cut short: not learned
        if (bars.size() == 2)
        {
            CHECK(bars[0].index == 0 && bars[1].index == 1);
            CHECK(bars[0].notes.size() == 4 && bars[1].notes.size() == 4);
            NEAR(bars[0].notes[1].start, 1.0);
            NEAR(bars[0].notes[1].len, 0.25);
            CHECK(bars[0].notes[0].pitch == 51 && bars[0].notes[0].ch == 1);
            // The held chord: in bar 0 from its start, and again in bar 1 (carried over the bar line).
            CHECK(bars[0].chordNotes.size() == 4 && bars[1].chordNotes.size() == 4);
            if (bars[1].chordNotes.size() == 4)
            {
                NEAR(bars[1].chordNotes[0].start, 0.0);
                NEAR(bars[1].chordNotes[0].len, 4.0);
            }
            CHECK(bars[1].serial == bars[0].serial + 1);
        }

        // The page gets them once, then acknowledges: they're gone.
        NullShell shell;
        core.handle("uiReady", Json(), shell);
        CHECK(shell.sent.size() == 1 && shell.sent[0].first == "learnerSession");
        CHECK(shell.sent[0].second.find("\"pending\":[{") != std::string::npos);
        core.idle(shell);
        bool resent = false;
        for (auto& s : shell.sent) resent |= s.first == "learnerBars";
        CHECK(! resent);
        Json ack = Json::object(); ack.set("upTo", Json::number((double) bars.back().serial));
        core.handle("learnerLearned", ack, shell);
        CHECK(core.pendingCount() == 0);
    }

    // 2. Not listening, or the host stopped: nothing captured. A pattern channel filters the rest.
    {
        LearnerCore core;
        core.setListening(false);
        Host host;
        host.run(core, 8.5, { on(0.0, 1, 60), off(1.0, 1, 60), on(4.0, 1, 62), off(5.0, 1, 62) });
        CHECK(core.pendingCount() == 0);

        LearnerCore filtered;
        filtered.setPatternChannel(2);
        Host h2;
        h2.run(filtered, 8.5, { on(0.0, 1, 60), off(1.0, 1, 60), on(4.0, 2, 62), off(5.0, 2, 62) });
        const auto bars = filtered.pendingBars();
        CHECK(bars.size() == 1 && bars[0].index == 1 && bars[0].notes.size() == 1 && bars[0].notes[0].pitch == 62);
    }

    // 3. A jump (the host loops back to bar 0): the unfinished bar is dropped, not glued to bar 0.
    {
        LearnerCore core;
        Host host;
        host.run(core, 6.0, { on(0.5, 1, 60), off(1.0, 1, 60), on(4.5, 1, 62), off(5.0, 1, 62) });
        host.q = 0.0;
        host.run(core, 4.5, { on(0.5, 1, 64), off(1.0, 1, 64) });
        const auto bars = core.pendingBars();
        CHECK(bars.size() == 2);   // the first bar 0, then the second bar 0; never the half bar 1
        if (bars.size() == 2)
        {
            CHECK(bars[0].notes[0].pitch == 60);
            CHECK(bars[1].notes.size() == 1 && bars[1].notes[0].pitch == 64);
        }
    }

    // 4. Play: the page's take loops with the host on its channel; Play off ends its notes.
    {
        LearnerCore core;
        NullShell shell;
        bool ok = false;
        const Json clip = Json::parse(R"({"lengthQ":4,"notes":[{"start":0,"len":0.5,"pitch":60,"vel":90,"ch":3},{"start":2,"len":0.5,"pitch":67,"vel":80,"ch":3}]})", &ok);
        CHECK(ok);
        core.handle("learnerSetClip", clip, shell);
        Host host;
        host.run(core, 4.0);
        CHECK(host.heard.empty());             // Play is off by default

        Json s = Json::object(); s.set("playing", Json::boolean(true));
        core.handle("learnerSettings", s, shell);
        host.q = 4.0;                          // exactly (the blocks' sum drifts by an ulp)
        host.run(core, 12.0);
        int ons = 0;
        for (auto& e : host.heard)
            if ((e.data[0] & 0xF0) == 0x90 && e.data[2] > 0) { ++ons; CHECK((e.data[0] & 0x0F) == 2); }
        CHECK(ons == 4);                       // two loops of two notes (quarters 4..12)

        // The session keeps it: a new instance plays it at once.
        const std::string state = core.sessionState();
        LearnerCore again;
        again.restoreSession(state);
        CHECK(again.playing());
        Host h2;
        h2.run(again, 1.0);
        bool heard60 = false;
        for (auto& e : h2.heard) heard60 |= (e.data[0] & 0xF0) == 0x90 && e.data[1] == 60;
        CHECK(heard60);

        s.set("playing", Json::boolean(false));
        core.handle("learnerSettings", s, shell);
        host.heard.clear();
        host.run(core, 16.0);
        for (auto& e : host.heard) CHECK((e.data[0] & 0xF0) != 0x90 || e.data[2] == 0);
    }

    // 5. The chord channel never passes through; the rest does unless thru is off.
    {
        LearnerCore core;
        const uint8_t chord[3] = { 0x9F, 60, 90 }, pattern[3] = { 0x90, 60, 90 };
        CHECK(! core.passes(chord, 3));
        CHECK(core.passes(pattern, 3));
        core.setThru(false);
        CHECK(! core.passes(pattern, 3));
    }

    // 6. Bars survive a save while still pending (heard with the window closed).
    {
        LearnerCore core;
        Host host;
        host.run(core, 4.5, { on(0.0, 1, 60), off(1.0, 1, 60) });
        CHECK(core.pendingCount() == 1);
        LearnerCore again;
        again.restoreSession(core.sessionState());
        CHECK(again.pendingCount() == 1);
        // New bars continue the count, so an old acknowledgement can't drop them.
        Host h2;
        h2.run(again, 4.5, { on(0.0, 1, 62), off(1.0, 1, 62) });
        const auto bars = again.pendingBars();
        CHECK(bars.size() == 2 && bars[1].serial > bars[0].serial);
    }

    if (failures == 0)
        std::printf("learner core: all checks passed\n");
    return failures == 0 ? 0 : 1;
}
