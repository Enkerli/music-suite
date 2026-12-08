/*
 * Consort as a plugin, the UI side (Linux; on Apple the window is
 * apple/ConsortGlue.cpp's): a window for Consort's page, which the plugin
 * runs (ConsortPage.hpp). Opening starts a page in this window; closing ends
 * it, and the clip plays on. From Twirl's TwirlUI.cpp.
 */

#include "DistrhoUI.hpp"
#include "Window.hpp"
#include "DistrhoPlugin.hpp"
#include "ConsortShared.hpp"

START_NAMESPACE_DISTRHO

class ConsortUI : public UI
{
public:
    ConsortUI()
        : UI(DISTRHO_UI_DEFAULT_WIDTH, DISTRHO_UI_DEFAULT_HEIGHT),
          fPlugin(dynamic_cast<ConsortPageAccess*>(static_cast<Plugin*>(getPluginInstancePointer())))
    {
        if (fPlugin != nullptr)
            fPlugin->uiAttach(getWindow().getNativeWindowHandle(), getWidth(), getHeight());
    }

    ~ConsortUI() override
    {
        if (fPlugin != nullptr)
            fPlugin->uiDetach();
    }

protected:
    void onDisplay() override {}
    void parameterChanged(uint32_t, float) override {}
    void stateChanged(const char*, const char*) override {}

    void onResize(const ResizeEvent& ev) override
    {
        UI::onResize(ev);
        if (fPlugin != nullptr)
            fPlugin->uiResize(ev.size.getWidth(), ev.size.getHeight());
    }

private:
    ConsortPageAccess* const fPlugin;

    DISTRHO_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(ConsortUI)
};

UI* createUI()
{
    return new ConsortUI();
}

END_NAMESPACE_DISTRHO
