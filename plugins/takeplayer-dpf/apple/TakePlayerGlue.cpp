/*
 * TakePlayer on Apple platforms, through clap-wrapper: DPF's CLAP, with a window.
 *
 * The glue itself is shared (plugins/enkerli-dpf/apple/ClapGlue.hpp): DPF's
 * CLAP, built here without DPF's UI (TAKEPLAYER_APPLE), with the CLAP GUI
 * extension added, which shows the page (plugins/TakePlayer/TakePlayerPageApple.mm)
 * in the host's view. All the Take Player has to say is which page and how big
 * it opens, and, before each plugin is made, to use the iPad's shared library
 * folder (SuiteLibraryApple.h), whose container also holds Takes/
 * (TakeMessages.hpp). GloriArp's GloriArpGlue.cpp, renamed.
 */

#ifndef TAKEPLAYER_APPLE
#define TAKEPLAYER_APPLE 1
#endif
#include "TakePlayerShared.hpp"

#include "ClapGlue.hpp"
#include "../../../packages/library/native/SuiteLibraryApple.h"
#include "../../../packages/library/native/SuiteLibraryCloud.h"

struct TakePlayerGlue : enkerli::dpf::GlueDefaults {
    using Page = TakePlayerPageAccess;
    static constexpr unsigned width = 900, height = 680;
    static Page*& lastCreated() { return takeplayerLastCreated(); }
    static void beforeCreate()
    {
        enkerliSuiteLibraryUseAppGroup();   // the iPad's shared library folder
        enkerliSuiteLibraryUseICloud();     // and, in the app, the suite's iCloud folder
    }
};

ENKERLI_DPF_GLUE(TakePlayerGlue, takeplayer)
