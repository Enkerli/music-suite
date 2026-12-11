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

#endif
