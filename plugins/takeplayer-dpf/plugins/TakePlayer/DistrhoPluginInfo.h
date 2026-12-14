/*
 * The Take Player on DPF: the suite's takes (docs/LIBRARY_SPEC.md §8), found in
 * the library and the takes folders, played with their lanes and views, rated
 * and tagged, and shared as a .zip or one HTML file. The player is the page
 * (page/, built from docs/excerpts' player and library code); the native side
 * (core/TakePlayerCore.hpp) reads the folders the page can't reach.
 *
 * A MIDI processor, as GloriArp is, so it can sit on any MIDI track and on the
 * iPad's MIDI slots; MIDI coming in passes through untouched. It makes no sound
 * through the host yet: the page plays a take through the computer's own
 * output (README.md, "What it doesn't do yet").
 *
 * Linux (LV2, CLAP, VST3, JACK) with the page in DPF's web view, as Consort;
 * macOS and the iPad through enkerli-dpf's Apple route (apple/).
 */

#ifndef DISTRHO_PLUGIN_INFO_H_INCLUDED
#define DISTRHO_PLUGIN_INFO_H_INCLUDED

#define DISTRHO_PLUGIN_BRAND   "Enkerli"
#define DISTRHO_PLUGIN_NAME    "Take Player"
#define DISTRHO_PLUGIN_URI     "https://enkerli.com/plugins/TakePlayer"
#define DISTRHO_PLUGIN_CLAP_ID "com.enkerli.takeplayer"

// AU subtype TkPl, manufacturer Enke: checked unused by every other suite
// piece (JUCE CMakeLists and DPF headers) on 2026-12-14. Never change it.
#define DISTRHO_PLUGIN_BRAND_ID  Enke
#define DISTRHO_PLUGIN_UNIQUE_ID TkPl

// On Apple platforms the window is the wrapper's: apple/TakePlayerGlue.cpp adds
// the CLAP GUI to DPF's CLAP and shows the page (TakePlayerPageApple.mm) in it.
#ifdef TAKEPLAYER_APPLE
#define DISTRHO_PLUGIN_HAS_UI           0
#else
#define DISTRHO_PLUGIN_HAS_UI           1
#endif
#define DISTRHO_PLUGIN_IS_RT_SAFE       1
#define DISTRHO_PLUGIN_NUM_INPUTS       0
// An AU MIDI processor (aumi) needs an output bus on the iPad: hosts such as AUM
// fail to initialize one without (OSStatus -10875). So, as GloriArp and Consort,
// a silent stereo output there (run() clears it).
#if defined(__APPLE__)
# include <TargetConditionals.h>
#endif
#if defined(TARGET_OS_IPHONE) && TARGET_OS_IPHONE
#define DISTRHO_PLUGIN_NUM_OUTPUTS      2
#else
#define DISTRHO_PLUGIN_NUM_OUTPUTS      0
#endif
#define DISTRHO_PLUGIN_WANT_MIDI_INPUT  1
#define DISTRHO_PLUGIN_WANT_MIDI_OUTPUT 1
// One state key, "session": the take that was open, so a host project opens on it again.
#define DISTRHO_PLUGIN_WANT_STATE       1
#define DISTRHO_PLUGIN_WANT_FULL_STATE  1
#define DISTRHO_PLUGIN_WANT_DIRECT_ACCESS 1
#ifndef TAKEPLAYER_APPLE
#define DISTRHO_UI_WEB_VIEW             1
#define DISTRHO_UI_USE_WEB_VIEW         0
#define DISTRHO_UI_USER_RESIZABLE       1
#endif

#define DISTRHO_PLUGIN_LV2_CATEGORY    "lv2:MIDIPlugin"
#define DISTRHO_PLUGIN_VST3_CATEGORIES "Fx|Tools"
#define DISTRHO_PLUGIN_CLAP_FEATURES   "note-effect", "utility"

// The player wants room: the lanes, a view beside them, the take list above.
#define DISTRHO_UI_DEFAULT_WIDTH  900
#define DISTRHO_UI_DEFAULT_HEIGHT 680

#endif // DISTRHO_PLUGIN_INFO_H_INCLUDED
