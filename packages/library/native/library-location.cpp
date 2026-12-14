// Shows or changes where the suite keeps its library and takes on this
// computer (docs/LIBRARY_SPEC.md §10), until the pieces have a control for it.
// The plugins read the same one-line pointer file, so a change here reaches
// every plugin and app on the next save or listing, in every host.
//
//   library-location                  where things are now
//   library-location move <folder>    copy everything there, check it, then switch
//   library-location home             bring it back to the usual places
//
// Nothing is ever deleted: the old folders stay, with a .moved-to note, for
// the musicker to remove once they have looked.
// Build: make -C packages/library/native library-location
#include "SuiteLibrary.hpp"

#include <cstdio>
#include <string>

namespace lib = enkerli::suitelib;

static void show()
{
    const auto chosen = lib::chosenFolder();
    std::printf("Library: %s\nTakes:   %s\n", lib::libraryDir().string().c_str(), lib::takesDir().string().c_str());
    if (chosen.empty())
        std::printf("In the usual places.\n");
    else if (lib::isChosenFolderHere(chosen))
        std::printf("Moved to %s.\n", chosen.string().c_str());
    else
        std::printf("Moved to %s, which isn't here now: saves go to the usual places and are copied over when it is back.\n",
                    chosen.string().c_str());
    const std::string why = lib::whyNoChoice();
    if (! why.empty())
        std::printf("It can't be moved from here: %s.\n", why.c_str());
}

static int report(const lib::MoveReport& r)
{
    std::printf("%d library items and %d take files copied.\n", r.items, r.takeFiles);
    if (r.differing > 0)
        std::printf("%d files were already there with other contents and were kept as they were there.\n", r.differing);
    if (! r.ok)
    {
        std::printf("Not moved: %s.\n", r.error.c_str());
        return 1;
    }
    std::printf("Done. The old folders are still there, each with a .moved-to note: remove them once you have looked.\n");
    show();
    return 0;
}

int main(int argc, char** argv)
{
    const std::string what = argc > 1 ? argv[1] : "";
    if (what.empty() || what == "show") { show(); return 0; }
    if (what == "move" && argc == 3)
    {
        std::error_code ec;
        const auto target = lib::fs::absolute(argv[2], ec);
        return report(lib::moveLibraryTo(ec ? lib::fs::path() : target));
    }
    if (what == "home" && argc == 2)
        return report(lib::moveLibraryHome());
    std::printf("library-location [show | move <folder> | home]\n");
    return 2;
}
