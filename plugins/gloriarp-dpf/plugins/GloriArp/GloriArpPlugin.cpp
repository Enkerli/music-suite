/*
 * GloriArp on DPF (DistrhoPluginInfo.h says what it is).
 *
 * A thin shell around core/GloriArpCore.hpp: this file connects it to DPF
 * (the host's time, MIDI and state), to a worker thread that turns captured
 * notes into bars while the window is closed, and to the page (Consort's
 * ConsortPage class: DPF's web view on Linux, WKWebView on the Mac through
 * GloriArpPageApple.mm; the suite's "enkerli {id, payload}" wire).
 *
 * Incoming MIDI passes through (the chord channel never does; Thru off stops
 * the rest), merged in frame order with the take.
 */

#include "DistrhoPlugin.hpp"
#include "DistrhoPluginUtils.hpp"

#include "../../../consort-dpf/plugins/Consort/ConsortPage.hpp"
#include "GloriArpShared.hpp"

#include "../../core/GloriArpCore.hpp"
#include "../../../consort-dpf/core/HostTime.hpp"

#include <atomic>
#include <chrono>
#include <cstring>
#include <memory>
#include <mutex>
#include <string>
#include <thread>

START_NAMESPACE_DISTRHO

class GloriArpPlugin : public Plugin,
                      public ConsortPage::Listener,
                      public GloriArpPageAccess,
                      public gloriarp::Shell
{
public:
    GloriArpPlugin()
        : Plugin(0, 0, 1), // no parameters, no programs, one state: the session
          fAlive(std::make_shared<GloriArpPlugin*>(this))
    {
#ifdef GLORIARP_APPLE
        gloriarpLastCreated() = this;
#endif
        fService = std::thread([this] {
            while (! fQuit.load(std::memory_order_relaxed))
            {
                fCore.service();
                std::this_thread::sleep_for(std::chrono::milliseconds(20));
            }
        });
    }

    ~GloriArpPlugin() override
    {
        *fAlive = nullptr;
        closePage();
        fQuit.store(true);
        if (fService.joinable())
            fService.join();
    }

protected:
    const char* getLabel() const override { return "GloriArp"; }
    const char* getDescription() const override
    {
        return "Learns comping, basslines, melodies or drum beats from the MIDI it is fed, "
               "and plays takes of them over any chords, with the host.";
    }
    const char* getMaker() const override { return "Enkerli"; }
    const char* getHomePage() const override { return "https://github.com/Enkerli/music-suite"; }
    const char* getLicense() const override { return "MIT"; }
    uint32_t getVersion() const override { return d_version(0, 1, 0); }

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

    void setState(const char* const key, const char* const value) override
    {
        if (std::strcmp(key, "session") != 0 || value == nullptr)
            return;
        fCore.restoreSession(value);
    }

    void deactivate() override { fNeedsPanic = true; }

    void run(const float**, float** outputs, const uint32_t frames, const MidiEvent* const in, const uint32_t inCount) override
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
        gloriarp::HostBar hb;
        if (tp.bbt.valid && tp.bbt.ticksPerBeat > 0.0 && tp.bbt.beatType > 0.0)
        {
            // Beats are the time signature's unit in LV2, VST3 and JACK, quarter notes in CLAP (core/HostTime.hpp).
            const double qPerBeat = fConvention == enkerli::BeatConvention::QuarterNotes ? 1.0 : 4.0 / tp.bbt.beatType;
            t.ppq = enkerli::quartersFromBbt(tp.bbt.bar, tp.bbt.beat, tp.bbt.tick, tp.bbt.ticksPerBeat,
                                             tp.bbt.beatsPerBar, tp.bbt.beatType, fConvention);
            hb.valid = true;
            hb.index = tp.bbt.bar - 1;
            hb.num = (int) tp.bbt.beatsPerBar;
            hb.den = (int) tp.bbt.beatType;
            hb.lengthQ = tp.bbt.beatsPerBar * qPerBeat;
            hb.startQ = t.ppq - ((tp.bbt.beat - 1) + tp.bbt.tick / tp.bbt.ticksPerBeat) * qPerBeat;
        }

        uint32_t n = 0;
        for (uint32_t i = 0; i < inCount && n < kMaxIn; ++i)
        {
            if (in[i].size > 3 || in[i].size == 0)
                continue;
            gloriarp::InEvent& e = fInBuf[n++];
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
        fCore.process(t, hb, getSampleRate(), frames, fInBuf, n, fBlock);

        uint32_t i = 0, j = 0;
        while (i < inCount || j < fBlock.size())
        {
            const bool takeIn = j == fBlock.size() || (i < inCount && in[i].frame <= fBlock[j].frame);
            if (takeIn)
            {
                const MidiEvent& m = in[i++];
                const uint8_t* const data = m.size > MidiEvent::kDataSize ? m.dataExt : m.data;
                if (fCore.passes(data, m.size) && ! writeMidiEvent(m))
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
                    break;
            }
        }
    }

    // The window: a page while it's open.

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

    void uiDetach() override { closePage(); }

    void uiResize(const unsigned width, const unsigned height) override
    {
        if (ConsortPage* const page = fLive.load())
            page->resize(width, height);
    }

    // The page (ConsortPage::Listener), on the page's thread.

    void pageMessage(char* const msg) override
    {
        if (std::strcmp(msg, "__dpf_focus") == 0)
            return;
        fCore.handleWire(msg, std::strlen(msg), *this);
    }

    void pageIdle() override
    {
        if (++fIdleCount % 10 == 0)
            fCore.idle(*this);
    }

    // What the core asks of the shell.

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
        const std::shared_ptr<GloriArpPlugin*> alive = fAlive;
        page->openFile(patterns, [alive](const std::string& name, const std::vector<uint8_t>& bytes) {
            if (GloriArpPlugin* const self = *alive)
                self->emit("fileOpened", gloriarp::GloriArpCore::fileOpenedPayload(name, bytes));
        });
    }

private:
    static constexpr uint32_t kMaxIn = 1024;

    const enkerli::BeatConvention fConvention =
        std::strcmp(getPluginFormatName(), "CLAP") == 0 ? enkerli::BeatConvention::QuarterNotes
                                                        : enkerli::BeatConvention::BeatUnit;

    gloriarp::GloriArpCore fCore;
    enkerli::EventBlock fBlock;
    gloriarp::InEvent fInBuf[kMaxIn];
    bool fNeedsPanic = false;

    std::atomic<bool> fQuit { false };
    std::thread fService;

    std::mutex fPageMutex;
    std::unique_ptr<ConsortPage> fPage;
    std::atomic<ConsortPage*> fLive { nullptr };
    const std::shared_ptr<GloriArpPlugin*> fAlive;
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
        page.reset();
        fCore.pageClosed();
    }

    String pageUrl() const
    {
#ifdef GLORIARP_APPLE
        return String(); // built in (apple/CMakeLists.txt)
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

    DISTRHO_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(GloriArpPlugin)
};

Plugin* createPlugin()
{
    return new GloriArpPlugin();
}

END_NAMESPACE_DISTRHO
