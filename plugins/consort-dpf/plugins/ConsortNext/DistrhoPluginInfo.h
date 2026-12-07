/*
 * Consort Next: Consort (music-suite's arranger) on DPF. The page
 * (apps/arranger, the same one-file build as the JUCE plugin's
 * plugins/arranger/WebUI/index.html) in a web view, and a pure MIDI effect
 * that plays the chosen version with the host (core/ConsortCore.hpp).
 *
 * Its own identity for now, so it installs beside the JUCE Consort
 * (Enke/Arrg, com.enkerli.arranger) and the two can be compared in the same
 * host. Taking over Consort's identity is a separate step (README).
 */

#ifndef DISTRHO_PLUGIN_INFO_H_INCLUDED
#define DISTRHO_PLUGIN_INFO_H_INCLUDED

#define DISTRHO_PLUGIN_BRAND   "Enkerli"
#define DISTRHO_PLUGIN_NAME    "Consort Next"
#define DISTRHO_PLUGIN_URI     "https://github.com/Enkerli/music-suite/tree/main/plugins/consort-dpf"
#define DISTRHO_PLUGIN_CLAP_ID "com.enkerli.consort-next"

// AU codes as the JUCE plugins' (manufacturer Enke), a new subtype.
#define DISTRHO_PLUGIN_BRAND_ID  Enke
#define DISTRHO_PLUGIN_UNIQUE_ID Arrn

// On Apple platforms (apple/: clap-wrapper's CLAP, VST3, AUv2 and AUv3, the
// iPad's included), the window is the wrapper's: apple/ConsortGlue.cpp adds
// the CLAP GUI to DPF's CLAP and shows the page (ConsortPageApple.mm) in it.
// DPF's own UI isn't built there.
#ifdef CONSORT_APPLE
#define DISTRHO_PLUGIN_HAS_UI           0
#else
#define DISTRHO_PLUGIN_HAS_UI           1
#endif
#define DISTRHO_PLUGIN_IS_RT_SAFE       1
#define DISTRHO_PLUGIN_NUM_INPUTS       0
// An AU MIDI processor (aumi) needs an output bus: hosts such as AUM fail to
// initialize one without (OSStatus -10875). JUCE gives every MIDI effect a stereo
// output in AU and AUv3; clap-wrapper does so for AUv2 but not for AUv3. So on the
// iPad, Consort Next has a silent stereo output (run() clears it).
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
#define DISTRHO_PLUGIN_WANT_TIMEPOS     1
// The session: { "v": 1, "ui": <the page's state>, "clip": <the chosen clip> }, one state key.
#define DISTRHO_PLUGIN_WANT_STATE       1
#define DISTRHO_PLUGIN_WANT_FULL_STATE  1
// The page is the plugin's (ConsortPage.hpp); the UI shows it in its window,
// through direct access. DPF's web view functions, without its web view UI.
#define DISTRHO_PLUGIN_WANT_DIRECT_ACCESS 1
#ifndef CONSORT_APPLE
#define DISTRHO_UI_WEB_VIEW             1
#define DISTRHO_UI_USE_WEB_VIEW         0
#define DISTRHO_UI_USER_RESIZABLE       1
#endif

#define DISTRHO_PLUGIN_LV2_CATEGORY    "lv2:MIDIPlugin"
#define DISTRHO_PLUGIN_VST3_CATEGORIES "Fx|Generator"
// note-effect: a MIDI effect for CLAP hosts (Bitwig puts it before an instrument).
#define DISTRHO_PLUGIN_CLAP_FEATURES   "note-effect", "utility"

#define DISTRHO_UI_DEFAULT_WIDTH  980
#define DISTRHO_UI_DEFAULT_HEIGHT 760

#endif // DISTRHO_PLUGIN_INFO_H_INCLUDED
