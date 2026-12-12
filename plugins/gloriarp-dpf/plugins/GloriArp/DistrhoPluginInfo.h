/*
 * GloriArp on DPF: a MIDI effect that learns comping, basslines, melodies or
 * drum beats from the MIDI it is fed, and plays back takes of what it learned
 * with the host's transport. The engine is the suite's (packages/learner) in
 * the plugin's page; the native side (core/GloriArpCore.hpp) listens and plays.
 *
 * Linux (LV2, CLAP, VST3, JACK) with the page in DPF's web view, as Consort;
 * macOS and the iPad through Consort's apple/ route (apple/).
 */

#ifndef DISTRHO_PLUGIN_INFO_H_INCLUDED
#define DISTRHO_PLUGIN_INFO_H_INCLUDED

#define DISTRHO_PLUGIN_BRAND   "Enkerli"
#define DISTRHO_PLUGIN_NAME    "GloriArp"
#define DISTRHO_PLUGIN_URI     "https://enkerli.com/plugins/GloriArp"
#define DISTRHO_PLUGIN_CLAP_ID "com.enkerli.gloriarp"

#define DISTRHO_PLUGIN_BRAND_ID  Enke
#define DISTRHO_PLUGIN_UNIQUE_ID GlAr

// On Apple platforms (apple/: clap-wrapper's CLAP, VST3, AUv2 and the iPad's
// AUv3) the window is the wrapper's: apple/GloriArpGlue.cpp adds the CLAP GUI to DPF's CLAP and shows
// the page (GloriArpPageApple.mm) in it. DPF's own UI isn't built there.
#ifdef GLORIARP_APPLE
#define DISTRHO_PLUGIN_HAS_UI           0
#else
#define DISTRHO_PLUGIN_HAS_UI           1
#endif
#define DISTRHO_PLUGIN_IS_RT_SAFE       1
#define DISTRHO_PLUGIN_NUM_INPUTS       0
// An AU MIDI processor (aumi) needs an output bus: hosts such as AUM fail to
// initialize one without (OSStatus -10875). clap-wrapper gives the AUv2 one but
// not the AUv3, so on the iPad GloriArp has a silent stereo output (run() clears
// it), as Consort does (its DistrhoPluginInfo.h).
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
// The session: { "v": 1, "settings", "ui", "live", "pending", "clip" }, one state key.
#define DISTRHO_PLUGIN_WANT_STATE       1
#define DISTRHO_PLUGIN_WANT_FULL_STATE  1
// The page is the plugin's (Consort's ConsortPage); the UI shows it in its window.
#define DISTRHO_PLUGIN_WANT_DIRECT_ACCESS 1
#ifndef GLORIARP_APPLE
#define DISTRHO_UI_WEB_VIEW             1
#define DISTRHO_UI_USE_WEB_VIEW         0
#define DISTRHO_UI_USER_RESIZABLE       1
#endif

#define DISTRHO_PLUGIN_LV2_CATEGORY    "lv2:MIDIPlugin"
#define DISTRHO_PLUGIN_VST3_CATEGORIES "Fx|Generator"
#define DISTRHO_PLUGIN_CLAP_FEATURES   "note-effect", "utility"

#define DISTRHO_UI_DEFAULT_WIDTH  620
#define DISTRHO_UI_DEFAULT_HEIGHT 460

#endif // DISTRHO_PLUGIN_INFO_H_INCLUDED
