// The JUCE message layer (SuiteLibraryJuce.h): what the pages get back for
// enkerliLibraryList, enkerliLibraryLoad and enkerliLibrarySave.
// Run: make -C packages/library/native test-juce JUCE_DIR=/path/to/JUCE
#include "SuiteLibraryJuce.h"

#include <cstdio>

static int failures = 0, checks = 0;
#define CHECK(cond, what) do { ++checks; if (! (cond)) { ++failures; std::printf("FAIL %s\n", juce::String(what).toRawUTF8()); } } while (0)

namespace lib = enkerli::suitelib;
namespace sj = enkerli::suitejuce;

static juce::String envelope (const char* id, const char* kind, const char* format, const char* app, const char* savedAt, const char* title)
{
    juce::String s;
    s << "{\"envelope\":\"enkerli-library-item\",\"version\":1,\"id\":\"" << id << "\",\"kind\":\"" << kind
      << "\",\"format\":\"" << format << "\",\"app\":\"" << app << "\",\"savedAt\":\"" << savedAt
      << "\",\"title\":\"" << title << "\",\"facets\":{\"key\":\"C\"},\"payload\":{}}";
    return s;
}

static juce::var request (std::initializer_list<std::pair<const char*, juce::var>> props)
{
    auto* o = new juce::DynamicObject();
    for (auto& p : props)
        o->setProperty (p.first, p.second);
    return juce::var (o);
}

static juce::var list (std::initializer_list<const char*> xs)
{
    juce::Array<juce::var> a;
    for (auto* x : xs)
        a.add (juce::String (x));
    return a;
}

int main()
{
    const auto tmp = juce::File::getSpecialLocation (juce::File::tempDirectory)
                         .getChildFile ("suitejuce-test-" + juce::String (juce::Random::getSystemRandom().nextInt64()));
    tmp.deleteRecursively();
    lib::setLibraryDir (tmp.getFullPathName().toStdString());

    CHECK (! sj::useAppGroup(), "off the iPad there is no App Group to use");
    CHECK (sj::libraryFolder() == tmp, "and the folder stays where it was");

    auto empty = sj::listing();
    CHECK (empty["dir"].toString() == tmp.getFullPathName(), "the listing names the folder");
    CHECK (empty["items"].getArray() != nullptr && empty["items"].getArray()->isEmpty(), "an empty library lists nothing");

    // Saving
    const auto a = envelope ("aaaa1111", "clip", "midi-clip", "midicurator", "2026-12-01T10:00:00Z", "Older clip");
    const auto b = envelope ("bbbb2222", "progression", "chord-progression", "proggenie", "2026-12-02T10:00:00Z", "Newer progression");
    auto saved = sj::save (request ({ { "file", "older-clip-aaaa1111.json" }, { "text", a } }), "midicurator");
    CHECK ((bool) saved["ok"] && saved["file"].toString() == "older-clip-aaaa1111.json", "a save from the right app goes in");
    saved = sj::saveFile ("newer-progression-bbbb2222.json", b, "midicurator");
    CHECK (! (bool) saved["ok"] && saved["error"].toString().contains ("midicurator"), "an item from another app is refused when the app is required");
    saved = sj::saveFile ("newer-progression-bbbb2222.json", b);
    CHECK ((bool) saved["ok"], "with no app required, any library item goes in");
    saved = sj::saveFile ("older-clip-aaaa1111.json", a);
    CHECK (! (bool) saved["ok"] && saved["error"].toString().contains ("already"), "a file is never replaced");
    CHECK (tmp.getChildFile ("items/older-clip-aaaa1111.json").loadFileAsString() == a, "the first save is still there, whole");
    saved = sj::saveFile ("../escape.json", a);
    CHECK (! (bool) saved["ok"], "an unsafe name is refused");
    saved = sj::saveFile ("plain-text.json", "{\"hello\":1}");
    CHECK (! (bool) saved["ok"], "something that isn't an item is refused");
    tmp.getChildFile ("items/stray.json").replaceWithText ("{\"not\":\"an item\"}");
    tmp.getChildFile ("items/.hidden.json").replaceWithText (a);

    // Listing
    auto all = sj::listing();
    const auto* items = all["items"].getArray();
    CHECK (items != nullptr && items->size() == 2, "only items are listed");
    if (items != nullptr && items->size() == 2)
    {
        CHECK ((*items)[0]["file"].toString() == "newer-progression-bbbb2222.json", "newest first");
        CHECK ((*items)[0]["app"].toString() == "proggenie" && (*items)[0]["kind"].toString() == "progression", "rows carry app and kind");
        CHECK ((*items)[1]["title"].toString() == "Older clip" && (*items)[1]["facets"]["key"].toString() == "C", "rows carry title and facets");
        CHECK ((*items)[1]["savedAt"].toString() == "2026-12-01T10:00:00Z" && (*items)[1]["id"].toString() == "aaaa1111", "rows carry id and savedAt");
    }
    auto clips = sj::listing (request ({ { "kinds", list ({ "clip" }) } }));
    CHECK (clips["items"].getArray()->size() == 1 && clips["items"][0]["kind"].toString() == "clip", "kinds keep only those kinds");
    auto progs = sj::listing (request ({ { "formats", list ({ "chord-progression", "nothing" }) } }));
    CHECK (progs["items"].getArray()->size() == 1 && progs["items"][0]["format"].toString() == "chord-progression", "formats keep only those formats");
    auto none = sj::listing (request ({ { "kinds", list ({ "clip" }) }, { "formats", list ({ "chord-progression" }) } }));
    CHECK (none["items"].getArray()->isEmpty(), "kinds and formats both apply");

    // Loading
    auto item = sj::load (request ({ { "file", "older-clip-aaaa1111.json" } }));
    CHECK (item["text"].toString() == a && ! item.hasProperty ("error"), "a load returns the file's text");
    item = sj::loadFile ("missing-cccc3333.json");
    CHECK (item["error"].toString().contains ("no missing-cccc3333.json") && ! item.hasProperty ("text"), "a missing file says so");
    item = sj::loadFile ("../etc/passwd.json");
    CHECK (item.hasProperty ("error"), "an unsafe name is refused");

    lib::setLibraryDir ({});
    tmp.deleteRecursively();
    std::printf ("suite library (JUCE): %d checks, %d failures\n", checks, failures);
    return failures == 0 ? 0 : 1;
}
