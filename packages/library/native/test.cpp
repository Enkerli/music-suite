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
        // Private items (takes, choice logs, learned styles: "localOnly": true) sync too, both ways, since
        // 2026-12-14; and nothing takes them out of the mirror any more.
        const std::string take = "{\"kind\":\"take\",\"facets\":{\"localOnly\" : true}}";
        CHECK(lib::writeNewItem("take-13131313.json", take, err), "a private take saved");
        CHECK(fs::exists(cloud / "items" / "take-13131313.json"), "goes to the mirror");
        std::ofstream(cloud / "items" / "their-take-14141414.json") << "{\"facets\":{\"localOnly\":true}}";
        std::ofstream(cloud / "items" / "shared-15151515.json") << "{\"facets\":{\"localOnly\":false}}";
        CHECK(lib::mirrorNow() == 2, "a private and a shared one both come in");
        CHECK(fs::exists(here / "items" / "their-take-14141414.json") && fs::exists(cloud / "items" / "their-take-14141414.json"),
              "the private one is in both places");
        CHECK(lib::mirrorNow() == 0 && fs::exists(cloud / "items" / "take-13131313.json"), "and stays in the mirror");
        { const int n = lib::copyNewItemsInto(here / "items", tmp / "shareable", true); CHECK(n == 6, "a caller can still copy only what isn't private"); }
        CHECK(! fs::exists(tmp / "shareable" / "take-13131313.json") && fs::exists(tmp / "shareable" / "shared-15151515.json"), "leaving private ones");
        CHECK(lib::isLocalOnlyText("{\"localOnly\":\ttrue}") && ! lib::isLocalOnlyText("{\"localOnly\":\"true\"}")
              && ! lib::isLocalOnlyText("{\"notLocalOnly\":1}") && ! lib::isLocalOnlyText("{}"), "local-only, read loosely");
        lib::setMirrorDir(fs::path());
        CHECK(lib::mirrorDir().empty(), "an empty mirror folder turns it off");
        lib::setLibraryDir(fs::path());
    }

    // A location chosen on this computer (LIBRARY_SPEC §10): moved, away, back, joined, brought home.
    {
        lib::setLibraryDir(fs::path());
        lib::setSharedContainer(fs::path());
        lib::setMirrorDir(fs::path());
        unsetenv("ENKERLI_LIBRARY_DIR");
        unsetenv("ENKERLI_TAKES_DIR");
        unsetenv("ENKERLI_LIBRARY_MIRROR_DIR");
        const fs::path home = tmp / "movehome";
        setenv("HOME", home.string().c_str(), 1);
        auto slurp = [](const fs::path& f) { std::ifstream i(f, std::ios::binary); std::stringstream b; b << i.rdbuf(); return b.str(); };
        const fs::path usual = lib::platformLibraryDir(), usualTakes = lib::platformTakesDir();
        CHECK(lib::libraryDir() == usual && lib::takesDir() == usualTakes, "nothing chosen: the usual places");
#if defined(__APPLE__)
        CHECK(usualTakes == home / "Music" / "MTILT" / "Takes" && lib::locationFile() == home / "Library" / "Application Support" / "MTILT" / "library-location", "a Mac's places");
#elif ! defined(_WIN32)
        CHECK(usualTakes == home / "Music" / "MTILT" / "Takes" && lib::locationFile() == home / ".local" / "share" / "mtilt" / "library-location", "Linux's places");
#endif
        std::string err, text;
        CHECK(lib::writeNewItem("pattern-a1a1a1a1.json", "{\"p\":1}", err), "an item in the usual folder");
        fs::create_directories(usualTakes / "Serpe" / "2026-12-13 10-00-00 Take 1");
        std::string wav(200000, '\0');
        for (size_t i = 0; i < wav.size(); ++i) wav[i] = (char) (i * 31 % 251);
        std::ofstream(usualTakes / "Serpe" / "2026-12-13 10-00-00 Take 1" / "take.wav", std::ios::binary) << wav;
        std::ofstream(usualTakes / "Serpe" / "2026-12-13 10-00-00 Take 1" / "take.json") << "{\"take\":1}";

        // Refusals change nothing.
        const fs::path drive = tmp / "Volumes" / "Ext";
        fs::create_directories(drive);
        CHECK(! lib::moveLibraryTo("relative/MTILT").ok, "a relative path is refused");
        CHECK(! lib::moveLibraryTo(tmp / "Volumes" / "Gone" / "MTILT").ok, "a folder whose drive isn't here is refused");
        CHECK(! fs::exists(tmp / "Volumes" / "Gone"), "and nothing is made there");
        std::ofstream(drive / "holiday.jpg") << "x";
        lib::MoveReport r = lib::moveLibraryTo(drive);
        CHECK(! r.ok && r.error.find("empty folder") != std::string::npos, "a folder with other things in it is refused");
        CHECK(! lib::moveLibraryTo(usual / "inside").ok && ! lib::moveLibraryTo(usualTakes / "inside").ok, "inside the library or the takes is refused");
        CHECK(! fs::exists(lib::locationFile()) && lib::libraryDir() == usual, "refused: still the usual places");
        setenv("ENKERLI_LIBRARY_DIR", (tmp / "over").string().c_str(), 1);
        CHECK(! lib::moveLibraryTo(drive / "MTILT").ok && ! lib::whyNoChoice().empty(), "ENKERLI_LIBRARY_DIR: no choosing");
        unsetenv("ENKERLI_LIBRARY_DIR");

        // The move.
        const fs::path chosen = drive / "MTILT";
        r = lib::moveLibraryTo(chosen);
        CHECK(r.ok && r.error.empty(), "moved: " + r.error);
        CHECK(r.items == 1 && r.takeFiles == 2 && r.missing == 0, "one item and two take files copied");
        CHECK(lib::chosenFolder() == chosen && fs::exists(chosen / ".mtilt-library"), "the pointer and the marker");
        CHECK(lib::libraryDir() == chosen / "Library" && lib::takesDir() == chosen / "Takes", "the suite now uses the chosen folder");
        CHECK(lib::readItem("pattern-a1a1a1a1.json", text, err) && text == "{\"p\":1}", "the item reads from there");
        CHECK(slurp(chosen / "Takes" / "Serpe" / "2026-12-13 10-00-00 Take 1" / "take.wav") == wav, "the take's sound, byte for byte");
        CHECK(fs::exists(usual / "items" / "pattern-a1a1a1a1.json") && slurp(usualTakes / "Serpe" / "2026-12-13 10-00-00 Take 1" / "take.wav") == wav,
              "the old folders are left as they were");
        CHECK(slurp(usual / ".moved-to").find(chosen.string()) == 0 && fs::exists(usualTakes / ".moved-to"), "with a note saying where");
        CHECK(! lib::moveLibraryTo(chosen).ok, "moving to where it is is refused");
        CHECK(lib::writeNewItem("progression-b2b2b2b2.json", "{\"q\":2}", err) && fs::exists(chosen / "Library" / "items" / "progression-b2b2b2b2.json")
              && ! fs::exists(usual / "items" / "progression-b2b2b2b2.json"), "a save goes to the chosen folder only");

        // The drive goes away.
        const fs::path unplugged = tmp / "shelf";
        fs::rename(drive, unplugged);
        CHECK(lib::isChosenFolderAway(), "away");
        CHECK(lib::libraryDir() == usual && lib::takesDir() == usualTakes, "away: the usual places, which hold everything up to the move");
        CHECK(lib::writeNewItem("clip-c3c3c3c3.json", "{\"c\":3}", err) && fs::exists(usual / "items" / "clip-c3c3c3c3.json"), "a save while away goes home");
        CHECK(fs::exists(usual / ".waiting-for-chosen"), "with a note that it waits");
        fs::create_directories(lib::takesDir() / "Vane" / "2026-12-14 09-00-00 Breath");
        std::ofstream(usualTakes / "Vane" / "2026-12-14 09-00-00 Breath" / "take.json") << "{\"v\":1}";
        CHECK(! fs::exists(chosen), "nothing is made where the drive was");
        r = lib::moveLibraryTo(tmp / "elsewhere");
        CHECK(! r.ok && r.error.find("isn't here") != std::string::npos, "no moving while away");
        CHECK(! lib::moveLibraryHome().ok && lib::chosenFolder() == chosen, "nor bringing it home");

        // And comes back.
        fs::rename(unplugged, drive);
        CHECK(lib::libraryDir() == chosen / "Library", "back: the chosen folder again");
        CHECK(fs::exists(chosen / "Library" / "items" / "clip-c3c3c3c3.json") && fs::exists(chosen / "Takes" / "Vane" / "2026-12-14 09-00-00 Breath" / "take.json"),
              "what was saved meanwhile is copied over");
        CHECK(! fs::exists(usual / ".waiting-for-chosen"), "and the note comes down");
        CHECK(lib::listItemFiles() == std::vector<std::string>({ "clip-c3c3c3c3.json", "pattern-a1a1a1a1.json", "progression-b2b2b2b2.json" }), "all three listed");

        // A move that can't copy everything changes nothing.
        const fs::path other = tmp / "Other" / "MTILT";
        fs::create_directories(other / "Takes" / "Serpe" / "2026-12-13 10-00-00 Take 1" / "take.wav"); // a folder where a file must go
        std::ofstream(other / ".mtilt-library") << "";
        r = lib::moveLibraryTo(other);
        CHECK(! r.ok && r.missing == 1 && lib::chosenFolder() == chosen, "a file that couldn't be copied: refused, still the chosen folder");
        fs::remove_all(other / "Takes" / "Serpe" / "2026-12-13 10-00-00 Take 1" / "take.wav");
        // Joining a folder a library was moved to before: adds, never replaces.
        std::ofstream(other / "Takes" / "Serpe" / "2026-12-13 10-00-00 Take 1" / "take.json") << "{\"take\":\"theirs\"}";
        r = lib::moveLibraryTo(other);
        CHECK(r.ok && r.differing == 1, "joined, one file differs");
        CHECK(slurp(other / "Takes" / "Serpe" / "2026-12-13 10-00-00 Take 1" / "take.json") == "{\"take\":\"theirs\"}", "and it is kept as it was there");
        CHECK(lib::chosenFolder() == other && fs::exists(chosen / "Library" / ".moved-to"), "now there; the first drive keeps its copy and a note");
        CHECK(! fs::exists(other / "Takes" / ".moved-to"), "an old folder's note isn't copied along");

        // A take item still names the old place: its folder is found where the takes are now.
        CHECK(lib::findTakeFolder((usualTakes / "Serpe" / "2026-12-13 10-00-00 Take 1").string()) == other / "Takes" / "Serpe" / "2026-12-13 10-00-00 Take 1",
              "a full old path finds the folder where the takes are now");
        CHECK(lib::findTakeFolder("~/Music/MTILT/Takes/Vane/2026-12-14 09-00-00 Breath/") == other / "Takes" / "Vane" / "2026-12-14 09-00-00 Breath",
              "so does a ~/ path, with a trailing slash");
        fs::create_directories(home / "Music" / "Vane" / "Takes" / "Flute" / "own");
        CHECK(lib::findTakeFolder("~/Music/Vane/Takes/Flute/own") == home / "Music" / "Vane" / "Takes" / "Flute" / "own", "one the move didn't carry: the path as given");
        CHECK(lib::findTakeFolder("~/Music/MTILT/Takes/Serpe/never") .empty() && lib::findTakeFolder("").empty(), "nowhere: empty");

        // Brought home.
        CHECK(lib::writeNewItem("style-d4d4d4d4.json", "{\"s\":4}", err), "an item saved on the other drive");
        r = lib::moveLibraryHome();
        CHECK(r.ok && r.error.empty(), "brought home: " + r.error);
        CHECK(! fs::exists(lib::locationFile()) && lib::libraryDir() == usual && lib::takesDir() == usualTakes, "the usual places again");
        CHECK(fs::exists(usual / "items" / "style-d4d4d4d4.json") && fs::exists(usual / "items" / "progression-b2b2b2b2.json"), "with what was saved away from home");
        CHECK(! fs::exists(usual / ".moved-to") && fs::exists(other / ".moved-to"), "the old note goes, a new one stays behind");
        CHECK(! lib::moveLibraryHome().ok, "home again is refused");

        // A pointer naming a relative path, or a shared container (an iPad), is not a choice.
        std::ofstream(lib::locationFile()) << "Volumes/Ext/MTILT\n";
        CHECK(lib::chosenFolder().empty() && lib::libraryDir() == usual, "a relative path is ignored");
        std::ofstream(lib::locationFile()) << chosen.string() << "\n";
        lib::setSharedContainer(tmp / "group");
        CHECK(lib::locationFile().empty() && lib::libraryDir() == tmp / "group" / "Library" / "Application Support" / "MTILT" / "Library",
              "an iPad's shared container ignores the pointer");
        CHECK(! lib::moveLibraryTo(tmp / "ipad-elsewhere").ok, "and refuses a move");
        lib::setSharedContainer(fs::path());
        setenv("ENKERLI_TAKES_DIR", (tmp / "t").string().c_str(), 1);
        CHECK(lib::takesDir() == tmp / "t", "ENKERLI_TAKES_DIR wins");
        unsetenv("ENKERLI_TAKES_DIR");
        fs::remove(lib::locationFile());
    }

    fs::remove_all(tmp);

    std::printf("suite library: %d checks, %d failures\n", checks, failures);
    return failures == 0 ? 0 : 1;
}
