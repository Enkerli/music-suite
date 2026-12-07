/*
 * Consort Next: Consort on DPF (DistrhoPluginInfo.h says what it is).
 *
 * A thin shell around core/ConsortCore.hpp, which does what the JUCE build's
 * processor and editor did: this file only connects it to DPF (the host's
 * time, MIDI and state) and to the page (ConsortPage: DPF's web view on
 * Linux, WKWebView on Apple platforms).
 *
 * The page speaks the suite's bridge (apps/arranger/src/bridge.js, its DPF
 * wire): it posts "enkerli {"id", "payload"}"; the shell answers by running
 * window.__ENKERLI__.receive(id, payload) in it. The messages are the JUCE
 * build's, listed in apps/arranger/src/bridge-contract.js.
 *
 * Incoming MIDI passes through, merged in frame order with Consort's own
 * (DPF's writeMidiEvent doesn't sort, as JUCE's MidiBuffer did).
 */

#include "DistrhoPlugin.hpp"
#include "DistrhoPluginUtils.hpp"

#include "ConsortPage.hpp"
#include "ConsortShared.hpp"

#include "../../core/ConsortCore.hpp"
#include "../../core/HostTime.hpp"

#include <atomic>
#include <cmath>
#include <cstring>
#include <memory>
#include <mutex>
#include <string>

START_NAMESPACE_DISTRHO

class ConsortNextPlugin : public Plugin,
                          public ConsortPage::Listener,
                          public ConsortPageAccess,
                          public consort::Shell
{
public:
    ConsortNextPlugin()
        : Plugin(0, 0, 1), // no parameters, no programs, one state: the session
          fAlive(std::make_shared<ConsortNextPlugin*>(this))
    {
#ifdef CONSORT_APPLE
        consortLastCreated() = this;
#endif
    }

    ~ConsortNextPlugin() override
    {
        *fAlive = nullptr; // a file picker still open must not call back into a plugin that's gone
        closePage();
    }

protected:
   /* --------------------------------------------------------------------------------------------------------
    * Information */

    const char* getLabel() const override { return "ConsortNext"; }
    const char* getDescription() const override
    {
        return "Chords, a melody, then a sax soli, a barbershop quartet, a choir or counterlines: "
               "host-synced MIDI, a channel per part, learns your taste.";
    }
    const char* getMaker() const override { return "Enkerli"; }
    const char* getHomePage() const override { return "https://github.com/Enkerli/music-suite"; }
    const char* getLicense() const override { return "MIT"; }
    uint32_t getVersion() const override { return d_version(0, 3, 0); }

   /* --------------------------------------------------------------------------------------------------------
    * State: the session ({ "v": 1, "ui": …, "clip": … }, as the JUCE build's) */

    void initState(const uint32_t index, State& state) override
    {
        if (index != 0)
            return;
        state.key = "session";
        state.defaultValue = "";
        state.hints = kStateIsHostReadable | kStateIsOnlyForDSP;
    }

    String getState(const char* const key) const override
    {
        if (std::strcmp(key, "session") != 0)
            return String();
        return String(fCore.sessionState().c_str());
    }

    // From the host: a session loading. The kept clip plays at once, window open or not;
    // an open page gets the state the next time it says it's ready (as with the JUCE build).
    void setState(const char* const key, const char* const value) override
    {
        if (std::strcmp(key, "session") != 0 || value == nullptr)
            return;
        fCore.restoreSession(value);
    }

   /* --------------------------------------------------------------------------------------------------------
    * Audio/MIDI */

    void deactivate() override
    {
        fNeedsPanic = true;
    }

    void run(const float**, float** outputs, const uint32_t frames,
             const MidiEvent* const in, const uint32_t inCount) override
    {
       #if DISTRHO_PLUGIN_NUM_OUTPUTS > 0
        for (uint32_t c = 0; c < DISTRHO_PLUGIN_NUM_OUTPUTS; ++c)   // the iPad's silent output (DistrhoPluginInfo.h)
            std::memset(outputs[c], 0, sizeof(float) * frames);
       #else
        (void)outputs;
       #endif
        const TimePosition& tp = getTimePosition();
        enkerli::Transport t;
        t.valid = tp.bbt.valid;
        t.playing = tp.playing;
        t.bpm = tp.bbt.beatsPerMinute;
        t.ppq = tp.bbt.valid ? enkerli::quartersFromBbt(tp.bbt.bar, tp.bbt.beat, tp.bbt.tick, tp.bbt.ticksPerBeat,
                                                        tp.bbt.beatsPerBar, tp.bbt.beatType, fConvention)
                             : 0.0;
        fHadHostTransport.store(tp.bbt.valid, std::memory_order_relaxed);

        // What came in, for capture (copied: fixed capacity, no allocation).
        uint32_t n = 0;
        for (uint32_t i = 0; i < inCount && n < kMaxIn; ++i)
        {
            if (in[i].size > 3 || in[i].size == 0)
                continue;
            consort::InEvent& e = fInBuf[n++];
            e.frame = in[i].frame;
            e.size = (uint8_t) in[i].size;
            std::memcpy(e.data, in[i].data, 3);
        }

        fBlock.clear();
        if (fNeedsPanic)
        {
            fCore.panic(fBlock);
            fNeedsPanic = false;
        }
        fCore.process(t, getSampleRate(), frames, fInBuf, n, fBlock);

        // Merge the host's MIDI (already in frame order) with Consort's.
        uint32_t i = 0, j = 0;
        while (i < inCount || j < fBlock.size())
        {
            const bool takeIn = j == fBlock.size() || (i < inCount && in[i].frame <= fBlock[j].frame);
            if (takeIn)
            {
                if (! writeMidiEvent(in[i++]))
                    break;
            }
            else
            {
                const enkerli::MidiEvent& e = fBlock[j++];
                MidiEvent m;
                m.frame = e.frame;
                m.size = e.size;
                m.data[0] = e.data[0]; m.data[1] = e.data[1]; m.data[2] = e.data[2]; m.data[3] = 0;
                m.dataExt = nullptr;
                if (! writeMidiEvent(m))
                    break; // the host's buffer is full: nothing more fits this block
            }
        }
    }

   /* --------------------------------------------------------------------------------------------------------
    * The window (ConsortPageAccess): a page while it's open */

    void uiAttach(const uintptr_t window, const unsigned width, const unsigned height) override
    {
        {
            const std::lock_guard<std::mutex> lock(fPageMutex);
            if (fPage == nullptr)
            {
                fPage.reset(new ConsortPage(*this));
                fPage->start(pageUrl().buffer());
                fLive.store(fPage.get());
            }
        }
        if (ConsortPage* const page = fLive.load())
            page->attach(window, width, height);
    }

    void uiDetach() override
    {
        closePage();
    }

    void uiResize(const unsigned width, const unsigned height) override
    {
        if (ConsortPage* const page = fLive.load())
            page->resize(width, height);
    }

   /* --------------------------------------------------------------------------------------------------------
    * The page (ConsortPage::Listener), on the page's thread (the main thread on Apple) */

    void pageMessage(char* const msg) override
    {
        if (std::strcmp(msg, "__dpf_focus") == 0)
            return; // DPF's own (patch 0003), not the page's
        fCore.handleWire(msg, std::strlen(msg), *this);
    }

    void pageIdle() override
    {
        if (++fIdleCount % 10 == 0) // 10 Hz, as the JUCE build's timer
            fCore.idle(*this);
    }

   /* --------------------------------------------------------------------------------------------------------
    * What the core asks of the shell (consort::Shell) */

    void emit(const char* const id, const std::string& payloadJson) override
    {
        std::string js = "window.__ENKERLI__ && window.__ENKERLI__.receive && window.__ENKERLI__.receive(";
        enkerli::Json::writeString(js, id);
        js += ",";
        js += payloadJson.empty() ? "null" : payloadJson;
        js += ")";
        if (ConsortPage* const page = fLive.load())
            page->evaluate(js);
    }

    void saveFile(const std::string& name, const std::vector<uint8_t>& bytes) override
    {
        if (ConsortPage* const page = fLive.load())
            page->saveFile(name, bytes);
    }

    void openFile(const std::string& patterns) override
    {
        ConsortPage* const page = fLive.load();
        if (page == nullptr)
            return;
        const std::shared_ptr<ConsortNextPlugin*> alive = fAlive;
        page->openFile(patterns, [alive](const std::string& name, const std::vector<uint8_t>& bytes) {
            if (ConsortNextPlugin* const self = *alive)
                self->emit("fileOpened", consort::ConsortCore::fileOpenedPayload(name, bytes));
        });
    }

    enkerli::Json runtime() override
    {
        using enkerli::Json;
        Json o = Json::object();
        const double mb = consortMemoryMB();
        o.set("memMB", Json::number(mb >= 0.0 ? std::round(mb * 10.0) / 10.0 : -1.0));
#ifdef CONSORT_APPLE
        // clap-wrapper turns DPF's CLAP into the AU, VST3 and AUv3: the host sees those, DPF sees CLAP.
        o.set("wrapper", Json::string("CLAP (clap-wrapper)"));
#else
        o.set("wrapper", Json::string(getPluginFormatName()));
#endif
        o.set("host", Json::string(""));
        o.set("sampleRate", Json::number(getSampleRate()));
        o.set("framework", Json::string("dpf"));
        o.set("hasHostTransport", Json::boolean(fHadHostTransport.load(std::memory_order_relaxed)));
        o.set("canGenerateHeadless", Json::boolean(false));
        o.set("standalone", Json::boolean(consortIsStandaloneApp()));
        return o;
    }

private:
    static constexpr uint32_t kMaxIn = 1024;

    // The plugin's source is compiled once for every format, so the format is
    // asked at run time (core/HostTime.hpp says why it matters). On Apple,
    // clap-wrapper's AU and VST3 go through DPF's CLAP too: "CLAP" there.
    const enkerli::BeatConvention fConvention =
        std::strcmp(getPluginFormatName(), "CLAP") == 0 ? enkerli::BeatConvention::QuarterNotes
                                                        : enkerli::BeatConvention::BeatUnit;

    consort::ConsortCore fCore;
    enkerli::EventBlock fBlock;
    consort::InEvent fInBuf[kMaxIn];
    bool fNeedsPanic = false;
    std::atomic<bool> fHadHostTransport { false };

    std::mutex fPageMutex;
    std::unique_ptr<ConsortPage> fPage;          // the window's thread (open, close)
    std::atomic<ConsortPage*> fLive { nullptr }; // the same, for the page's own thread
    const std::shared_ptr<ConsortNextPlugin*> fAlive;
    uint32_t fIdleCount = 0;

    void closePage()
    {
        std::unique_ptr<ConsortPage> page;
        {
            const std::lock_guard<std::mutex> lock(fPageMutex);
            fLive.store(nullptr);
            page = std::move(fPage);
        }
        if (page == nullptr)
            return;
        page->detach();
        page.reset(); // the page's thread stops here (Linux), its view goes (Apple)
        fCore.pageClosed();
    }

    String pageUrl() const
    {
#ifdef CONSORT_APPLE
        return String(); // built in
#else
        String path;
        if (const char* const bundle = getBundlePath())
        {
            path = getResourcePath(bundle);
        }
        else
        {
            path = getBinaryFilename();
            path.truncate(path.rfind(DISTRHO_OS_SEP));
            path += "/resources";
        }
        path.urlEncode();
        return "file://" + path + "/index.html";
#endif
    }

    DISTRHO_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(ConsortNextPlugin)
};

Plugin* createPlugin()
{
    return new ConsortNextPlugin();
}

END_NAMESPACE_DISTRHO
