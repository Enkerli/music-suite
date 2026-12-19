// mtilt-library: look after the suite library from a terminal (docs/LIBRARY_SPEC.md
// §10 to §12), until the pieces have controls for all of it. Every plugin and app
// reads the same folder, so what this changes reaches them on their next listing.
//
//   mtilt-library                          where the library is, and what is in it
//   mtilt-library list [--trash] [--kind K] [--tag T] [--app A]
//   mtilt-library tag +walking -draft <item…>      add and take away tags, on many items at once
//   mtilt-library rate <0-5> <item…>               0 takes a rating away
//   mtilt-library title "<new title>" <item>
//   mtilt-library trash <item…>                    into the trash: hidden, still whole
//   mtilt-library restore <item…>                  out of the trash
//   mtilt-library empty [--yes] [<item…>]          gone for good (take folders to the system Trash)
//   mtilt-library move <folder> | home             where the library and takes live (§10)
//   mtilt-library install                          make the library's folders, with a note
//   mtilt-library uninstall [--yes]                the library and takes to the system Trash
//   mtilt-library pieces                           the suite's plugins and apps on this Mac
//   mtilt-library pieces remove [--yes] <name…>    those pieces to the Trash
//
// An <item> is an item's id, the start of one (as `list` shows it), or its file name.
// Edits write change records and never touch an item's file; only `empty` deletes,
// and it asks first unless given --yes.
//
// Build: make -C packages/library/native mtilt-library
#include "SuiteInstall.hpp"

#include <cstdio>
#include <iostream>
#include <string>

namespace lib = enkerli::suitelib;
using enkerli::Json;

static const char* const kApp = "mtilt-library";

static bool confirm(const std::string& question, bool yes)
{
    if (yes) return true;
    std::printf("%s Type yes to go ahead: ", question.c_str());
    std::fflush(stdout);
    std::string answer;
    std::getline(std::cin, answer);
    return answer == "yes" || answer == "y";
}

static std::string shortId(const std::string& id) { return id.substr(0, 8); }

static std::string joined(const Json& tags)
{
    std::string out;
    for (const Json& t : tags.items()) out += (out.empty() ? "" : ", ") + t.asString();
    return out;
}

/** The ids the musicker meant: a whole id, a file name, or the start of exactly one id. Prints what it can't find. */
static bool resolve(const std::vector<std::string>& wanted, std::vector<std::string>& ids, bool includeTrash = true)
{
    const std::vector<lib::CurrentItem> all = lib::currentItems();
    bool ok = true;
    for (const std::string& w : wanted)
    {
        std::vector<std::string> hits;
        for (const auto& c : all)
        {
            if (lib::isRemoved(c.item) || (! includeTrash && lib::isTrashed(c.item))) continue;
            const std::string id = c.item.text("id");
            if (id == w || c.file == w) { hits = { id }; break; }
            if (id.compare(0, w.size(), w) == 0) hits.push_back(id);
        }
        if (hits.size() == 1) ids.push_back(hits[0]);
        else
        {
            std::printf(hits.empty() ? "No item is %s.\n" : "More than one item starts with %s: give more of its id.\n", w.c_str());
            ok = false;
        }
    }
    return ok && ! ids.empty();
}

static int summary()
{
    std::printf("Library: %s\nTakes:   %s\n", lib::libraryDir().string().c_str(), lib::takesDir().string().c_str());
    const auto mirror = lib::activeMirror();
    if (! mirror.empty()) std::printf("In step with: %s\n", mirror.string().c_str());
    int shown = 0, trashed = 0;
    for (const auto& c : lib::currentItems())
    {
        if (lib::isShown(c.item)) ++shown;
        else if (lib::isTrashed(c.item)) ++trashed;
    }
    std::printf("%d item%s, %d in the trash.\n", shown, shown == 1 ? "" : "s", trashed);
    return 0;
}

static int list(const std::vector<std::string>& args)
{
    bool trash = false;
    std::string kind, tag, app;
    for (size_t i = 0; i < args.size(); ++i)
    {
        if (args[i] == "--trash") trash = true;
        else if (args[i] == "--kind" && i + 1 < args.size()) kind = args[++i];
        else if (args[i] == "--tag" && i + 1 < args.size()) tag = args[++i];
        else if (args[i] == "--app" && i + 1 < args.size()) app = args[++i];
    }
    int n = 0;
    for (const auto& c : lib::currentItems())
    {
        const Json& it = c.item;
        if (trash ? ! lib::isTrashed(it) : ! lib::isShown(it)) continue;
        if (! kind.empty() && it.text("kind") != kind) continue;
        if (! app.empty() && it.text("app") != app) continue;
        if (! tag.empty())
        {
            bool has = false;
            for (const Json& t : it.get("tags").items()) has = has || lib::foldTag(t.asString()) == lib::foldTag(tag);
            if (! has) continue;
        }
        ++n;
        const int rating = (int) it.number("rating", 0);
        std::printf("%-8s  %-11s %-12s %s%s%s%s\n", shortId(it.text("id")).c_str(), it.text("kind").c_str(), it.text("app").c_str(),
                    it.text("title").c_str(), rating > 0 ? ("  " + std::string((size_t) rating, '*')).c_str() : "",
                    it.get("tags").size() > 0 ? ("  [" + joined(it.get("tags")) + "]").c_str() : "",
                    trash ? ("  (trashed " + it.text("trashedAt").substr(0, 10) + ")").c_str() : "");
    }
    if (n == 0) std::printf(trash ? "The trash is empty.\n" : "Nothing matches.\n");
    else std::printf("%d item%s.\n", n, n == 1 ? "" : "s");
    return 0;
}

static int edit(const Json& change, const std::vector<std::string>& wanted, const char* done)
{
    std::vector<std::string> ids;
    if (! resolve(wanted, ids)) return 1;
    std::string error;
    if (! lib::changeItems(ids, change, kApp, error)) { std::printf("Not changed: %s.\n", error.c_str()); return 1; }
    std::printf("%s %zu item%s.\n", done, ids.size(), ids.size() == 1 ? "" : "s");
    return 0;
}

static int empty(const std::vector<std::string>& args)
{
    bool yes = false;
    std::vector<std::string> wanted, ids;
    for (const std::string& a : args) { if (a == "--yes") yes = true; else wanted.push_back(a); }
    if (! wanted.empty() && ! resolve(wanted, ids)) return 1;
    int n = 0;
    for (const auto& c : lib::currentItems())
        if (lib::isTrashed(c.item) && (ids.empty() || std::find(ids.begin(), ids.end(), c.item.text("id")) != ids.end())) ++n;
    if (n == 0) { std::printf("Nothing in the trash to empty.\n"); return 0; }
    if (! confirm("This removes " + std::to_string(n) + " item" + (n == 1 ? "" : "s") + " for good, on every device the library syncs with; "
                  "take folders go to the system Trash where there is one.", yes))
    { std::printf("Nothing removed.\n"); return 0; }
    const lib::EmptyReport r = lib::emptyTrash(ids, kApp);
    if (! r.ok) { std::printf("Not emptied: %s.\n", r.error.c_str()); return 1; }
    std::printf("%d item%s removed, with %d take folder%s (%d in the system Trash).\n", r.items, r.items == 1 ? "" : "s",
                r.takeFolders, r.takeFolders == 1 ? "" : "s", r.takeFoldersInSystemTrash);
    for (const std::string& k : r.kept) std::printf("Left where it was: %s\n", k.c_str());
    return 0;
}

static int location(const std::vector<std::string>& args, bool home)
{
    lib::MoveReport r;
    if (home) r = lib::moveLibraryHome();
    else
    {
        std::error_code ec;
        const auto target = lib::fs::absolute(args[0], ec);
        r = lib::moveLibraryTo(ec ? lib::fs::path() : target);
    }
    std::printf("%d library items and %d take files copied.\n", r.items, r.takeFiles);
    if (r.differing > 0) std::printf("%d files were already there with other contents and were kept as they were there.\n", r.differing);
    if (! r.ok) { std::printf("Not moved: %s.\n", r.error.c_str()); return 1; }
    std::printf("Done. The old folders are still there, each with a .moved-to note: remove them once you have looked.\n");
    return summary();
}

static int install()
{
    const lib::InstallReport r = lib::installLibrary();
    if (! r.ok) { std::printf("Not installed: %s.\n", r.error.c_str()); return 1; }
    if (r.made.empty()) std::printf("The library was already there.\n");
    for (const std::string& m : r.made) std::printf("Made %s\n", m.c_str());
    return summary();
}

static int uninstall(bool yes)
{
    const auto paths = lib::libraryPaths();
    if (paths.empty()) { std::printf("There is no library here to remove.\n"); return 0; }
    const auto pieces = lib::findPieces();
    if (! pieces.empty())
        std::printf("Note: %zu of the suite's pieces are still installed; they will start a new, empty library the next time they save.\n", pieces.size());
    std::printf("These go to the Trash:\n");
    for (const auto& p : paths) std::printf("  %s\n", p.string().c_str());
    if (! confirm("Nothing is deleted: you can take them back out of the Trash.", yes)) { std::printf("Nothing moved.\n"); return 0; }
    const lib::UninstallReport r = lib::uninstallLibrary();
    for (const std::string& m : r.moved) std::printf("In the Trash: %s\n", m.c_str());
    for (const std::string& l : r.left) std::printf("Left: %s\n", l.c_str());
    if (! r.ok) { std::printf("%s.\n", r.error.c_str()); return 1; }
    return 0;
}

static int pieces(const std::vector<std::string>& args)
{
    const auto all = lib::findPieces();
    if (args.empty())
    {
        if (all.empty()) { std::printf("None of the suite's plugins or apps are installed here (looked in ~/Library/Audio/Plug-Ins, /Library/Audio/Plug-Ins and the Applications folders).\n"); return 0; }
        for (const auto& p : all)
        {
            std::string formats;
            for (const auto& b : p.bundles) formats += (formats.empty() ? "" : ", ") + b.format;
            std::printf("%-22s %s\n", p.name.c_str(), formats.c_str());
            for (const auto& b : p.bundles) std::printf("    %s  (%s)\n", b.path.string().c_str(), b.bundleId.c_str());
        }
        return 0;
    }
    if (args[0] != "remove") { std::printf("mtilt-library pieces [remove [--yes] <name…>]\n"); return 2; }
    bool yes = false;
    std::vector<const lib::Piece*> going;
    for (size_t i = 1; i < args.size(); ++i)
    {
        if (args[i] == "--yes") { yes = true; continue; }
        const lib::Piece* hit = nullptr;
        for (const auto& p : all)
            if (lib::foldTag(p.name) == lib::foldTag(args[i])) hit = &p;
        if (hit == nullptr) { std::printf("No installed piece is called %s (see: mtilt-library pieces).\n", args[i].c_str()); return 1; }
        going.push_back(hit);
    }
    if (going.empty()) { std::printf("Name the pieces to remove.\n"); return 2; }
    std::printf("These go to the Trash:\n");
    for (const auto* p : going)
        for (const auto& b : p->bundles) std::printf("  %s\n", b.path.string().c_str());
    if (! confirm("The library stays (mtilt-library uninstall removes it).", yes)) { std::printf("Nothing moved.\n"); return 0; }
    int failed = 0;
    for (const auto* p : going)
    {
        const lib::UninstallReport r = lib::removePiece(*p);
        for (const std::string& m : r.moved) std::printf("In the Trash: %s\n", m.c_str());
        for (const std::string& l : r.left) std::printf("Left: %s\n", l.c_str());
        if (! r.ok) ++failed;
    }
    std::printf("A host may still list a removed AU until it rescans; logging out and in again also refreshes the list.\n");
    return failed == 0 ? 0 : 1;
}

static int usage()
{
    std::printf("mtilt-library [list | tag | rate | title | trash | restore | empty | move | home | install | uninstall | pieces]\n"
                "See the top of packages/library/native/mtilt-library.cpp, or docs/LIBRARY_SPEC.md §11 and §12.\n");
    return 2;
}

int main(int argc, char** argv)
{
    const std::string what = argc > 1 ? argv[1] : "";
    const std::vector<std::string> args(argv + (argc > 1 ? 2 : 1), argv + argc);
    if (what.empty() || what == "show" || what == "where") return summary();
    if (what == "list") return list(args);
    if (what == "tag" && ! args.empty())
    {
        std::vector<std::string> add, drop, items;
        for (const std::string& a : args)
        {
            if (a.size() > 1 && a[0] == '+') add.push_back(a.substr(1));
            else if (a.size() > 1 && a[0] == '-' && a[1] != '-') drop.push_back(a.substr(1));
            else items.push_back(a);
        }
        Json c = Json::object();
        if (! add.empty()) c.set("addTags", lib::jsonStrings(add));
        if (! drop.empty()) c.set("removeTags", lib::jsonStrings(drop));
        return edit(c, items, "Tagged");
    }
    if (what == "rate" && args.size() >= 2)
    {
        if (args[0].size() != 1 || args[0][0] < '0' || args[0][0] > '5') { std::printf("A rating is 1 to 5, or 0 to take it away.\n"); return 2; }
        Json c = Json::object();
        c.set("rating", Json::number(args[0][0] - '0'));
        return edit(c, { args.begin() + 1, args.end() }, "Rated");
    }
    if (what == "title" && args.size() == 2)
    {
        Json c = Json::object();
        c.set("title", Json::string(args[0]));
        return edit(c, { args[1] }, "Retitled");
    }
    if ((what == "trash" || what == "restore") && ! args.empty())
    {
        Json c = Json::object();
        c.set("trash", Json::boolean(what == "trash"));
        return edit(c, args, what == "trash" ? "Moved to the trash:" : "Taken out of the trash:");
    }
    if (what == "empty") return empty(args);
    if (what == "move" && args.size() == 1) return location(args, false);
    if (what == "home" && args.empty()) return location(args, true);
    if (what == "install") return install();
    if (what == "uninstall") return uninstall(! args.empty() && args[0] == "--yes");
    if (what == "pieces") return pieces(args);
    return usage();
}
