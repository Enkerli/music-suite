// core/HostPlayback.hpp on its own: a take played into a pretend host, block by
// block. What is checked is what a musicker would notice in a DAW: the sound
// starts where the take says, the notes land on the right frame, the host's
// transport wins over the plugin's own clock, and no note is left hanging
// after a stop, a jump, a loop or a new take.
#include "../core/HostPlayback.hpp"

#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

using enkerli::Json;
using takeplayer::HostClock;
using takeplayer::HostPlayback;

static int gChecks = 0, gFailures = 0;
#define CHECK(cond, ...) do { ++gChecks; if (! (cond)) { ++gFailures; std::printf("FAIL %s:%d: ", __FILE__, __LINE__); std::printf(__VA_ARGS__); std::printf("\n"); } } while (0)

struct Sent { uint32_t frame; uint8_t b0, b1, b2; uint32_t block; };

// A WAV of 16-bit mono, at `rate`: a ramp, so a sample's value says where it came from.
static std::vector<uint8_t> wav16(uint32_t rate, uint32_t frames, uint16_t channels = 1)
{
    std::vector<uint8_t> w;
    auto u32 = [&](uint32_t v) { for (int i = 0; i < 4; ++i) w.push_back((uint8_t) (v >> (8 * i))); };
    auto u16 = [&](uint16_t v) { w.push_back((uint8_t) v); w.push_back((uint8_t) (v >> 8)); };
    const uint32_t data = frames * 2 * channels;
    w.insert(w.end(), { 'R', 'I', 'F', 'F' }); u32(36 + data); w.insert(w.end(), { 'W', 'A', 'V', 'E' });
    w.insert(w.end(), { 'L', 'I', 'S', 'T' }); u32(3); w.insert(w.end(), { 'x', 'y', 'z' }); w.push_back(0);   // an odd chunk first, padded
    w.insert(w.end(), { 'f', 'm', 't', ' ' }); u32(16); u16(1); u16(channels); u32(rate); u32(rate * 2 * channels); u16(2 * channels); u16(16);
    w.insert(w.end(), { 'd', 'a', 't', 'a' }); u32(data);
    for (uint32_t f = 0; f < frames; ++f)
        for (uint16_t c = 0; c < channels; ++c)
            u16((uint16_t) (int16_t) (c ? -1000 : (int) (f % 30000)));
    return w;
}

struct Rig
{
    HostPlayback p;
    std::vector<Sent> midi;
    std::vector<float> l, r;
    uint32_t blocks = 0;
    void block(uint32_t frames, double sr, HostClock h = {})
    {
        l.assign(frames, 9.0f); r.assign(frames, 9.0f);
        p.render(l.data(), r.data(), frames, sr, h, [&](uint32_t at, const uint8_t* b, uint8_t n) {
            midi.push_back({ at, b[0], (uint8_t) (n > 1 ? b[1] : 0), (uint8_t) (n > 2 ? b[2] : 0), blocks });
        });
        ++blocks;
    }
    // Notes on minus notes off, per note: what would be left sounding in a synth.
    int hanging() const
    {
        int on[16][128] = {};
        for (const Sent& s : midi)
        {
            const int type = s.b0 & 0xF0, ch = s.b0 & 15;
            if (type == 0x90 && s.b2 > 0) on[ch][s.b1]++;
            else if (type == 0x80 || type == 0x90) on[ch][s.b1] = 0;
        }
        int n = 0;
        for (auto& c : on) for (int v : c) n += v > 0;
        return n;
    }
};

static std::string loadJson(const std::vector<uint8_t>& wav, double soundStart, const std::string& events, double length = 0)
{
    return "{\"wav\":\"" + (wav.empty() ? std::string() : enkerli::base64Encode(wav.data(), wav.size())) + "\",\"soundStart\":" + std::to_string(soundStart)
        + ",\"length\":" + std::to_string(length) + ",\"events\":" + events + "}";
}

static Json load(HostPlayback& p, const std::string& json)
{
    Json reply;
    p.handle("takePlayerHostLoad", Json::parse(json), [&](const char*, const std::string& j) { reply = Json::parse(j); });
    return reply;
}

int main()
{
    const double SR = 48000.0;

    // 1. Reading WAVs.
    {
        takeplayer::Pcm pcm; std::string err;
        const auto w = wav16(24000, 100);
        CHECK(takeplayer::readWav(w.data(), w.size(), pcm, err) && pcm.frames() == 100 && pcm.rate == 24000, "a mono 16-bit WAV read (%s)", err.c_str());
        CHECK(std::fabs(pcm.left[5] - 5 / 32768.0f) < 1e-7 && pcm.right[5] == pcm.left[5], "mono copied to both sides");
        const auto s = wav16(48000, 10, 2);
        CHECK(takeplayer::readWav(s.data(), s.size(), pcm, err) && std::fabs(pcm.right[3] + 1000 / 32768.0f) < 1e-7, "stereo keeps its right side");
        const uint8_t junk[] = "RIFF\0\0\0\0WAVEjunk";
        CHECK(! takeplayer::readWav(junk, sizeof junk, pcm, err), "a WAV with no sound refused");
        CHECK(! takeplayer::readWav((const uint8_t*) "OggS", 4, pcm, err) && err == "not a WAV file", "not a WAV: said so");
    }

    // 2. Loading a take: what comes back, and what's refused.
    {
        HostPlayback p;
        Json r = load(p, loadJson(wav16(48000, 48000), 0.5, "[[0.25,144,60,100],[1.0,128,60,0],[0.5,176,2,64],[0.1,240,1,2],[\"x\"]]"));
        CHECK(r.get("ok").asBool() && std::fabs(r.number("seconds", 0) - 1.5) < 1e-9, "a second of sound from 0.5 s: the take is 1.5 s (%s)", r.dump().c_str());
        r = load(p, "{\"wav\":\"\",\"events\":[]}");
        CHECK(! r.get("ok").asBool() && r.text("error") == "an empty take", "an empty take refused");
        r = load(p, "{\"wav\":\"T2dnUw==\",\"events\":[[0,144,60,1]]}");
        CHECK(! r.get("ok").asBool() && r.text("error") == "not a WAV file", "a sound it can't read: said so");
        r = load(p, loadJson({}, 0, "[[0,144,60,100],[2,128,60,0]]"));
        CHECK(r.get("ok").asBool() && r.number("seconds", 0) == 2.0, "MIDI alone is a take");
    }

    // 3. Its own clock: Play, the sound where the take says, the notes on their frames.
    {
        Rig g;
        load(g.p, loadJson(wav16(48000, 48000), 0.5, "[[0.25,144,60,100],[0.75,128,60,0],[0.75,145,64,90]]", 0));
        g.block(512, SR);
        CHECK(g.midi.empty() && g.l[0] == 0.0f && ! g.p.playing(), "stopped: silence, nothing sent, and every sample written");
        g.p.play(0.0);
        for (int i = 0; i < 30; ++i) g.block(1000, SR);   // 0 .. 0.625 s
        CHECK(g.midi.size() == 1 && g.midi[0].b0 == 0x90 && g.midi[0].block == 13 && g.midi[0].frame == 0,
              "the note at 0.25 s: the 13th block played, frame 0 (got block %u frame %u)", g.midi.empty() ? 0 : g.midi[0].block, g.midi.empty() ? 0 : g.midi[0].frame);
        // Block 24 covers 0.5 .. 0.5208 s: the sound begins at its first frame.
        g.p.seek(0.5); g.block(1000, SR);
        CHECK(g.l[0] == 0.0f && std::fabs(g.l[7] - 7 / 32768.0f) < 1e-6, "the sound begins at 0.5 s (l[7] = %g)", g.l[7]);
        CHECK(g.hanging() == 0, "a seek ended the note that was sounding");
        CHECK(std::fabs(g.p.at() - (0.5 + 1000 / SR)) < 1e-9, "where it is, for the page");
        g.p.stop(); g.block(256, SR);
        CHECK(! g.p.playing() && g.hanging() == 0 && g.l[0] == 0.0f, "Stop: silent, nothing hanging");
    }

    // 4. A sound at another rate is played at the host's.
    {
        Rig g;
        load(g.p, loadJson(wav16(24000, 24000), 0.0, "[]"));
        g.p.play(0.0); g.block(64, SR);
        CHECK(std::fabs(g.l[10] - 5 / 32768.0f) < 1e-6 && std::fabs(g.l[11] - 5.5f / 32768.0f) < 1e-6, "24 kHz at 48: every other sample in between (%g, %g)", g.l[10] * 32768, g.l[11] * 32768);
    }

    // 5. The host's transport wins, and a host jump or stop ends what sounds.
    {
        Rig g;
        load(g.p, loadJson({}, 0, "[[0.0,144,60,100],[1.5,128,60,0],[0.01,144,62,100],[0.02,128,62,0]]"));
        g.p.play(0.9);
        HostClock h; h.valid = true; h.playing = true; h.seconds = 0.0;
        g.block(960, SR, h);
        CHECK(g.p.following() && g.midi.size() == 2 && g.midi[0].frame == 0 && g.midi[1].frame == 480,
              "following the host from its 0: notes at frames 0 and 480 (%zu sent)", g.midi.size());
        h.seconds = 960 / SR; g.block(960, SR, h);
        CHECK(g.midi.size() == 3 && g.midi[2].frame == 0 && (g.midi[2].b0 & 0xF0) == 0x80, "and the note off at 0.02 s");
        h.seconds = 1.0; g.block(960, SR, h);
        CHECK(g.hanging() == 0, "the host jumped: the long note ended");
        h.seconds = 0.0; g.block(960, SR, h); h.playing = false; h.seconds = 960 / SR; g.block(960, SR, h);
        CHECK(g.hanging() == 0 && ! g.p.playing(), "the host stopped: nothing hanging, and its own clock didn't start by itself");
        g.p.setFollow(false); h.playing = true; g.block(960, SR, h);
        CHECK(! g.p.following() && ! g.p.playing(), "not following: the host playing doesn't start it");
    }

    // 6. A loop wraps inside a block, ends its notes, and starts them again.
    {
        Rig g;
        load(g.p, loadJson({}, 0, "[[0.0,144,60,100]]", 0.01));   // a note that never ends, in a 10 ms take
        g.p.setLoop(true); g.p.play(0.0);
        g.block(1000, SR);   // 480 frames a pass: wraps twice
        int ons = 0, offs = 0;
        for (const Sent& s : g.midi) ((s.b0 & 0xF0) == 0x90 ? ons : offs)++;
        CHECK(ons == 3 && offs == 2 && g.midi[1].frame == 480 && g.midi[2].frame == 480, "three passes, a note off then on at each wrap (%d on, %d off)", ons, offs);
        g.p.setLoop(false); g.block(1000, SR);
        CHECK(g.hanging() == 0 && ! g.p.playing(), "without the loop it ends, and so does the note");
    }

    // 7. A new take while one plays ends the old one's notes.
    {
        Rig g;
        load(g.p, loadJson({}, 0, "[[0.0,144,60,100]]", 5));
        g.p.play(0.0); g.block(256, SR);
        load(g.p, loadJson({}, 0, "[[3.0,144,61,100]]", 5));
        g.block(256, SR);
        CHECK(g.hanging() == 0, "a new take: the old note ended");
    }

    // 8. The page's messages.
    {
        HostPlayback p;
        auto none = [](const char*, const std::string&) {};
        CHECK(p.handle("takePlayerHostLoop", Json::parse("{\"on\":true}"), none) && p.handle("takePlayerHostFollow", Json::parse("{\"on\":false}"), none), "loop and follow taken");
        CHECK(! p.handle("takePlayerHello", Json::parse("{}"), none), "anything else isn't playback's");
        const Json st = Json::parse(p.stateJson());
        CHECK(st.get("playing").isBool() && st.get("at").isNumber() && st.get("following").isBool(), "the state for the page: %s", p.stateJson().c_str());
    }

    std::printf("%d checks, %d failures\n", gChecks, gFailures);
    return gFailures ? 1 : 0;
}
