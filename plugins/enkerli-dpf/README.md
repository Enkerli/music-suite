# enkerli-dpf

What the suite's [DPF](https://github.com/DISTRHO/DPF) plugins share, kept in
one place instead of copied into each. Today that is **Twirl**
([twirl-dpf](https://github.com/Enkerli/twirl-dpf)), **Consort**
([`../consort-dpf`](../consort-dpf)) and **GloriArp**
([`../gloriarp-dpf`](../gloriarp-dpf)).

This is stage 0 of the DPF plan ([DPF_MIGRATION.md](../../docs/DPF_MIGRATION.md),
"A shared enkerli-dpf", and [LANDSCAPE_2026-12.md](../../docs/LANDSCAPE_2026-12.md) §9.3).
Until now each of the three plugins carried its own copy of the same files,
renamed: Twirl's first, then Consort's (Twirl's, renamed), then GloriArp's
(Consort's, renamed). A fix made in one had to be remembered in the other two.
Moving the plugins onto this folder was meant to change **nothing they do**:
the same symbols, the same Objective-C class names, the same Info.plist
entries, the same DPF patches. The Linux checks agree (below); the Mac and
iPad builds are checked by CI only, and nobody has opened a plugin built from
this in a host yet.

## What is here

| File | What it is | Used by |
|---|---|---|
| `apple/ClapGlue.hpp` | The glue around DPF's CLAP on Apple platforms. It adds the CLAP GUI extension, which shows the plugin's own web page in the host's view (an NSView on macOS, a UIView on the iPad), and the load-order fix that clap-wrapper needs. The top of the file explains it. | each plugin's `apple/<Name>Glue.cpp` |
| `apple/ClapEntry.cpp` | The `clap_entry` that clap-wrapper links into each format and into the iPad app. | the CMake helpers below |
| `apple/SceneDelegate.m` | The iPad app's scene delegate. iPadOS 27 stops apps at launch that don't have one, and clap-wrapper's iPad host (0.18) doesn't. | the CMake helpers below |
| `apple/embed.cmake` | Turns a page (`index.html`) into a C array, so the page is built into the binary. | the CMake helpers below |
| `apple/EnkerliDpf.cmake` | Four small CMake helpers: `enkerli_dpf_embed_page`, `enkerli_dpf_glue`, `enkerli_dpf_entry_source`, `enkerli_dpf_ios_scene`. | each plugin's `apple/CMakeLists.txt` |
| `patches/` | Four fixes to DPF (a CLAP's bundle path on Linux, the web view on SIGTERM, keyboard focus in the web view, the CLAP idle while a window is hidden), kept here until they are accepted upstream. | each plugin's `make patch` |
| `patch-dpf.sh` | Applies `patches/` to a DPF checkout, skipping any that are already in. | each plugin's `make patch` |
| `tests/` | The glue checked against a stand-in DPF, and each plugin's glue file compiled against it. | `make -C tests`, CI (`enkerli-dpf.yml`) |

## What a plugin still has of its own

Everything that makes it *that* plugin: its DPF code, its page, its identity
(name, codes, bundle id), its `apple/CMakeLists.txt` and `apple/build.sh`, and
one short glue file. The glue file names the plugin's page type, the size the
page opens at, and anything extra the plugin needs. GloriArp's is the whole
pattern:

```cpp
#define GLORIARP_APPLE 1
#include "GloriArpShared.hpp"   // GloriArpPageAccess, gloriarpLastCreated()
#include "ClapGlue.hpp"

struct GloriArpGlue : enkerli::dpf::GlueDefaults {
    using Page = GloriArpPageAccess;
    static constexpr unsigned width = 620, height = 460;
    static Page*& lastCreated() { return gloriarpLastCreated(); }
};

ENKERLI_DPF_GLUE(GloriArpGlue, gloriarp)
```

Consort's adds two hooks: one wraps the CLAP state, so sessions saved by the
old JUCE Consort still open; the other, just before each plugin is made, teaches
the iPad's AUv3 to find JUCE's state key.

In the plugin's `apple/CMakeLists.txt`:

```cmake
include("${SUITE_ROOT}/plugins/enkerli-dpf/apple/EnkerliDpf.cmake")

enkerli_dpf_embed_page(gloriarp "${GLORIARP_PAGE}" GLORIARP_PAGE_C)
enkerli_dpf_entry_source(gloriarp GLORIARP_ENTRY)
add_library(gloriarp-impl STATIC "${DPF}/distrho/DistrhoPluginMain.cpp" … GloriArpGlue.cpp "${GLORIARP_PAGE_C}")
enkerli_dpf_glue(gloriarp-impl gloriarp "${DPF}")
make_clapfirst_plugins(… ENTRY_SOURCE "${GLORIARP_ENTRY}" …)

# the iPad app
enkerli_dpf_ios_scene(gloriarp_ios_host GloriArpSceneDelegate GLORIARP_SCENE_PLIST)
target_add_auv3_standalone_ios_wrapper(… EXTRA_INFO_PLIST_ENTRIES "${GLORIARP_SCENE_PLIST}")
```

## Names stay per plugin, on purpose

Two of our plugins can be loaded in one host process: say Consort's AUv2 and
GloriArp's CLAP in Logic, or both AUv3s in one app on a Mac. Nothing of one
should ever be taken for the other's. So, as before:

- the entry functions keep each plugin's prefix (`twirl_entry_init`,
  `consort_entry_init`, …), and so does DPF's renamed entry
  (`gloriarp_dpf_clap_entry`);
- the glue's state lives in `enkerli::dpf::Glue<GloriArpGlue, …>`, a type of
  that plugin's own, and nothing of it is exported;
- the scene delegate is compiled once per app, under the plugin's own class
  name (`TwirlSceneDelegate`, `ConsortSceneDelegate`, `GloriArpSceneDelegate`),
  because Objective-C has one namespace per process and the Info.plist names it.

## Where this lives, and where DPF lives

Here in music-suite, beside Consort and GloriArp, rather than in a repository
of its own (which is what DPF_MIGRATION.md suggested). This way it is public
and versioned with two of its three users, and Twirl's CI can fetch it the way
it already fetches Twirl's page from music-suite. If a fourth plugin outside
music-suite joins, `git subtree split` can make this folder a repository of its own without losing its history.

DPF itself is still a submodule in `../consort-dpf/dpf`, which GloriArp also
builds against, and Twirl keeps its own at the same pin. Moving the submodule
here is a separate, later step: it would change paths in every checkout, CI
file and `suite-build` at once.

## Checking it

```sh
make -C plugins/enkerli-dpf/tests          # the glue (plain and ASan/UBSan), each plugin's glue file
make -C plugins/gloriarp-dpf/tests glue    # GloriArp's Mac code path on Linux, through the real DPF
```

`tests/glue_test.cpp` checks the glue's promises against a stand-in DPF: the
factory is DPF's own, the GUI extension is added (embedded windows only, in the
right API for the platform), each window is attached, resized and detached on
the right page, the hooks are called, DPF is re-initialised on each use of the
factory, and destroy forgets the instance and then hands it back to DPF. Each of
those checks was seen to fail with the bug it is for put in by hand.

What these checks cannot answer: whether the Mac and iPad builds behave the
same in a host. The macOS and iPad CI jobs build each plugin and check that
its AUv3 and scene delegate are where they belong. Opening each plugin in a
host (Logic, AUM, Loopy Pro) is still to be done on a real machine.

## Not here yet

From DPF_MIGRATION.md's list, still to come, and only when a plugin needs them:

- **One CMake function** (`enkerli_dpf_plugin(NAME … CODE … BUNDLE_ID …)`) that
  states a plugin's identity once. Today each plugin still calls
  `make_clapfirst_plugins` and `target_add_auv3_standalone_ios_wrapper` itself.
  Those calls differ in real ways (Consort's JUCE ids, Twirl's App Group and
  its AUv3 on macOS), so a single function was left for later.
- **The page on Apple** (`<Name>PageApple.mm`, the WKWebView). The three
  copies have drifted apart (file import and export, App Groups, the
  standalone flag), and every Objective-C class in them must keep a name of
  its own plugin's. Merging them is a real change, not a move.
- **The icon set, App Group entitlements** and **`build.sh`**: one per plugin
  for now.
- **The shell pieces** (clip scheduler, transport, input collector, file
  dialogs): they come with Progression Studio (stage 2). For now Consort's
  `core/ClipScheduler.hpp` is what GloriArp borrows.
- **A bridge backend** in `enkerli-bridge.js`, so a page doesn't need to know
  which framework is hosting it.
- **clap-wrapper patches** (scenes, a play-and-record session for the iPad,
  the AUv3 factory class name), to offer upstream.

Public domain (CC0), as the rest of music-suite.
