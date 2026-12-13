/*
 * Talks to the Mac apps' MIDI guard, where there is one.
 *
 * GloriArp.app and Consort.app run their plugin inside clap-wrapper's
 * standalone, whose CoreMIDI backend we patch at build time
 * (plugins/consort-dpf/apple/clap-wrapper-no-feedback.cmake) so that an app
 * does not hear what it plays: input from a port that it also plays to is
 * dropped. The patch adds one C function to the app,
 * enkerli_standalone_listen_to_own_port(), which lets the plugin turn that
 * guard off ("listen anyway") and on again.
 *
 * The plugin is the same code in a DAW, where no such function exists, so the
 * function is looked up at run time, never linked against: in a DAW, in the
 * Linux builds and in the tests, available() is false and the calls do nothing.
 * Windows has no dlsym and no guard yet.
 *
 * The function only sets a flag the MIDI thread reads, so it can be called
 * from any thread.
 */

#pragma once

#if defined(__APPLE__) || defined(__linux__)
#include <dlfcn.h>
#endif

namespace enkerli {
namespace standalone_midi {

using ListenFn = void (*)(int);

inline ListenFn listenFn() noexcept
{
#if defined(__APPLE__) || defined(__linux__)
    static const ListenFn fn = reinterpret_cast<ListenFn>(
        dlsym(RTLD_DEFAULT, "enkerli_standalone_listen_to_own_port"));
    return fn;
#else
    return nullptr;
#endif
}

/** Whether this process is an app with the guard (so the switch means something). */
inline bool available() noexcept { return listenFn() != nullptr; }

/** On: also listen to a port the app plays to. Off (the default): don't. */
inline void listenToOwnPort(bool on) noexcept
{
    if (const ListenFn fn = listenFn())
        fn(on ? 1 : 0);
}

} // namespace standalone_midi
} // namespace enkerli
