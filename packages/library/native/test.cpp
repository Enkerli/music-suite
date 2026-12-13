// The suite library folder rules (SuiteLibrary.hpp), checked against the cases
// in vectors.json that the pages' TypeScript is checked against too.
// Run: make -C packages/library/native
#include "SuiteLibrary.hpp"
#include "../../../plugins/consort-dpf/core/Json.hpp" // only to read vectors.json

#include <cstdio>
#include <fstream>
#include <sstream>

static int failures = 0, checks = 0;
#define CHECK(cond, what) do { ++checks; if (! (cond)) { ++failures; std::printf("FAIL %s\n", std::string(what).c_str()); } } while (0)

namespace fs = std::filesystem;
namespace lib = enkerli::suitelib;
using enkerli::Json;

int main(int argc, char** argv)
{
    const std::string vectorsPath = argc > 1 ? argv[1] : "vectors.json";
    std::ifstream in(vectorsPath);
    std::stringstream buf;
    buf << in.rdbuf();
    bool ok = false;
    const Json v = Json::parse(buf.str(), &ok);
    CHECK(ok && v.isObject(), "vectors.json reads");

    for (const Json& n : v.get("safeNames").items())
        CHECK(lib::safeFileName(n.asString()), "safe: " + n.asString());
    for (const Json& n : v.get("unsafeNames").items())
        CHECK(! lib::safeFileName(n.asString()), "refused: " + n.asString());
    // Every name a page makes (itemFileName) is one the shell accepts.
    for (const Json& c : v.get("itemFileNames").items())
        CHECK(lib::safeFileName(c.text("file")), "a page's name is accepted: " + c.text("file"));
    CHECK(v.get("safeNames").size() > 0 && v.get("unsafeNames").size() > 0 && v.get("itemFileNames").size() > 0, "vectors are there");

    // Where the folder is: ENKERLI_LIBRARY_DIR, then the shared container, then the platform's place.
    const fs::path tmp = fs::temp_directory_path() / ("suitelib-test-" + std::to_string((long) std::rand()));
    fs::remove_all(tmp);
    unsetenv("ENKERLI_LIBRARY_DIR");
    // A home of the test's own, so no real library is read or written.
    setenv("HOME", (tmp / "home").string().c_str(), 1);
    unsetenv("XDG_DATA_HOME");
    unsetenv("APPDATA");
    const fs::path platform = lib::libraryDir();
    CHECK(! platform.empty(), "a default folder (HOME is set)");
    lib::setSharedContainer(tmp / "group");
    CHECK(lib::libraryDir() == tmp / "group" / "Library" / "Application Support" / "MTILT" / "Library", "the shared container, once set");
    setenv("ENKERLI_LIBRARY_DIR", (tmp / "over").string().c_str(), 1);
    CHECK(lib::libraryDir() == tmp / "over", "ENKERLI_LIBRARY_DIR wins over the container");
    lib::setSharedContainer(fs::path());
    unsetenv("ENKERLI_LIBRARY_DIR");
    CHECK(lib::libraryDir() == platform, "an empty container goes back to the default");
    lib::setLibraryDir(tmp / "code");
    setenv("ENKERLI_LIBRARY_DIR", (tmp / "over").string().c_str(), 1);
    CHECK(lib::libraryDir() == tmp / "code" && lib::itemsDir() == tmp / "code" / "items", "a folder set in code wins over everything");
    lib::setLibraryDir(fs::path());
    unsetenv("ENKERLI_LIBRARY_DIR");
    CHECK(lib::libraryDir() == platform, "an empty one goes back to the default");

    // Write, read, list: a new file each time, never over one.
    setenv("ENKERLI_LIBRARY_DIR", tmp.string().c_str(), 1);
    std::string text, error;
    CHECK(lib::listItemFiles().empty(), "no folder yet, nothing listed");
    CHECK(lib::writeNewItem("b-item-22222222.json", "{\"b\":1}", error), "writes a new item");
    CHECK(lib::writeNewItem("a-item-11111111.json", "{\"a\":1}", error), "writes another");
    CHECK(! lib::writeNewItem("a-item-11111111.json", "{}", error) && ! error.empty(), "the same name again is refused");
    CHECK(lib::readItem("a-item-11111111.json", text, error) && text == "{\"a\":1}", "the first is untouched");
    CHECK(! lib::writeNewItem("../escape.json", "{}", error) && ! fs::exists(tmp / "escape.json"), "a name that leaves items/ is refused");
    std::ofstream(tmp / "items" / ".hidden.json") << "{}";
    std::ofstream(tmp / "items" / "notes.txt") << "x";
    const std::vector<std::string> listed = lib::listItemFiles();
    CHECK(listed == std::vector<std::string>({ "a-item-11111111.json", "b-item-22222222.json" }), "lists the items by name, nothing else");
    CHECK(! lib::readItem("missing-00000000.json", text, error), "a missing item is an error");
    unsetenv("ENKERLI_LIBRARY_DIR");
    // An app's own folder, brought into the shared one
    {
        const fs::path own = tmp / "own" / "items";
        fs::create_directories(own);
        std::ofstream(own / "kept-before-11111111.json") << "{\"envelope\":\"enkerli-library-item\"}";
        std::ofstream(own / "both-22222222.json") << "old copy";
        std::ofstream(own / ".hidden.json") << "x";
        lib::setLibraryDir(tmp / "shared");
        std::string err;
        CHECK(lib::writeNewItem("both-22222222.json", "shared copy", err), "the shared folder has one already");
        CHECK(lib::copyNewItemsFrom(own) == 1, "one new item is copied");
        std::string text;
        CHECK(lib::readItem("kept-before-11111111.json", text, err) && text.find("enkerli-library-item") != std::string::npos, "it is there, whole");
        CHECK(lib::readItem("both-22222222.json", text, err) && text == "shared copy", "an item the shared folder has stays as it was");
        CHECK(! fs::exists(tmp / "shared" / "items" / ".hidden.json"), "a file that isn't an item stays behind");
        CHECK(fs::exists(own / "kept-before-11111111.json"), "the old folder is left as it was");
        CHECK(lib::copyNewItemsFrom(own) == 0, "a second time copies nothing");
        CHECK(lib::copyNewItemsFrom(tmp / "shared" / "items") == 0, "the folder itself copies nothing");
        CHECK(lib::copyNewItemsFrom(tmp / "nowhere") == 0, "a missing folder copies nothing");
        lib::setLibraryDir(fs::path());
    }

    // The folder moved from Enkerli/Library to MTILT/Library: the first use copies the earlier items in, once.
    {
        lib::setLibraryDir(fs::path());
        unsetenv("ENKERLI_LIBRARY_DIR");
        const fs::path box = tmp / "box";
        lib::setSharedContainer(box);
        const fs::path now = box / "Library" / "Application Support" / "MTILT" / "Library";
        const fs::path before = box / "Library" / "Application Support" / "Enkerli" / "Library";
        CHECK(lib::platformLibraryDir(true) == before, "the earlier folder is Enkerli/Library");
        fs::create_directories(before / "items");
        std::ofstream(before / "items" / "old-take-33333333.json") << "{\"old\":1}";
        std::ofstream(before / "items" / "notes.txt") << "x";
        CHECK(lib::libraryDir() == now, "the folder is MTILT/Library");
        std::string text, err;
        CHECK(lib::readItem("old-take-33333333.json", text, err) && text == "{\"old\":1}", "the earlier item is copied in, whole");
        CHECK(! fs::exists(now / "items" / "notes.txt"), "a file that isn't an item stays behind");
        CHECK(fs::exists(before / "items" / "old-take-33333333.json"), "the earlier folder is left as it was");
        CHECK(fs::exists(now / ".copied-from-enkerli"), "a note says it was done");
        CHECK(lib::listItemFiles() == std::vector<std::string>({ "old-take-33333333.json" }), "the note isn't listed as an item");
        // Removed from the new folder, it doesn't come back on a later start.
        fs::remove(now / "items" / "old-take-33333333.json");
        std::ofstream(before / "items" / "later-44444444.json") << "{}";
        lib::setSharedContainer(tmp / "elsewhere");
        (void) lib::libraryDir();
        lib::setSharedContainer(box);
        CHECK(lib::listItemFiles().empty(), "once noted, nothing is copied again");
        // A folder with no earlier one beside it gets no note.
        const fs::path fresh = tmp / "fresh";
        lib::setSharedContainer(fresh);
        CHECK(lib::listItemFiles().empty() && ! fs::exists(fresh / "Library" / "Application Support" / "MTILT" / "Library" / ".copied-from-enkerli"),
              "no earlier folder: nothing made");
        lib::setSharedContainer(fs::path());
    }

    // The mirror: the library and a second folder (the iCloud one) kept in step, both ways, nothing replaced.
    {
        lib::setSharedContainer(fs::path());
        const fs::path here = tmp / "here", cloud = tmp / "cloud";
        lib::setLibraryDir(here);
        CHECK(lib::mirrorDir().empty() && lib::mirrorNow() == 0, "no mirror folder, no mirroring");
        std::string err, text;
        CHECK(lib::writeNewItem("mine-55555555.json", "{\"mine\":1}", err), "an item saved before the mirror");
        fs::create_directories(cloud / "items");
        std::ofstream(cloud / "items" / "theirs-66666666.json") << "{\"theirs\":1}";
        std::ofstream(cloud / "items" / "both-77777777.json") << "cloud copy";
        std::ofstream(cloud / "items" / ".evicted-88888888.json.icloud") << "";
        CHECK(lib::writeNewItem("both-77777777.json", "local copy", err), "both sides have one");
        setenv("ENKERLI_LIBRARY_MIRROR_DIR", cloud.string().c_str(), 1);
        CHECK(lib::mirrorDir() == cloud, "ENKERLI_LIBRARY_MIRROR_DIR names it");
        unsetenv("ENKERLI_LIBRARY_MIRROR_DIR");
        lib::setMirrorDir(cloud);
        CHECK(lib::listItemFiles() == std::vector<std::string>({ "both-77777777.json", "mine-55555555.json", "theirs-66666666.json" }),
              "listing brings in what the mirror has");
        CHECK(lib::readItem("theirs-66666666.json", text, err) && text == "{\"theirs\":1}", "whole");
        CHECK(fs::exists(cloud / "items" / "mine-55555555.json"), "and sends what it lacks");
        CHECK(lib::readItem("both-77777777.json", text, err) && text == "local copy", "an item both have stays as it was here");
        { std::ifstream f(cloud / "items" / "both-77777777.json"); std::stringstream b; b << f.rdbuf(); CHECK(b.str() == "cloud copy", "and there"); }
        CHECK(! fs::exists(here / "items" / ".evicted-88888888.json.icloud"), "an iPad's placeholder isn't copied");
        CHECK(lib::writeNewItem("new-99999999.json", "{}", err) && fs::exists(cloud / "items" / "new-99999999.json"), "a save goes to the mirror too");
        CHECK(lib::mirrorNow() == 0, "in step: nothing to copy");
        std::ofstream(here / ".no-mirror") << "";
        std::ofstream(cloud / "items" / "later-12121212.json") << "{}";
        CHECK(lib::mirrorNow() == 0 && ! fs::exists(here / "items" / "later-12121212.json"), ".no-mirror turns it off");
        fs::remove(here / ".no-mirror");
        CHECK(lib::mirrorNow() == 1, "and without it, on again");
        // Local-only items (takes, choice logs, learned styles) stay on the device, both ways.
        const std::string take = "{\"kind\":\"take\",\"facets\":{\"localOnly\" : true}}";
        CHECK(lib::writeNewItem("take-13131313.json", take, err), "a local-only take saved");
        CHECK(! fs::exists(cloud / "items" / "take-13131313.json"), "doesn't go to the mirror");
        std::ofstream(cloud / "items" / "their-take-14141414.json") << "{\"facets\":{\"localOnly\":true}}";
        std::ofstream(cloud / "items" / "shared-15151515.json") << "{\"facets\":{\"localOnly\":false}}";
        CHECK(lib::mirrorNow() == 1, "only the shared one comes in");
        CHECK(! fs::exists(here / "items" / "their-take-14141414.json") && fs::exists(cloud / "items" / "their-take-14141414.json"),
              "a local-only item in the mirror stays there, not brought in");
        CHECK(fs::exists(here / "items" / "shared-15151515.json"), "localOnly false is shared");
        std::ofstream(cloud / "items" / "take-13131313.json") << take;
        CHECK(lib::mirrorNow() == 0 && ! fs::exists(cloud / "items" / "take-13131313.json") && fs::exists(here / "items" / "take-13131313.json"),
              "an earlier copy of a local-only item this device has is taken out of the mirror, and kept here");
        CHECK(lib::isLocalOnlyText("{\"localOnly\":\ttrue}") && ! lib::isLocalOnlyText("{\"localOnly\":\"true\"}")
              && ! lib::isLocalOnlyText("{\"notLocalOnly\":1}") && ! lib::isLocalOnlyText("{}"), "local-only, read loosely");
        lib::setMirrorDir(fs::path());
        CHECK(lib::mirrorDir().empty(), "an empty mirror folder turns it off");
        lib::setLibraryDir(fs::path());
    }

    fs::remove_all(tmp);

    std::printf("suite library: %d checks, %d failures\n", checks, failures);
    return failures == 0 ? 0 : 1;
}
