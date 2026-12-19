// Change records, the trash and emptying it (SuiteLibraryChanges.hpp,
// docs/LIBRARY_SPEC.md §11): the cases in changes-vectors.json that
// packages/library/src/changes.ts is checked against too, then the same rules
// on a real folder with a mirror, take folders, and a device that was offline.
// Also installing and removing the library and the pieces (SuiteInstall.hpp).
// Run: make -C packages/library/native
#include "SuiteInstall.hpp"

#include <cstdio>
#include <fstream>
#include <sstream>

static int failures = 0, checks = 0;
#define CHECK(cond, what) do { ++checks; if (! (cond)) { ++failures; std::printf("FAIL %s\n", std::string(what).c_str()); } } while (0)

namespace fs = std::filesystem;
namespace lib = enkerli::suitelib;
using enkerli::Json;

static std::string readAll(const fs::path& p)
{
    std::ifstream in(p);
    std::stringstream b;
    b << in.rdbuf();
    return b.str();
}

static bool sameJson(const Json& a, const Json& b) { return a.dump() == b.dump(); }

/** A minimal envelope, for the folder tests. */
static std::string envelope(const std::string& id, const std::string& title, const std::string& extra = "")
{
    return "{\"envelope\":\"enkerli-library-item\",\"envelopeVersion\":1,\"id\":\"" + id + "\",\"kind\":\"clip\","
           "\"format\":\"t\",\"formatVersion\":1,\"title\":\"" + title + "\",\"app\":\"twirl\","
           "\"savedAt\":\"2026-12-19T12:00:00Z\",\"provenance\":{\"license\":\"CC0-1.0\"}" + extra + "}";
}

static Json idsJson(std::initializer_list<const char*> ids)
{
    Json a = Json::array();
    for (const char* s : ids) a.push(Json::string(s));
    return a;
}

static const Json* findItem(const std::vector<lib::CurrentItem>& all, const std::string& id)
{
    for (const auto& c : all)
        if (c.item.text("id") == id) return &c.item;
    return nullptr;
}

int main(int argc, char** argv)
{
    // ── The shared cases ──────────────────────────────────────────────────
    bool ok = false;
    const Json v = Json::parse(readAll(argc > 1 ? argv[1] : "changes-vectors.json"), &ok);
    CHECK(ok && v.get("cases").size() > 0, "changes-vectors.json reads");

    for (const Json& f : v.get("fileNames").items())
        CHECK(lib::changeFileName(f.text("at"), f.text("random")) == f.text("file"), "file name for " + f.text("at"));
    for (const Json& x : v.get("invalid").items())
        CHECK(! lib::isChange(x.get("change")), "refused: " + x.text("why"));

    static const char* const compared[] = { "title", "tags", "rating", "trashed", "trashedAt", "removed", "changedAt" };
    for (const Json& c : v.get("cases").items())
    {
        std::vector<lib::StampedChange> changes;
        for (const Json& s : c.get("changes").items())
            changes.push_back({ s.text("file"), s.get("change") });
        lib::orderChanges(changes);
        for (const Json& item : c.get("items").items())
        {
            const std::string id = item.text("id");
            const Json& want = c.get("expect").get(id.c_str());
            if (want.isNull()) continue;
            const Json now = lib::applyToItem(item, changes);
            for (const char* k : compared)
                CHECK(sameJson(now.get(k), want.get(k)), c.text("name") + ": " + id + "." + k + " is " + now.get(k).dump() + ", wanted " + want.get(k).dump());
            if (want.has("facets"))
                CHECK(sameJson(now.get("facets"), want.get("facets")), c.text("name") + ": " + id + ".facets is " + now.get("facets").dump());
        }
    }

    // Tags, folded and tidied the pages' way.
    CHECK(lib::foldTag("Été B♭") == "ete bb", "folds case, accents and flats");
    CHECK(lib::foldTag("ÆØß") == "æøß", "keeps what NFKD keeps whole, in lower case");
    CHECK(lib::tidyTag("  ##  walking   bass ") == "walking bass", "tidies a tag");
    CHECK(lib::tidyTag(std::string(50, 'x')).size() == 40, "40 characters at most");
    CHECK(lib::tidyTags({ "Jazz", "jazz", "JAZZ ", "" }) == std::vector<std::string>({ "Jazz" }), "no tag twice");

    // Making a record.
    {
        std::string error;
        Json edit = Json::object();
        edit.set("addTags", idsJson({ " #Walking ", "walking" }));
        const Json c = lib::makeChange({ "a", "a", "b" }, edit, "test", error, false, "2026-12-19T13:00:00.000Z");
        CHECK(c.dump() == "{\"format\":\"enkerli-library-change\",\"formatVersion\":1,\"at\":\"2026-12-19T13:00:00.000Z\",\"app\":\"test\",\"items\":[\"a\",\"b\"],\"addTags\":[\"Walking\"]}",
              "a record says only what the edit says: " + c.dump());
        CHECK(lib::makeChange({ "a" }, Json::object(), "t", error).isNull() && error.find("changes nothing") != std::string::npos, "an edit that says nothing is refused");
        Json rm = Json::object();
        rm.set("remove", Json::boolean(true));
        CHECK(lib::makeChange({ "a" }, rm, "t", error).isNull(), "only emptying the trash removes");
        CHECK(lib::isUtcTime(lib::changeTimeNow()), "now is a UTC time");
    }

    // ── On a real folder ──────────────────────────────────────────────────
    const fs::path tmp = fs::temp_directory_path() / ("suitelib-changes-" + std::to_string((long) std::rand()));
    fs::remove_all(tmp);
    setenv("HOME", (tmp / "home").string().c_str(), 1);   // nothing real is read or written
    setenv("XDG_DATA_HOME", (tmp / "home" / "share").string().c_str(), 1);
    setenv("ENKERLI_LIBRARY_DIR", (tmp / "lib").string().c_str(), 1);
    setenv("ENKERLI_TAKES_DIR", (tmp / "takes").string().c_str(), 1);
    setenv("ENKERLI_LIBRARY_MIRROR_DIR", (tmp / "cloud").string().c_str(), 1);
    fs::create_directories(tmp / "home");

    std::string error;
    // A take with its folder, an item, a private item.
    const fs::path takeFolder = tmp / "takes" / "Twirl" / "2026-12-19 12-00-00 Two rings";
    fs::create_directories(takeFolder);
    std::ofstream(takeFolder / "take.json") << "{}";
    std::ofstream(takeFolder / "take.mid") << "MThd";
    CHECK(lib::writeNewItem("take-aaaaaaaa.json", envelope("take-a", "Two rings", ",\"payload\":{\"folder\":\"" + takeFolder.string() + "\"}"), error), "saves a take item");
    CHECK(lib::writeNewItem("clip-bbbbbbbb.json", envelope("clip-b", "Clip", ",\"tags\":[\"draft\"]"), error), "saves a clip");
    CHECK(lib::writeNewItem("style-cccccccc.json", envelope("style-c", "Style", ",\"facets\":{\"localOnly\":true}"), error), "saves a private item");
    CHECK(fs::exists(tmp / "cloud" / "items" / "clip-bbbbbbbb.json"), "items mirror, as before");

    // A bulk edit: one record, every item it names.
    {
        Json edit = Json::object();
        edit.set("addTags", idsJson({ "walking" }));
        edit.set("removeTags", idsJson({ "Draft" }));
        edit.set("rating", Json::number(4));
        std::string file;
        CHECK(lib::changeItems({ "take-a", "clip-b" }, edit, "test", error, &file), "a bulk edit is written: " + error);
        CHECK(fs::exists(tmp / "lib" / "changes" / file) && fs::exists(tmp / "cloud" / "changes" / file), "as one file, mirrored");
        CHECK(readAll(tmp / "lib" / "items" / "clip-bbbbbbbb.json").find("draft") != std::string::npos, "the item itself is untouched");
        const auto all = lib::currentItems();
        const Json* clip = findItem(all, "clip-b");
        CHECK(clip != nullptr && clip->get("tags").dump() == "[\"walking\"]" && clip->number("rating", 0) == 4, "the clip as it is now");
        Json tryPublic = Json::object();
        Json f = Json::object();
        f.set("localOnly", Json::boolean(false));
        tryPublic.set("facets", f);
        CHECK(! lib::changeItems({ "style-c" }, tryPublic, "test", error), "a private item can't be made public by an edit");
    }

    // The trash: in, listed apart, out again.
    CHECK(lib::trashItems({ "clip-b" }, "test", error), "moves to the trash");
    {
        const auto all = lib::currentItems();
        CHECK(lib::isTrashed(*findItem(all, "clip-b")) && ! lib::isShown(*findItem(all, "clip-b")), "in the trash, not shown");
        CHECK(fs::exists(tmp / "lib" / "items" / "clip-bbbbbbbb.json"), "and still whole on disk");
    }
    CHECK(lib::restoreItems({ "clip-b" }, "test", error), "takes out of the trash");
    CHECK(lib::isShown(*findItem(lib::currentItems(), "clip-b")), "shown again");

    // An edit made on another device arrives through the mirror and applies by its time.
    {
        std::ofstream(tmp / "cloud" / "changes" / "20991231T000000000Z-11111111.json")
            << "{\"format\":\"enkerli-library-change\",\"formatVersion\":1,\"at\":\"2099-12-31T00:00:00.000Z\",\"app\":\"ipad\",\"items\":[\"clip-b\"],\"title\":\"Named on the iPad\"}";
        const auto all = lib::currentItems();
        CHECK(findItem(all, "clip-b")->text("title") == "Named on the iPad", "the iPad's edit applies");
        CHECK(fs::exists(tmp / "lib" / "changes" / "20991231T000000000Z-11111111.json"), "and its record is copied in");
    }

    // Emptying: only what is in the trash, the take folder with it.
    CHECK(lib::trashItems({ "take-a" }, "test", error), "the take goes to the trash");
    {
        const lib::EmptyReport r = lib::emptyTrash({}, "test");
        CHECK(r.ok && r.items == 1 && r.takeFolders == 1 && r.kept.empty(), "empties one item and its take folder: " + r.error);
        CHECK(! fs::exists(takeFolder), "the take folder is gone from the takes folder");
#if defined(__linux__)
        CHECK(r.takeFoldersInSystemTrash == 1 && fs::exists(tmp / "home" / "share" / "Trash" / "files" / takeFolder.filename())
              && fs::exists(tmp / "home" / "share" / "Trash" / "info" / (takeFolder.filename().string() + ".trashinfo")),
              "into the system's trash, with what it needs to be put back");
#endif
        CHECK(! fs::exists(tmp / "lib" / "items" / "take-aaaaaaaa.json") && ! fs::exists(tmp / "cloud" / "items" / "take-aaaaaaaa.json"),
              "its item file is gone here and in the mirror");
        CHECK(fs::exists(tmp / "lib" / "items" / "clip-bbbbbbbb.json"), "what wasn't in the trash stays");
        const lib::EmptyReport again = lib::emptyTrash({}, "test");
        CHECK(again.ok && again.items == 0, "an empty trash empties nothing");
    }

    // A device that was offline brings the emptied item back: the sweep takes it out again.
    {
        std::ofstream(tmp / "cloud" / "items" / "take-aaaaaaaa.json") << envelope("take-a", "Two rings");
        const auto all = lib::currentItems();
        const Json* back = findItem(all, "take-a");
        CHECK(back != nullptr && lib::isRemoved(*back), "it reads as emptied, not as new");
        CHECK(! fs::exists(tmp / "lib" / "items" / "take-aaaaaaaa.json") && ! fs::exists(tmp / "cloud" / "items" / "take-aaaaaaaa.json"),
              "and its files are swept, here and in the mirror");
    }

    // A take item whose folder is not in a Takes folder: the item goes, the folder stays.
    {
        const fs::path elsewhere = tmp / "home" / "Documents" / "important";
        fs::create_directories(elsewhere);
        std::ofstream(elsewhere / "take.json") << "{}";
        CHECK(lib::writeNewItem("odd-dddddddd.json", envelope("odd-d", "Odd", ",\"payload\":{\"folder\":\"" + elsewhere.string() + "\"}"), error), "saves an odd item");
        CHECK(lib::trashItems({ "odd-d" }, "test", error), "trashes it");
        const lib::EmptyReport r = lib::emptyTrash({ "odd-d" }, "test");
        CHECK(r.ok && r.items == 1 && r.takeFolders == 0 && r.kept.size() == 1, "the item is emptied, the folder kept and named");
        CHECK(fs::exists(elsewhere / "take.json"), "a folder outside Takes is never removed");
    }

    // .no-mirror: the records stay on this device.
    {
        std::ofstream(tmp / "lib" / ".no-mirror") << "";
        std::string file;
        Json edit = Json::object();
        edit.set("rating", Json::number(2));
        CHECK(lib::changeItems({ "clip-b" }, edit, "test", error, &file), "writes with the mirror off");
        CHECK(fs::exists(tmp / "lib" / "changes" / file) && ! fs::exists(tmp / "cloud" / "changes" / file), "and the record isn't mirrored");
    }

    // ── The library as a piece, and the pieces on a Mac (SuiteInstall.hpp) ──
    {
        setenv("ENKERLI_LIBRARY_DIR", (tmp / "fresh").string().c_str(), 1);
        setenv("ENKERLI_TAKES_DIR", (tmp / "fresh-takes").string().c_str(), 1);
        const lib::InstallReport r = lib::installLibrary();
        CHECK(r.ok && fs::is_directory(tmp / "fresh" / "items") && fs::is_directory(tmp / "fresh" / "changes")
              && fs::is_directory(tmp / "fresh-takes") && fs::exists(tmp / "fresh" / lib::aboutFileName()), "install makes the folders and the note");
        CHECK(lib::writeNewItem("kept-eeeeeeee.json", envelope("kept-e", "Kept"), error), "a save into the fresh library");
        const lib::InstallReport again = lib::installLibrary();
        CHECK(again.ok && again.made.empty() && fs::exists(tmp / "fresh" / "items" / "kept-eeeeeeee.json"), "installing again changes nothing");
        const auto files = lib::listItemFiles(); // the mirror brings in the earlier library's items too
        CHECK(std::find(files.begin(), files.end(), "kept-eeeeeeee.json") != files.end()
              && std::none_of(files.begin(), files.end(), [](const std::string& f) { return f.find("About") == 0; }), "the note is not an item");

#if defined(__linux__)
        const lib::UninstallReport u = lib::uninstallLibrary();
        CHECK(u.moved.size() == 2 && ! fs::exists(tmp / "fresh") && ! fs::exists(tmp / "fresh-takes"), "uninstall moves the library and the takes");
        CHECK(fs::exists(tmp / "home" / "share" / "Trash" / "files" / "fresh" / "items" / "kept-eeeeeeee.json"), "to the trash, whole");
        bool namesMirror = false;
        for (const std::string& l : u.left) namesMirror = namesMirror || l.find("iCloud") != std::string::npos;
        CHECK(namesMirror && fs::exists(tmp / "cloud" / "items"), "and leaves the mirror, saying so");
#endif
        lib::setSharedContainer(tmp / "group");
        CHECK(! lib::uninstallLibrary().ok, "an iPad's shared folder is never uninstalled from here");
        lib::setSharedContainer(fs::path());
    }
    {
        const fs::path plugins = tmp / "home" / "Library" / "Audio" / "Plug-Ins";
        const auto bundle = [](const fs::path& p, const std::string& id) {
            fs::create_directories(p / "Contents");
            std::ofstream(p / "Contents" / "Info.plist") << "<?xml version=\"1.0\"?><plist><dict>\n<key>CFBundleName</key><string>x</string>\n"
                                                           "<key>CFBundleIdentifier</key>\n\t<string>" + id + "</string></dict></plist>";
        };
        bundle(plugins / "Components" / "Consort.component", "com.enkerli.consort");
        bundle(plugins / "CLAP" / "Consort.clap", "com.enkerli.consort");
        bundle(plugins / "VST3" / "consort.vst3", "com.enkerli.consort");
        bundle(plugins / "Components" / "Other.component", "com.someone.other");
        bundle(plugins / "VST3" / "Mislabeled.clap", "com.enkerli.mislabeled"); // a CLAP in the VST3 folder: not the folder's format
        bundle(tmp / "home" / "Applications" / "GloriArp.app", "com.enkerli.gloriarp");
        const std::vector<std::pair<fs::path, std::string>> folders = {
            { plugins / "Components", "AU" }, { plugins / "VST3", "VST3" }, { plugins / "CLAP", "CLAP" }, { tmp / "home" / "Applications", "app" } };
        const auto found = lib::findPieces(folders);
        CHECK(found.size() == 2 && found[0].name == "Consort" && found[0].bundles.size() == 3 && found[1].name == "GloriArp",
              "finds the suite's pieces, every format of each, and nobody else's");
        CHECK(lib::bundleIdOf(plugins / "Components" / "Other.component") == "com.someone.other", "reads a bundle id");
#if defined(__linux__)
        const lib::UninstallReport r = lib::removePiece(found[0]);
        CHECK(r.ok && r.moved.size() == 3 && ! fs::exists(plugins / "CLAP" / "Consort.clap")
              && fs::exists(plugins / "Components" / "Other.component"), "removing a piece moves all of it, and only it, to the trash");
        CHECK(lib::findPieces(folders).size() == 1, "and it is no longer found");
#endif
    }

    fs::remove_all(tmp);
    std::printf("%d checks, %d failed\n", checks, failures);
    return failures == 0 ? 0 : 1;
}
