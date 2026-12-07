/*
 * What the UI asks of the plugin (DPF's direct access): open Consort's page
 * in the UI's window, resize it, and close it. From Twirl's TwirlShared.hpp.
 */

#ifndef CONSORT_SHARED_HPP_INCLUDED
#define CONSORT_SHARED_HPP_INCLUDED

#include <cstdint>

class ConsortPageAccess
{
public:
    virtual ~ConsortPageAccess() {}
    virtual void uiAttach(uintptr_t window, unsigned width, unsigned height) = 0;
    virtual void uiDetach() = 0;
    virtual void uiResize(unsigned width, unsigned height) = 0;
};

#ifdef CONSORT_APPLE
// The plugin made last on this thread: DPF constructs it inside the CLAP
// factory's create_plugin, which the Apple entry (apple/ConsortGlue.cpp) wraps,
// to find the plugin behind each CLAP instance.
inline ConsortPageAccess*& consortLastCreated()
{
    static thread_local ConsortPageAccess* last = nullptr;
    return last;
}
#endif

#endif // CONSORT_SHARED_HPP_INCLUDED
