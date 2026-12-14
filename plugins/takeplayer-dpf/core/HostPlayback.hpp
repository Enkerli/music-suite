/*
 * The Take Player playing a take into the host: its sound on the plugin's
 * output, its notes on the plugin's MIDI out, on the host's clock.
 *
 * The page still decides everything about the take (which sound is heard,
 * where it begins, how the MIDI is lined up with it, which parts are hidden).
 * It hands the result over whole, off the audio thread:
 *
 *   takePlayerHostLoad   { wav: b64, soundStart, length, events: [[t, b0, b1, b2?]…] }
 *                        → takePlayerHostLoaded { ok, seconds?, error? }
 *   takePlayerHostPlay   { from }      play on the plugin's own clock, from there
 *   takePlayerHostStop   {}
 *   takePlayerHostSeek   { to }
 *   takePlayerHostLoop   { on }
 *   takePlayerHostFollow { on }        follow the host's transport (on unless the page says otherwise)
 *
 * and the shell tells the page where the sound is, so its cursor follows:
 *
 *   takePlayerHostState  { playing, at, following }   (stateJson(), sent from the page's idle)
 *
 * Which clock: while the host's transport runs (and following is on), the
 * take's time is the host's song position in seconds, so the take starts at
 * the start of the host's timeline and a host loop loops it. When the host is
 * stopped, Play on the page runs the plugin's own clock. No time stretch: a
 * take at 120 BPM in a 90 BPM project plays at 120.
 *
 * The audio thread never waits: render() takes the take with a try_lock and
 * plays silence for a block in the rare case a new take is being swapped in.
 * A take is freed on the page's thread. Every note this starts, it ends: a stop,
 * a jump, a loop and a new take all send note-offs for whatever is sounding.
 *
 * Free of DPF, so tests/core_test.cpp runs it on its own.
 */
#ifndef TAKEPLAYER_HOST_PLAYBACK_HPP_INCLUDED
#define TAKEPLAYER_HOST_PLAYBACK_HPP_INCLUDED

#include "../../consort-dpf/core/Json.hpp"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

namespace takeplayer {

/** A sound, as floats at its own rate, two channels (mono is copied to both). */
struct Pcm
{
    std::vector<float> left, right;
    double rate = 0.0;
    size_t frames() const { return left.size(); }
};

/**
 * Reads a WAV file: PCM at 8, 16, 24 or 32 bits, or float at 32 or 64 bits,
 * any number of channels (the first two are kept). The page turns any other
 * sound into a WAV before sending it (it can decode what the browser can).
 */
inline bool readWav(const uint8_t* d, size_t n, Pcm& out, std::string& error)
{
    auto u16 = [&](size_t i) { return (uint32_t) d[i] | ((uint32_t) d[i + 1] << 8); };
    auto u32 = [&](size_t i) { return u16(i) | (u16(i + 2) << 16); };
    if (n < 12 || std::memcmp(d, "RIFF", 4) != 0 || std::memcmp(d + 8, "WAVE", 4) != 0) { error = "not a WAV file"; return false; }
    uint32_t format = 0, channels = 0, rate = 0, bits = 0;
    const uint8_t* data = nullptr;
    size_t dataSize = 0;
    for (size_t i = 12; i + 8 <= n;)
    {
        const uint32_t size = u32(i + 4);
        const size_t body = i + 8, room = std::min<size_t>(size, n - body);
        if (std::memcmp(d + i, "fmt ", 4) == 0 && room >= 16)
        {
            format = u16(body); channels = u16(body + 2); rate = u32(body + 4); bits = u16(body + 14);
            if (format == 0xFFFE && room >= 26) format = u16(body + 24);   // WAVE_FORMAT_EXTENSIBLE: the sub-format's first two bytes
        }
        else if (std::memcmp(d + i, "data", 4) == 0) { data = d + body; dataSize = room; }
        i = body + size + (size & 1);
    }
    if (data == nullptr || channels == 0 || rate == 0) { error = "a WAV file with no sound in it"; return false; }
    const bool isFloat = format == 3, isInt = format == 1;
    if (! ((isInt && (bits == 8 || bits == 16 || bits == 24 || bits == 32)) || (isFloat && (bits == 32 || bits == 64))))
    { error = "a kind of WAV this can't read (" + std::to_string(bits) + "-bit, format " + std::to_string(format) + ")"; return false; }
    const size_t bytes = bits / 8, frame = bytes * channels, frames = dataSize / frame;
    out.rate = rate;
    out.left.resize(frames);
    out.right.resize(frames);
    auto sample = [&](const uint8_t* p) -> float {
        if (isFloat && bits == 32) { float f; std::memcpy(&f, p, 4); return f; }
        if (isFloat) { double f; std::memcpy(&f, p, 8); return (float) f; }
        switch (bits)
        {
            case 8:  return ((int) p[0] - 128) / 128.0f;
            case 16: return (int16_t) (p[0] | (p[1] << 8)) / 32768.0f;
            case 24: { int32_t v = (int32_t) ((uint32_t) p[0] << 8 | (uint32_t) p[1] << 16 | (uint32_t) p[2] << 24); return (v >> 8) / 8388608.0f; }
            default: { int32_t v; std::memcpy(&v, p, 4); return v / 2147483648.0f; }
        }
    };
    for (size_t f = 0; f < frames; ++f)
    {
        const uint8_t* p = data + f * frame;
        out.left[f] = sample(p);
        out.right[f] = channels > 1 ? sample(p + bytes) : out.left[f];
    }
    return true;
}

/** One MIDI message at a time in the take, in seconds. */
struct TakeEvent
{
    double t = 0.0;
    uint8_t bytes[3] = { 0, 0, 0 };
    uint8_t size = 0;
};

/** What the page hands over: the sound heard, where it begins in the take, the MIDI, and how long the take is. */
struct HostTake
{
    Pcm sound;
    double soundStart = 0.0;
    double length = 0.0;
    std::vector<TakeEvent> events;   // sorted by time
};

/** Where the host is, for one block: valid only if the host said. */
struct HostClock
{
    bool valid = false;
    bool playing = false;
    double seconds = 0.0;
};

class HostPlayback
{
public:
    // ── The page's side (its thread) ──

    /** Swaps a take in. The old one is freed here, never on the audio thread. */
    void load(std::unique_ptr<HostTake> take)
    {
        if (take) std::stable_sort(take->events.begin(), take->events.end(), [](const TakeEvent& a, const TakeEvent& b) { return a.t < b.t; });
        {
            const std::lock_guard<std::mutex> lock(fTakeMutex);
            std::swap(fTake, take);
            fFresh = true;
        }
        fLength.store(fTake ? fTake->length : 0.0);
    }

    void play(double from) { fOwnAt.store(std::max(0.0, from)); fJumped.store(true); fOwnPlaying.store(true); }
    void stop() { fOwnPlaying.store(false); }
    void seek(double to) { fOwnAt.store(std::max(0.0, to)); fJumped.store(true); }
    void setLoop(bool on) { fLoop.store(on); }
    void setFollow(bool on) { fFollow.store(on); }

    bool playing() const { return fPlaying.load(); }
    double at() const { return fAt.load(); }
    bool following() const { return fFollowing.load(); }

    /** { playing, at, following }, for the page's cursor. */
    std::string stateJson() const
    {
        enkerli::Json o = enkerli::Json::object();
        o.set("playing", enkerli::Json::boolean(playing()));
        o.set("at", enkerli::Json::number(std::round(at() * 1000.0) / 1000.0));
        o.set("following", enkerli::Json::boolean(following()));
        return o.dump();
    }

    /** The messages above; false when the id isn't one of them. `reply` is (id, payload json). */
    template <class Reply>
    bool handle(const std::string& id, const enkerli::Json& p, Reply&& reply)
    {
        if (id == "takePlayerHostPlay") { play(p.number("from", fOwnAt.load())); return true; }
        if (id == "takePlayerHostStop") { stop(); return true; }
        if (id == "takePlayerHostSeek") { seek(p.number("to", 0.0)); return true; }
        if (id == "takePlayerHostLoop") { setLoop(p.get("on").isBool() && p.get("on").asBool()); return true; }
        if (id == "takePlayerHostFollow") { setFollow(! p.get("on").isBool() || p.get("on").asBool()); return true; }
        if (id != "takePlayerHostLoad") return false;
        enkerli::Json o = enkerli::Json::object();
        std::string error;
        std::unique_ptr<HostTake> take = takeFrom(p, error);
        if (take)
        {
            o.set("ok", enkerli::Json::boolean(true));
            o.set("seconds", enkerli::Json::number(take->length));
            load(std::move(take));
        }
        else
        {
            o.set("ok", enkerli::Json::boolean(false));
            o.set("error", enkerli::Json::string(error));
        }
        reply("takePlayerHostLoaded", o.dump());
        return true;
    }

    /** A take from takePlayerHostLoad's payload. A take may have no sound (only MIDI) or no MIDI. */
    static std::unique_ptr<HostTake> takeFrom(const enkerli::Json& p, std::string& error)
    {
        std::unique_ptr<HostTake> take(new HostTake());
        const std::string b64 = p.text("wav");
        if (! b64.empty())
        {
            std::vector<uint8_t> bytes;
            if (! enkerli::base64Decode(b64, bytes)) { error = "the sound didn't arrive whole"; return nullptr; }
            if (! readWav(bytes.data(), bytes.size(), take->sound, error)) return nullptr;
        }
        take->soundStart = std::max(0.0, p.number("soundStart", 0.0));
        for (const enkerli::Json& e : p.get("events").items())
        {
            const auto& v = e.items();
            if (v.size() < 3 || v.size() > 4) continue;
            TakeEvent ev;
            ev.t = v[0].asNumber(-1.0);
            const int status = (int) v[1].asNumber(0);
            if (ev.t < 0.0 || status < 0x80 || status > 0xEF) continue;   // channel messages only
            ev.size = (uint8_t) (v.size() - 1);
            for (size_t k = 1; k < v.size(); ++k) ev.bytes[k - 1] = (uint8_t) std::max(0, std::min(255, (int) v[k].asNumber(0)));
            for (size_t k = 2; k < v.size(); ++k) ev.bytes[k - 1] &= 0x7F;
            take->events.push_back(ev);
        }
        const double soundEnd = take->sound.rate > 0.0 ? take->soundStart + take->sound.frames() / take->sound.rate : 0.0;
        const double lastEvent = take->events.empty() ? 0.0 : std::max_element(take->events.begin(), take->events.end(), [](const TakeEvent& a, const TakeEvent& b) { return a.t < b.t; })->t;
        take->length = std::max({ p.number("length", 0.0), soundEnd, lastEvent });
        if (take->length <= 0.0) { error = "an empty take"; return nullptr; }
        return take;
    }

    // ── The audio thread ──

    /**
     * Fills `frames` of left and right (it writes every sample) and sends the
     * take's MIDI through `midi(frameOffset, bytes, size)`, in time order.
     */
    template <class Midi>
    void render(float* left, float* right, uint32_t frames, double sampleRate, const HostClock& host, Midi&& midi)
    {
        std::fill(left, left + frames, 0.0f);
        std::fill(right, right + frames, 0.0f);
        std::unique_lock<std::mutex> lock(fTakeMutex, std::try_to_lock);
        if (! lock.owns_lock() || sampleRate <= 0.0)
            return;   // a take is being swapped in: one quiet block
        const HostTake* const take = fTake.get();
        if (fFresh) { fFresh = false; notesOff(0, midi); fExpect = -1.0; }
        const double step = frames / sampleRate, length = take ? take->length : 0.0;
        const bool loop = fLoop.load();

        // Which clock, and where it is.
        const bool follow = fFollow.load() && host.valid && host.playing;
        double pos;
        bool on;
        if (follow)
        {
            if (fOwnPlaying.load()) fOwnPlaying.store(false);   // the host took over
            pos = host.seconds;
            on = true;
        }
        else
        {
            on = fOwnPlaying.load();
            pos = fOwnAt.load();
        }
        fFollowing.store(follow);
        if (fJumped.exchange(false) && ! follow) fExpect = -1.0;
        if (loop && length > 0.0) pos = std::fmod(std::max(0.0, pos), length);
        if (! on || take == nullptr || (! loop && pos >= length))
        {
            notesOff(0, midi);
            if (! follow && on && take != nullptr && pos >= length) { fOwnPlaying.store(false); }
            fPlaying.store(false);
            fAt.store(std::min(pos, length));
            fExpect = -1.0;
            return;
        }
        // Not where the last block ended (a seek, a host jump, a loop): end what sounds.
        if (fExpect < 0.0 || std::fabs(pos - fExpect) > 0.5 / sampleRate + 1e-9)
            notesOff(0, midi);

        // The block, in at most two pieces when a loop wraps inside it.
        uint32_t done = 0;
        double t = pos;
        while (done < frames)
        {
            uint32_t n = frames - done;
            const double left_ = length - t;
            if (loop && left_ < n / sampleRate) n = std::max<uint32_t>(1, (uint32_t) std::ceil(left_ * sampleRate - 1e-6));
            n = std::min(n, frames - done);
            playSound(*take, t, sampleRate, left + done, right + done, n);
            sendEvents(*take, t, t + n / sampleRate, done, sampleRate, midi);
            done += n;
            t += n / sampleRate;
            if (t >= length - 1e-12)
            {
                if (! loop) { notesOff(done < frames ? done : frames - 1, midi); if (! follow) fOwnPlaying.store(false); break; }
                notesOff(done < frames ? done : frames - 1, midi);
                t = 0.0;
            }
        }
        const double end = loop ? t : std::min(pos + step, length);
        if (! follow) fOwnAt.store(end);
        fExpect = end;
        fPlaying.store(fOwnPlaying.load() || follow);
        fAt.store(end);
    }

private:
    std::mutex fTakeMutex;
    std::unique_ptr<HostTake> fTake;
    bool fFresh = false;                 // under fTakeMutex
    std::atomic<double> fLength { 0.0 };
    std::atomic<double> fOwnAt { 0.0 };
    std::atomic<bool> fOwnPlaying { false }, fLoop { false }, fFollow { true }, fJumped { false };
    std::atomic<bool> fPlaying { false }, fFollowing { false };
    std::atomic<double> fAt { 0.0 };
    double fExpect = -1.0;               // audio thread only: where the next block should start
    uint16_t fSounding[16][8] = {};      // audio thread only: a bit per channel and note

    static void playSound(const HostTake& take, double t, double sampleRate, float* l, float* r, uint32_t n)
    {
        const Pcm& s = take.sound;
        if (s.rate <= 0.0 || s.frames() == 0) return;
        const double ratio = s.rate / sampleRate;
        double x = (t - take.soundStart) * s.rate;
        const double last = (double) s.frames() - 1.0;
        for (uint32_t i = 0; i < n; ++i, x += ratio)
        {
            if (x < 0.0 || x > last) continue;
            const size_t k = (size_t) x;
            const float f = (float) (x - k);
            const size_t k1 = std::min(k + 1, s.frames() - 1);
            l[i] = s.left[k] + (s.left[k1] - s.left[k]) * f;
            r[i] = s.right[k] + (s.right[k1] - s.right[k]) * f;
        }
    }

    template <class Midi>
    void sendEvents(const HostTake& take, double from, double to, uint32_t base, double sampleRate, Midi& midi)
    {
        auto it = std::lower_bound(take.events.begin(), take.events.end(), from, [](const TakeEvent& e, double v) { return e.t < v; });
        for (; it != take.events.end() && it->t < to; ++it)
        {
            const uint32_t at = base + (uint32_t) std::max(0.0, std::floor((it->t - from) * sampleRate));
            const uint8_t type = it->bytes[0] & 0xF0, ch = it->bytes[0] & 0x0F;
            if (type == 0x90 && it->size == 3 && it->bytes[2] > 0) fSounding[ch][it->bytes[1] >> 4] |= (uint16_t) (1u << (it->bytes[1] & 15));
            else if ((type == 0x80 || type == 0x90) && it->size == 3) fSounding[ch][it->bytes[1] >> 4] &= (uint16_t) ~(1u << (it->bytes[1] & 15));
            midi(at, it->bytes, it->size);
        }
    }

    template <class Midi>
    void notesOff(uint32_t at, Midi& midi)
    {
        for (uint8_t ch = 0; ch < 16; ++ch)
            for (uint8_t g = 0; g < 8; ++g)
            {
                if (fSounding[ch][g] == 0) continue;
                for (uint8_t k = 0; k < 16; ++k)
                    if (fSounding[ch][g] & (1u << k))
                    {
                        const uint8_t off[3] = { (uint8_t) (0x80 | ch), (uint8_t) (g * 16 + k), 0 };
                        midi(at, off, 3);
                    }
                fSounding[ch][g] = 0;
            }
    }
};

} // namespace takeplayer

#endif
