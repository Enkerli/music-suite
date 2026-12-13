/*
 * enkerli-dpf: ClapGlue.hpp, checked on any platform, without DPF.
 *
 * A stand-in for DPF's renamed CLAP entry (one plugin, a state extension, a
 * plugin_data per instance) is wrapped by the glue exactly as a real plugin's
 * is, and the glue's promises are checked through the exported entry:
 *
 *   - the factory is DPF's (same count, same descriptor, same plugin pointer);
 *   - the GUI extension is added, in the platform's API only, never floating;
 *   - the window is attached at the traits' first size, resized, and detached
 *     once, on the right page, for each of two instances;
 *   - every other extension is DPF's, unless the traits' hook answers it;
 *   - beforeCreate runs before DPF makes the plugin;
 *   - DPF's entry is re-initialised on each use of the factory (the
 *     load-order fix), and deinitialised once;
 *   - destroy forgets the instance, then hands the plugin back to DPF.
 *
 * The real plugins are checked through the real DPF elsewhere (GloriArp's
 * `make -C tests glue`, and every plugin's macOS and iPad builds in CI).
 */

#include "ClapGlue.hpp"

#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>

static int gChecks = 0, gFailures = 0;
#define CHECK(cond)                                                                 \
    do { ++gChecks; if (! (cond)) { ++gFailures;                                    \
         std::fprintf(stderr, "FAIL %s:%d: %s\n", __FILE__, __LINE__, #cond); } } while (0)

// ── A page that records what it was told ──────────────────────────────────

struct FakePage {
    std::vector<std::string> log;
    void uiAttach(uintptr_t window, unsigned w, unsigned h)
    { log.push_back("attach " + std::to_string(window) + " " + std::to_string(w) + "x" + std::to_string(h)); }
    void uiDetach() { log.push_back("detach"); }
    void uiResize(unsigned w, unsigned h) { log.push_back("resize " + std::to_string(w) + "x" + std::to_string(h)); }
};

// ── A stand-in for DPF's CLAP ─────────────────────────────────────────────

namespace fake {
int inits = 0, deinits = 0, destroyed = 0;
bool lostPlugin = true;           // DPF's statics reset after init (the load-order bug)
std::vector<std::string> order;   // beforeCreate / create
FakePage* lastCreated = nullptr;  // what DPF's plugin constructor sets

const clap_plugin_descriptor_t kDesc = { CLAP_VERSION, "test.plugin", "Test", "", "", "", "", "0", "", nullptr };
int kDpfState = 0, kDpfOther = 0;

const void* CLAP_ABI getExtension(const clap_plugin_t*, const char* id)
{
    if (std::strcmp(id, CLAP_EXT_STATE) == 0) return &kDpfState;
    if (std::strcmp(id, "other") == 0) return &kDpfOther;
    return nullptr;
}
void CLAP_ABI destroy(const clap_plugin_t* p)
{
    ++destroyed;
    delete static_cast<FakePage*>(p->plugin_data);
    delete p;
}
uint32_t CLAP_ABI count(const clap_plugin_factory_t*) { return lostPlugin ? 0 : 1; }
const clap_plugin_descriptor_t* CLAP_ABI descriptor(const clap_plugin_factory_t*, uint32_t i)
{ return (! lostPlugin && i == 0) ? &kDesc : nullptr; }
const clap_plugin_t* CLAP_ABI create(const clap_plugin_factory_t*, const clap_host_t*, const char* id)
{
    if (lostPlugin || std::strcmp(id, kDesc.id) != 0) return nullptr;
    order.push_back("create");
    FakePage* const page = new FakePage();
    lastCreated = page;
    clap_plugin_t* const p = new clap_plugin_t();
    p->desc = &kDesc;
    p->plugin_data = page;
    p->get_extension = getExtension;
    p->destroy = destroy;
    return p;
}
const clap_plugin_factory_t kFactory = { count, descriptor, create };

bool CLAP_ABI init(const char*) { ++inits; lostPlugin = false; return true; }
void CLAP_ABI deinit() { ++deinits; }
const void* CLAP_ABI getFactory(const char* id)
{ return std::strcmp(id, CLAP_PLUGIN_FACTORY_ID) == 0 ? &kFactory : nullptr; }
} // namespace fake

extern "C" const clap_plugin_entry_t test_dpf_clap_entry = { CLAP_VERSION, fake::init, fake::deinit, fake::getFactory };

// ── The plugin's traits, as a real plugin's glue file has them ────────────

int kMine = 0;
struct TestGlue : enkerli::dpf::GlueDefaults {
    using Page = FakePage;
    static constexpr unsigned width = 640, height = 480;
    static Page*& lastCreated() { return fake::lastCreated; }
    static void beforeCreate() { fake::order.push_back("before"); }
    static const void* extension(const clap_plugin_t* p, const char* id, enkerli::dpf::DpfGetExtension dpf)
    {
        // Answer "mine" ourselves, and check DPF's own is reachable from here.
        if (std::strcmp(id, "mine") == 0) return dpf(p, "other") == &fake::kDpfOther ? &kMine : nullptr;
        return nullptr;
    }
};

ENKERLI_DPF_GLUE(TestGlue, test)

#define ENKERLI_DPF_PREFIX test
#include "ClapEntry.cpp"

int main()
{
    const clap_plugin_entry_t& e = clap_entry;
    CHECK(e.init("/path/to/Test.clap"));
    CHECK(fake::inits == 0);   // DPF waits for the factory

    const auto* f = static_cast<const clap_plugin_factory_t*>(e.get_factory(CLAP_PLUGIN_FACTORY_ID));
    CHECK(f != nullptr);
    CHECK(e.get_factory("clap.something-else") == nullptr);

    // The load-order fix: DPF's plugin "lost" after init comes back on use.
    fake::lostPlugin = true;
    CHECK(f->get_plugin_count(f) == 1);
    CHECK(fake::inits == 1);
    fake::lostPlugin = true;
    CHECK(f->get_plugin_descriptor(f, 0) == &fake::kDesc);
    CHECK(fake::inits == 2);

    clap_host_t host {};
    const clap_plugin_t* a = f->create_plugin(f, &host, "test.plugin");
    const clap_plugin_t* b = f->create_plugin(f, &host, "test.plugin");
    CHECK(a != nullptr && b != nullptr && a != b);
    CHECK(fake::order.size() == 4 && fake::order[0] == "before" && fake::order[1] == "create");
    CHECK(f->create_plugin(f, &host, "no.such.plugin") == nullptr);
    FakePage* pa = static_cast<FakePage*>(a->plugin_data);
    FakePage* pb = static_cast<FakePage*>(b->plugin_data);

    // Extensions: the GUI is ours, "mine" is the hook's, the rest DPF's.
    const auto* gui = static_cast<const clap_plugin_gui_t*>(a->get_extension(a, CLAP_EXT_GUI));
    CHECK(gui != nullptr);
    CHECK(a->get_extension(a, CLAP_EXT_STATE) == &fake::kDpfState);
    CHECK(a->get_extension(a, "mine") == &kMine);
    CHECK(a->get_extension(a, "nothing") == nullptr);

    // The GUI: cocoa, embedded only.
    const char* api = nullptr; bool floating = true;
    CHECK(gui->get_preferred_api(a, &api, &floating) && std::strcmp(api, CLAP_WINDOW_API_COCOA) == 0 && ! floating);
    CHECK(gui->is_api_supported(a, CLAP_WINDOW_API_COCOA, false));
    CHECK(! gui->is_api_supported(a, CLAP_WINDOW_API_COCOA, true));
    CHECK(! gui->is_api_supported(a, CLAP_WINDOW_API_X11, false));
    CHECK(gui->create(a, CLAP_WINDOW_API_COCOA, false));

    uint32_t w = 0, h = 0;
    CHECK(gui->get_size(a, &w, &h) && w == 640 && h == 480);
    w = 100; h = 100;
    CHECK(gui->adjust_size(a, &w, &h) && w == 320 && h == 240);

    clap_window_t win {}; win.api = CLAP_WINDOW_API_COCOA; win.ptr = reinterpret_cast<void*>(uintptr_t(42));
    CHECK(gui->set_parent(a, &win));
    CHECK(gui->set_size(a, 800, 600));
    CHECK(gui->get_size(a, &w, &h) && w == 800 && h == 600);
    gui->destroy(a);
    gui->destroy(a);   // twice: detached once
    CHECK(pa->log.size() == 3 && pa->log[0] == "attach 42 640x480" && pa->log[1] == "resize 800x600" && pa->log[2] == "detach");
    CHECK(pb->log.empty());   // the other instance untouched

    clap_window_t none {};
    CHECK(! gui->set_parent(b, &none));

    // Destroy: forgotten, then DPF's.
    a->destroy(a);
    CHECK(fake::destroyed == 1);
    b->destroy(b);
    CHECK(fake::destroyed == 2);

    e.deinit();
    CHECK(fake::deinits == 1);
    e.deinit();
    CHECK(fake::deinits == 1);   // only after a successful init

    std::printf("%d checks, %d failures\n", gChecks, gFailures);
    return gFailures == 0 ? 0 : 1;
}
