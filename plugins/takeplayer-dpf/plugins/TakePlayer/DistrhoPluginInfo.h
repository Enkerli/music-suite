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
// A stereo output everywhere: the take's sound plays into the host
// (core/HostPlayback.hpp). It is also what lets the Mac app open the output
// device without the "No audio input or output device" warning, and what an
// iPad host needs to initialize an audio unit at all (AUM: OSStatus -10875).
#define DISTRHO_PLUGIN_NUM_OUTPUTS      2
#define DISTRHO_PLUGIN_IS_SYNTH         1
#define DISTRHO_PLUGIN_WANT_MIDI_INPUT  1
#define DISTRHO_PLUGIN_WANT_MIDI_OUTPUT 1
// One state key, "session": the take that was open, so a host project opens on it again.
#define DISTRHO_PLUGIN_WANT_STATE       1
#define DISTRHO_PLUGIN_WANT_FULL_STATE  1
#define DISTRHO_PLUGIN_WANT_DIRECT_ACCESS 1
// The host's transport: a take follows the host's song position while it plays.
#define DISTRHO_PLUGIN_WANT_TIMEPOS     1
#ifndef TAKEPLAYER_APPLE
#define DISTRHO_UI_WEB_VIEW             1
#define DISTRHO_UI_USE_WEB_VIEW         0
#define DISTRHO_UI_USER_RESIZABLE       1
#endif

// An instrument (AU aumu), so a host gives it an audio track: it makes sound
// (the take's) and sends MIDI (the take's notes, and what comes in, passed on).
#define DISTRHO_PLUGIN_LV2_CATEGORY    "lv2:InstrumentPlugin"
#define DISTRHO_PLUGIN_VST3_CATEGORIES "Instrument|Tools"
#define DISTRHO_PLUGIN_CLAP_FEATURES   "instrument", "sampler", "utility"

// The player wants room: the lanes, a view beside them, the take list above.
#define DISTRHO_UI_DEFAULT_WIDTH  900
#define DISTRHO_UI_DEFAULT_HEIGHT 680

#endif // DISTRHO_PLUGIN_INFO_H_INCLUDED
