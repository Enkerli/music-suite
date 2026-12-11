/*
 * What the UI asks of the plugin (DPF's direct access): open the page in the
 * UI's window, resize it, close it. Consort's ConsortPageAccess, by name.
 */

#ifndef LEARNER_SHARED_HPP_INCLUDED
#define LEARNER_SHARED_HPP_INCLUDED

#include <cstdint>

class LearnerPageAccess
{
public:
    virtual ~LearnerPageAccess() {}
    virtual void uiAttach(uintptr_t window, unsigned width, unsigned height) = 0;
    virtual void uiDetach() = 0;
    virtual void uiResize(unsigned width, unsigned height) = 0;
};

#ifdef LEARNER_APPLE
// The plugin made last on this thread: DPF constructs it inside the CLAP
// factory's create_plugin, which the Mac entry (apple/LearnerGlue.cpp) wraps,
// to find the plugin behind each CLAP instance. Consort's consortLastCreated.
inline LearnerPageAccess*& learnerLastCreated()
{
    static thread_local LearnerPageAccess* last = nullptr;
    return last;
}
#endif

#endif
