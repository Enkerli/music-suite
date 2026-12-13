/*
 * enkerli-dpf: a DPF plugin on Apple platforms, through clap-wrapper.
 * DPF's CLAP, with a window.
 *
 * ── What this is for ──────────────────────────────────────────────────────
 *
 * DPF makes a CLAP (the sound or MIDI, the parameters, the state). On Apple
 * platforms we build it WITHOUT DPF's own UI, because the page has to live in
 * a WKWebView that the host's view owns, and DPF's UI cannot do that on the
 * iPad. DPF's entry is renamed at compile time (`clap_entry=<prefix>_dpf_clap_entry`,
 * see EnkerliDpf.cmake) so it isn't exported; this file wraps it:
 *
 *   - the same factory and the same plugins,
 *   - with the CLAP GUI extension added, which shows the plugin's page in the
 *     host's view: an NSView on macOS ("cocoa"), a UIView on the iPad
 *     ("uikit", which clap-wrapper's AUv3 asks for).
 *
 * clap-wrapper then makes the CLAP, VST3, AUv2 and AUv3 out of this one CLAP.
 *
 * Each CLAP plugin is DPF's own struct with two functions swapped in place
 * (get_extension, to add the GUI; destroy, to forget it), so DPF sees its own
 * pointers throughout. The plugin behind each one is the one DPF made inside
 * create_plugin, which the plugin's constructor records in a thread-local
 * "last created" slot (see `<Name>Shared.hpp` in each plugin).
 *
 * ── How a plugin uses it ──────────────────────────────────────────────────
 *
 * One small file per plugin, apple/<Name>Glue.cpp:
 *
 *     #define TWIRL_APPLE 1
 *     #include "TwirlShared.hpp"            // TwirlPageAccess, twirlLastCreated()
 *     #include "ClapGlue.hpp"
 *
 *     struct TwirlGlue : enkerli::dpf::GlueDefaults {
 *         using Page = TwirlPageAccess;      // has uiAttach, uiDetach, uiResize
 *         static constexpr unsigned width = 1100, height = 720;   // first size
 *         static Page*& lastCreated() { return twirlLastCreated(); }
 *     };
 *
 *     ENKERLI_DPF_GLUE(TwirlGlue, twirl)
 *
 * ENKERLI_DPF_GLUE declares DPF's renamed entry (twirl_dpf_clap_entry) and
 * defines twirl_entry_init, twirl_entry_deinit and twirl_entry_get_factory,
 * which ClapEntry.cpp exports as `clap_entry`. The names keep each plugin's
 * prefix on purpose: two of our plugins can sit in one host process (an AUv2
 * and a CLAP of different plugins, say), and nothing of one should ever be
 * taken for the other's.
 *
 * Two optional hooks, both with do-nothing defaults in GlueDefaults:
 *
 *   static void beforeCreate();
 *       Called just before DPF makes each plugin. Consort uses it to teach the
 *       iPad's AUv3 to read sessions the JUCE build saved.
 *
 *   static const void* extension(const clap_plugin_t*, const char* id,
 *                                const void* (*dpf)(const clap_plugin_t*, const char*));
 *       Asked for every extension except the GUI, before DPF is. Return
 *       non-null to answer in DPF's place (Consort wraps the state extension
 *       this way); return nullptr to let DPF answer as usual.
 */

#pragma once

#include <clap/clap.h>

#include <TargetConditionals.h>

#include <cstring>
#include <map>
#include <mutex>
#include <string>

namespace enkerli {
namespace dpf {

/** DPF's own get_extension, as each hook receives it. */
using DpfGetExtension = const void* (CLAP_ABI*)(const clap_plugin_t*, const char*);

/** What a plugin's glue traits inherit, so the hooks are optional. */
struct GlueDefaults {
    static void beforeCreate() {}
    static const void* extension(const clap_plugin_t*, const char*, DpfGetExtension) { return nullptr; }
};

/**
 * The glue for one plugin. `P` is the plugin's traits (see the top of this
 * file); `Dpf` is DPF's renamed CLAP entry. Every member is static: there is
 * one factory per binary, and one Glue<P, Dpf> per plugin.
 */
template <class P, const clap_plugin_entry_t& Dpf>
struct Glue {
#if TARGET_OS_IPHONE
    static constexpr const char* kApi = CLAP_WINDOW_API_UIKIT;
#else
    static constexpr const char* kApi = CLAP_WINDOW_API_COCOA;
#endif

    /** What we keep about each CLAP instance, beside DPF's own. */
    struct Instance {
        typename P::Page* page = nullptr;
        unsigned width = P::width, height = P::height;
        bool shown = false;
    };

    // Keyed by DPF's plugin_data, which is unique per instance and is what
    // every CLAP call hands back to us.
    static inline std::mutex mutex;
    static inline std::map<const void*, Instance> instances;
    static inline const clap_plugin_factory_t* dpfFactory = nullptr;
    static inline DpfGetExtension dpfGetExtension = nullptr;
    static inline void (CLAP_ABI* dpfDestroy)(const clap_plugin_t*) = nullptr;

    static Instance* instanceOf(const clap_plugin_t* const plugin)
    {
        const std::lock_guard<std::mutex> lock(mutex);
        const auto it = instances.find(plugin->plugin_data);
        return it == instances.end() ? nullptr : &it->second;
    }

    // ── The GUI ────────────────────────────────────────────────────────────
    // Embedded only (never floating), in the one window API this platform
    // has. The page itself is the plugin's (P::Page); we only tell it where
    // and how big.

    static bool CLAP_ABI guiIsApiSupported(const clap_plugin_t*, const char* const api, const bool floating)
    {
        return ! floating && api != nullptr && std::strcmp(api, kApi) == 0;
    }

    static bool CLAP_ABI guiGetPreferredApi(const clap_plugin_t*, const char** const api, bool* const floating)
    {
        *api = kApi;
        *floating = false;
        return true;
    }

    static bool CLAP_ABI guiCreate(const clap_plugin_t* const plugin, const char* const api, const bool floating)
    {
        return guiIsApiSupported(plugin, api, floating) && instanceOf(plugin) != nullptr;
    }

    static void CLAP_ABI guiDestroy(const clap_plugin_t* const plugin)
    {
        if (Instance* const in = instanceOf(plugin))
            if (in->page != nullptr && in->shown)
            {
                in->page->uiDetach();
                in->shown = false;
            }
    }

    static bool CLAP_ABI guiSetScale(const clap_plugin_t*, double) { return false; } // points, on Apple platforms

    static bool CLAP_ABI guiGetSize(const clap_plugin_t* const plugin, uint32_t* const width, uint32_t* const height)
    {
        Instance* const in = instanceOf(plugin);
        if (in == nullptr)
            return false;
        *width = in->width;
        *height = in->height;
        return true;
    }

    static bool CLAP_ABI guiCanResize(const clap_plugin_t*) { return true; }

    static bool CLAP_ABI guiGetResizeHints(const clap_plugin_t*, clap_gui_resize_hints_t* const hints)
    {
        hints->can_resize_horizontally = true;
        hints->can_resize_vertically = true;
        hints->preserve_aspect_ratio = false;
        hints->aspect_ratio_width = 0;
        hints->aspect_ratio_height = 0;
        return true;
    }

    // The smallest a page is ever asked to be: 320 × 240 points.
    static bool CLAP_ABI guiAdjustSize(const clap_plugin_t*, uint32_t* const width, uint32_t* const height)
    {
        if (*width < 320) *width = 320;
        if (*height < 240) *height = 240;
        return true;
    }

    static bool CLAP_ABI guiSetSize(const clap_plugin_t* const plugin, const uint32_t width, const uint32_t height)
    {
        Instance* const in = instanceOf(plugin);
        if (in == nullptr)
            return false;
        in->width = width;
        in->height = height;
        if (in->page != nullptr)
            in->page->uiResize(width, height);
        return true;
    }

    static bool CLAP_ABI guiSetParent(const clap_plugin_t* const plugin, const clap_window_t* const window)
    {
        Instance* const in = instanceOf(plugin);
        if (in == nullptr || in->page == nullptr || window == nullptr || window->ptr == nullptr)
            return false;
        in->page->uiAttach(reinterpret_cast<uintptr_t>(window->ptr), in->width, in->height);
        in->shown = true;
        return true;
    }

    static bool CLAP_ABI guiSetTransient(const clap_plugin_t*, const clap_window_t*) { return false; }
    static void CLAP_ABI guiSuggestTitle(const clap_plugin_t*, const char*) {}
    static bool CLAP_ABI guiShow(const clap_plugin_t*) { return true; }
    static bool CLAP_ABI guiHide(const clap_plugin_t*) { return true; }

    static inline const clap_plugin_gui_t kGui = {
        guiIsApiSupported, guiGetPreferredApi, guiCreate, guiDestroy, guiSetScale, guiGetSize,
        guiCanResize, guiGetResizeHints, guiAdjustSize, guiSetSize, guiSetParent, guiSetTransient,
        guiSuggestTitle, guiShow, guiHide,
    };

    // ── DPF's plugins, wrapped ─────────────────────────────────────────────

    static const void* CLAP_ABI pluginGetExtension(const clap_plugin_t* const plugin, const char* const id)
    {
        if (id != nullptr && std::strcmp(id, CLAP_EXT_GUI) == 0)
            return &kGui;
        if (const void* const mine = P::extension(plugin, id, dpfGetExtension))
            return mine;
        return dpfGetExtension(plugin, id);
    }

    static void CLAP_ABI pluginDestroy(const clap_plugin_t* const plugin)
    {
        {
            const std::lock_guard<std::mutex> lock(mutex);
            instances.erase(plugin->plugin_data);
        }
        dpfDestroy(plugin);
    }

    // ── The load-order fix ─────────────────────────────────────────────────
    // DPF's entry is initialised on every use of the factory, not once in
    // init(): clap-wrapper calls init() (and may look through the factory)
    // from a static constructor as the binary loads, before DPF's own statics
    // in another file are constructed, which then reset what its init() made
    // (the dummy plugin its descriptor reads) to null. DPF's init() makes that
    // plugin only when it is missing, so calling it each time is cheap and
    // puts it back if it was lost. Found on Twirl, the first DPF plugin here.
    static inline std::mutex initMutex;
    static inline std::string path;
    static inline bool dpfInited = false;

    static bool dpfReady()
    {
        const std::lock_guard<std::mutex> lock(initMutex);
        if (! Dpf.init(path.c_str()))
            return false;
        dpfInited = true;
        dpfFactory = static_cast<const clap_plugin_factory_t*>(Dpf.get_factory(CLAP_PLUGIN_FACTORY_ID));
        return dpfFactory != nullptr;
    }

    static uint32_t CLAP_ABI factoryCount(const clap_plugin_factory_t*)
    {
        return dpfReady() ? dpfFactory->get_plugin_count(dpfFactory) : 0;
    }

    static const clap_plugin_descriptor_t* CLAP_ABI factoryDescriptor(const clap_plugin_factory_t*, const uint32_t index)
    {
        return dpfReady() ? dpfFactory->get_plugin_descriptor(dpfFactory, index) : nullptr;
    }

    static const clap_plugin_t* CLAP_ABI factoryCreate(const clap_plugin_factory_t*, const clap_host_t* const host, const char* const id)
    {
        if (! dpfReady())
            return nullptr;
        P::beforeCreate();
        P::lastCreated() = nullptr;
        const clap_plugin_t* const plugin = dpfFactory->create_plugin(dpfFactory, host, id);
        if (plugin == nullptr)
            return nullptr;
        {
            const std::lock_guard<std::mutex> lock(mutex);
            Instance in;
            in.page = P::lastCreated();   // set by the plugin's constructor, on this thread
            instances[plugin->plugin_data] = in;
        }
        dpfGetExtension = plugin->get_extension;
        dpfDestroy = plugin->destroy;
        clap_plugin_t* const mine = const_cast<clap_plugin_t*>(plugin); // DPF's own, malloc'd
        mine->get_extension = pluginGetExtension;
        mine->destroy = pluginDestroy;
        return plugin;
    }

    static inline const clap_plugin_factory_t kFactory = { factoryCount, factoryDescriptor, factoryCreate };

    // ── The entry's three functions ────────────────────────────────────────

    static bool entryInit(const char* const p)
    {
        const std::lock_guard<std::mutex> lock(initMutex);
        path = p != nullptr ? p : "";
        return true;
    }

    static void entryDeinit()
    {
        const std::lock_guard<std::mutex> lock(initMutex);
        if (dpfInited)
            Dpf.deinit();
        dpfInited = false;
        dpfFactory = nullptr;
    }

    static const void* entryGetFactory(const char* const id)
    {
        // DPF's CLAP has only the plugin factory.
        if (id != nullptr && std::strcmp(id, CLAP_PLUGIN_FACTORY_ID) == 0)
            return &kFactory;
        return nullptr;
    }
};

} // namespace dpf
} // namespace enkerli

/**
 * Declares DPF's renamed entry (<prefix>_dpf_clap_entry) and defines the three
 * functions ClapEntry.cpp exports: <prefix>_entry_init, _deinit, _get_factory.
 */
#define ENKERLI_DPF_GLUE(Traits, prefix)                                                        \
    extern "C" const clap_plugin_entry_t prefix##_dpf_clap_entry;                               \
    bool prefix##_entry_init(const char* const path)                                            \
    { return enkerli::dpf::Glue<Traits, prefix##_dpf_clap_entry>::entryInit(path); }           \
    void prefix##_entry_deinit()                                                                \
    { enkerli::dpf::Glue<Traits, prefix##_dpf_clap_entry>::entryDeinit(); }                    \
    const void* prefix##_entry_get_factory(const char* const id)                                \
    { return enkerli::dpf::Glue<Traits, prefix##_dpf_clap_entry>::entryGetFactory(id); }
