/*
 * Consort on Apple platforms, through clap-wrapper: DPF's CLAP, with a window.
 * Twirl's TwirlGlue.cpp (twirl-dpf), renamed.
 *
 * DPF makes the CLAP (the MIDI, the state): built here without DPF's UI
 * (CONSORT_APPLE), its entry renamed consort_dpf_clap_entry. This wraps it:
 * the same factory and plugins, with the CLAP GUI extension added, which
 * shows Consort's page (ConsortPageApple.mm) in the host's view: an NSView on
 * macOS ("cocoa"), a UIView on the iPad ("uikit", which clap-wrapper's AUv3
 * asks for). clap-wrapper then makes the CLAP, VST3, AUv2 and AUv3 out of
 * this one CLAP (apple/CMakeLists.txt).
 *
 * Each CLAP plugin is DPF's own struct with two functions swapped in place
 * (get_extension, to add the GUI; destroy, to forget it), so DPF sees its own
 * pointers throughout. The plugin behind each one is the one DPF made inside
 * create_plugin (consortLastCreated, ConsortShared.hpp).
 *
 * The state extension is wrapped too: Consort has the JUCE build's identity,
 * so hosts hand it sessions the JUCE build saved, which DPF can't read as they
 * are. Those become DPF's stream first (core/JuceSession.hpp); DPF's own
 * stream goes through untouched, and saving is DPF's alone.
 */

#include <clap/clap.h>

#include <TargetConditionals.h>

#include <algorithm>
#include <cstring>
#include <map>
#include <mutex>
#include <string>

#ifndef CONSORT_APPLE
#define CONSORT_APPLE 1
#endif
#include "ConsortShared.hpp"
#include "../core/JuceSession.hpp"

extern "C" const clap_plugin_entry_t consort_dpf_clap_entry;
void consortReadJuceAUv3State(); // ConsortJuceAUv3.mm

namespace {

#if TARGET_OS_IPHONE
const char* const kApi = CLAP_WINDOW_API_UIKIT;
#else
const char* const kApi = CLAP_WINDOW_API_COCOA;
#endif

struct Instance {
    ConsortPageAccess* consort = nullptr;
    unsigned width = 980, height = 760;
    bool shown = false;
};

std::mutex gMutex;
std::map<const void*, Instance> gInstances;   // by DPF's plugin_data
const clap_plugin_factory_t* gDpfFactory = nullptr;
const void* (CLAP_ABI* gDpfGetExtension)(const clap_plugin_t*, const char*) = nullptr;
void (CLAP_ABI* gDpfDestroy)(const clap_plugin_t*) = nullptr;
const clap_plugin_state_t* gDpfState = nullptr;

Instance* instanceOf(const clap_plugin_t* const plugin)
{
    const std::lock_guard<std::mutex> lock(gMutex);
    const auto it = gInstances.find(plugin->plugin_data);
    return it == gInstances.end() ? nullptr : &it->second;
}

// ── The GUI ────────────────────────────────────────────────────────────────

bool CLAP_ABI guiIsApiSupported(const clap_plugin_t*, const char* const api, const bool floating)
{
    return ! floating && api != nullptr && std::strcmp(api, kApi) == 0;
}

bool CLAP_ABI guiGetPreferredApi(const clap_plugin_t*, const char** const api, bool* const floating)
{
    *api = kApi;
    *floating = false;
    return true;
}

bool CLAP_ABI guiCreate(const clap_plugin_t* const plugin, const char* const api, const bool floating)
{
    return guiIsApiSupported(plugin, api, floating) && instanceOf(plugin) != nullptr;
}

void CLAP_ABI guiDestroy(const clap_plugin_t* const plugin)
{
    if (Instance* const in = instanceOf(plugin))
        if (in->consort != nullptr && in->shown)
        {
            in->consort->uiDetach();
            in->shown = false;
        }
}

bool CLAP_ABI guiSetScale(const clap_plugin_t*, double) { return false; } // points, on Apple platforms

bool CLAP_ABI guiGetSize(const clap_plugin_t* const plugin, uint32_t* const width, uint32_t* const height)
{
    Instance* const in = instanceOf(plugin);
    if (in == nullptr)
        return false;
    *width = in->width;
    *height = in->height;
    return true;
}

bool CLAP_ABI guiCanResize(const clap_plugin_t*) { return true; }

bool CLAP_ABI guiGetResizeHints(const clap_plugin_t*, clap_gui_resize_hints_t* const hints)
{
    hints->can_resize_horizontally = true;
    hints->can_resize_vertically = true;
    hints->preserve_aspect_ratio = false;
    hints->aspect_ratio_width = 0;
    hints->aspect_ratio_height = 0;
    return true;
}

bool CLAP_ABI guiAdjustSize(const clap_plugin_t*, uint32_t* const width, uint32_t* const height)
{
    if (*width < 320) *width = 320;
    if (*height < 240) *height = 240;
    return true;
}

bool CLAP_ABI guiSetSize(const clap_plugin_t* const plugin, const uint32_t width, const uint32_t height)
{
    Instance* const in = instanceOf(plugin);
    if (in == nullptr)
        return false;
    in->width = width;
    in->height = height;
    if (in->consort != nullptr)
        in->consort->uiResize(width, height);
    return true;
}

bool CLAP_ABI guiSetParent(const clap_plugin_t* const plugin, const clap_window_t* const window)
{
    Instance* const in = instanceOf(plugin);
    if (in == nullptr || in->consort == nullptr || window == nullptr || window->ptr == nullptr)
        return false;
    in->consort->uiAttach(reinterpret_cast<uintptr_t>(window->ptr), in->width, in->height);
    in->shown = true;
    return true;
}

bool CLAP_ABI guiSetTransient(const clap_plugin_t*, const clap_window_t*) { return false; }
void CLAP_ABI guiSuggestTitle(const clap_plugin_t*, const char*) {}
bool CLAP_ABI guiShow(const clap_plugin_t*) { return true; }
bool CLAP_ABI guiHide(const clap_plugin_t*) { return true; }

const clap_plugin_gui_t kGui = {
    guiIsApiSupported, guiGetPreferredApi, guiCreate, guiDestroy, guiSetScale, guiGetSize,
    guiCanResize, guiGetResizeHints, guiAdjustSize, guiSetSize, guiSetParent, guiSetTransient,
    guiSuggestTitle, guiShow, guiHide,
};

// ── The state: sessions the JUCE build saved, read too ────────────────────

struct Bytes {
    const std::string* data;
    std::size_t at;
};

int64_t CLAP_ABI bytesRead(const clap_istream_t* const stream, void* const buffer, const uint64_t size)
{
    Bytes* const b = static_cast<Bytes*>(stream->ctx);
    const std::size_t n = std::min<std::size_t>(static_cast<std::size_t>(size), b->data->size() - b->at);
    std::memcpy(buffer, b->data->data() + b->at, n);
    b->at += n;
    return static_cast<int64_t>(n);
}

bool CLAP_ABI stateSave(const clap_plugin_t* const plugin, const clap_ostream_t* const stream)
{
    return gDpfState->save(plugin, stream);
}

bool CLAP_ABI stateLoad(const clap_plugin_t* const plugin, const clap_istream_t* const stream)
{
    std::string saved;
    char block[4096];
    for (int64_t n; (n = stream->read(stream, block, sizeof(block))) != 0;)
    {
        if (n < 0)
            return false;
        saved.append(block, static_cast<std::size_t>(n));
    }
    std::string dpf;
    Bytes bytes { consort::sessionFromJuce(saved, dpf) ? &dpf : &saved, 0 };
    const clap_istream_t in { &bytes, bytesRead };
    return gDpfState->load(plugin, &in);
}

const clap_plugin_state_t kState = { stateSave, stateLoad };

// ── DPF's plugins, wrapped ─────────────────────────────────────────────────

const void* CLAP_ABI pluginGetExtension(const clap_plugin_t* const plugin, const char* const id)
{
    if (id != nullptr && std::strcmp(id, CLAP_EXT_GUI) == 0)
        return &kGui;
    if (id != nullptr && std::strcmp(id, CLAP_EXT_STATE) == 0)
    {
        gDpfState = static_cast<const clap_plugin_state_t*>(gDpfGetExtension(plugin, id));
        return gDpfState != nullptr ? &kState : nullptr;
    }
    return gDpfGetExtension(plugin, id);
}

void CLAP_ABI pluginDestroy(const clap_plugin_t* const plugin)
{
    {
        const std::lock_guard<std::mutex> lock(gMutex);
        gInstances.erase(plugin->plugin_data);
    }
    gDpfDestroy(plugin);
}

// DPF's entry is initialised on every use of the factory, not once in init():
// clap-wrapper calls init() (and may look through the factory) from a static
// constructor as the binary loads, before DPF's own statics in another file
// are constructed, which then reset what its init() made (the dummy plugin
// its descriptor reads) to null. DPF's init() makes that plugin only when it
// is missing, so calling it each time is cheap and puts it back if it was lost.
std::mutex gInitMutex;
std::string gPath;
bool gDpfInited = false;

bool dpfReady()
{
    const std::lock_guard<std::mutex> lock(gInitMutex);
    if (! consort_dpf_clap_entry.init(gPath.c_str()))
        return false;
    gDpfInited = true;
    gDpfFactory = static_cast<const clap_plugin_factory_t*>(consort_dpf_clap_entry.get_factory(CLAP_PLUGIN_FACTORY_ID));
    return gDpfFactory != nullptr;
}

uint32_t CLAP_ABI factoryCount(const clap_plugin_factory_t*)
{
    return dpfReady() ? gDpfFactory->get_plugin_count(gDpfFactory) : 0;
}

const clap_plugin_descriptor_t* CLAP_ABI factoryDescriptor(const clap_plugin_factory_t*, const uint32_t index)
{
    return dpfReady() ? gDpfFactory->get_plugin_descriptor(gDpfFactory, index) : nullptr;
}

const clap_plugin_t* CLAP_ABI factoryCreate(const clap_plugin_factory_t*, const clap_host_t* const host, const char* const id)
{
    if (! dpfReady())
        return nullptr;
    consortReadJuceAUv3State();
    consortLastCreated() = nullptr;
    const clap_plugin_t* const plugin = gDpfFactory->create_plugin(gDpfFactory, host, id);
    if (plugin == nullptr)
        return nullptr;
    {
        const std::lock_guard<std::mutex> lock(gMutex);
        Instance in;
        in.consort = consortLastCreated();
        gInstances[plugin->plugin_data] = in;
    }
    gDpfGetExtension = plugin->get_extension;
    gDpfDestroy = plugin->destroy;
    clap_plugin_t* const mine = const_cast<clap_plugin_t*>(plugin); // DPF's own, malloc'd
    mine->get_extension = pluginGetExtension;
    mine->destroy = pluginDestroy;
    return plugin;
}

const clap_plugin_factory_t kFactory = { factoryCount, factoryDescriptor, factoryCreate };

} // namespace

bool consort_entry_init(const char* const path)
{
    const std::lock_guard<std::mutex> lock(gInitMutex);
    gPath = path != nullptr ? path : "";
    return true;
}

void consort_entry_deinit()
{
    const std::lock_guard<std::mutex> lock(gInitMutex);
    if (gDpfInited)
        consort_dpf_clap_entry.deinit();
    gDpfInited = false;
    gDpfFactory = nullptr;
}

const void* consort_entry_get_factory(const char* const id)
{
    // DPF's CLAP has only the plugin factory.
    if (id != nullptr && std::strcmp(id, CLAP_PLUGIN_FACTORY_ID) == 0)
        return &kFactory;
    return nullptr;
}
