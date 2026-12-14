/*
 * GloriArp on Apple platforms, through clap-wrapper: DPF's CLAP, with a window.
 *
 * The glue itself is shared (plugins/enkerli-dpf/apple/ClapGlue.hpp): DPF's
 * CLAP, built here without DPF's UI (GLORIARP_APPLE), with the CLAP GUI
 * extension added, which shows the page (plugins/GloriArp/GloriArpPageApple.mm)
 * in the host's view. All GloriArp has to say is which page and how big it
 * opens, and, before each plugin is made, to use the iPad's shared library
 * folder (SuiteLibraryApple.h). Unlike Consort, it never had a JUCE build
 * whose sessions it must read.
 */

#ifndef GLORIARP_APPLE
#define GLORIARP_APPLE 1
#endif
#include "GloriArpShared.hpp"

#include "ClapGlue.hpp"
#include "../../../packages/library/native/SuiteLibraryApple.h"
#include "../../../packages/library/native/SuiteLibraryCloud.h"

struct GloriArpGlue : enkerli::dpf::GlueDefaults {
    using Page = GloriArpPageAccess;
    static constexpr unsigned width = 620, height = 460;
    static Page*& lastCreated() { return gloriarpLastCreated(); }
    static void beforeCreate()
    {
        enkerliSuiteLibraryUseAppGroup();   // the iPad's shared library folder
        enkerliSuiteLibraryUseICloud();     // and, in the app, the suite's iCloud folder
    }
};

ENKERLI_DPF_GLUE(GloriArpGlue, gloriarp)
