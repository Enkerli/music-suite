/*
 * The Take Player on DPF (DistrhoPluginInfo.h says what it is).
 *
 * A thin shell around core/TakePlayerCore.hpp: this file connects it to DPF
 * (MIDI through, the state) and to the page (Consort's ConsortPage class:
 * DPF's web view on Linux, WKWebView on the Mac and the iPad through
 * TakePlayerPageApple.mm; the suite's "enkerli {id, payload}" wire).
 * GloriArp's GloriArpPlugin.cpp is the model, with the learning taken out.
 */

#include "DistrhoPlugin.hpp"
#include "DistrhoPluginUtils.hpp"

#include "../../../consort-dpf/plugins/Consort/ConsortPage.hpp"
#include "TakePlayerShared.hpp"

#include "../../core/TakePlayerCore.hpp"

#include <atomic>
#include <cstring>
#include <memory>
#include <mutex>
#include <string>

START_NAMESPACE_DISTRHO

class TakePlayerPlugin : public Plugin,
                         public ConsortPage::Listener,
                         public TakePlayerPageAccess,
                         public takeplayer::Shell
{
public:
    TakePlayerPlugin()
        : Plugin(0, 0, 1), // no parameters, no programs, one state: the session
          fAlive(std::make_shared<TakePlayerPlugin*>(this))
    {
#ifdef TAKEPLAYER_APPLE
        takeplayerLastCreated() = this;
#endif
    }

    ~TakePlayerPlugin() override
    {
        *fAlive = nullptr;
        closePage();
    }

protected:
    const char* getLabel() const override { return "TakePlayer"; }
    const char* getDescription() const override
    {
        return "Finds the takes kept by the suite's pieces, plays them with their lanes (their sound and "
               "notes into the host, on its clock), rates and tags them, and shares them as a .zip or one HTML file.";
    }
    const char* getMaker() const override { return "Enkerli"; }
    const char* getHomePage() const override { return "https://github.com/Enkerli/mtilt-suite"; }
    // As GloriArp and Consort declare it: a string DPF knows.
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

    // The take into the host (core/HostPlayback.hpp): its sound on the stereo output, its MIDI merged in
    // time order with what comes in, which passes through untouched.
    void run(const float**, float** outputs, const uint32_t frames, const MidiEvent* const in, const uint32_t inCount) override
    {
        const TimePosition& tp = getTimePosition();
        takeplayer::HostClock clock;
        clock.valid = true;   // DPF always fills playing and frame; a host with no transport reports stopped
        clock.playing = tp.playing;
        clock.seconds = (double) tp.frame / getSampleRate();

        uint32_t n = 0;
        fCore.host().render(outputs[0], outputs[1], frames, getSampleRate(), clock,
            [this, &n](const uint32_t at, const uint8_t* const bytes, const uint8_t size) {
                if (n >= kMaxOut) return;
                MidiEvent& e = fOut[n++];
                e.frame = at;
                e.size = size;
                std::memcpy(e.data, bytes, size);
                e.dataExt = nullptr;
            });
        // Hosts want MIDI out in time order: the two lists, merged (each is in order already).
        uint32_t i = 0, k = 0;
        while (i < inCount || k < n)
        {
            const bool takeFirst = k < n && (i >= inCount || fOut[k].frame < in[i].frame);
            if (! writeMidiEvent(takeFirst ? fOut[k++] : in[i++]))
                break;
        }
    }

    // Where the sound is, for the page's cursor, when it changes (the page's thread, a few times a second).
    void sendHostState()
    {
        std::string state = fCore.host().stateJson();
        if (state == fLastState) return;
        fLastState = state;
        emit("takePlayerHostState", state);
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

    void pageIdle() override { sendHostState(); }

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
        const std::shared_ptr<TakePlayerPlugin*> alive = fAlive;
        page->openFile(patterns, [alive](const std::string& name, const std::vector<uint8_t>& bytes) {
            if (TakePlayerPlugin* const self = *alive)
                self->emit("fileOpened", takeplayer::TakePlayerCore::fileOpenedPayload(name, bytes));
        });
    }

private:
    takeplayer::TakePlayerCore fCore;
    static constexpr uint32_t kMaxOut = 1024;   // the take's MIDI in one block (more than that in one block is dropped)
    MidiEvent fOut[kMaxOut];
    std::string fLastState;   // the page's thread

    std::mutex fPageMutex;
    std::unique_ptr<ConsortPage> fPage;
    std::atomic<ConsortPage*> fLive { nullptr };
    const std::shared_ptr<TakePlayerPlugin*> fAlive;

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
    }

    String pageUrl() const
    {
#ifdef TAKEPLAYER_APPLE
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

    DISTRHO_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(TakePlayerPlugin)
};

Plugin* createPlugin()
{
    return new TakePlayerPlugin();
}

END_NAMESPACE_DISTRHO
