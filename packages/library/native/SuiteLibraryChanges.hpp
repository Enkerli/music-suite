/*
 * Managing the suite library without rewriting it (docs/LIBRARY_SPEC.md §11):
 * edits, the trash, and emptying it, as change records.
 *
 * SuiteLibrary.hpp never replaces an item, and that rule is load-bearing: two
 * plugins can save at once, and two devices sync through a plain folder by
 * copying what the other lacks. So a retitle, a bulk tag edit, a rating or a
 * move to the trash writes a new small file of its own in the library's
 * changes/ folder, and what an item looks like now is its envelope with every
 * record that names it applied, oldest first. The TypeScript twin is
 * packages/library/src/changes.ts; both are checked against
 * changes-vectors.json beside this file.
 *
 *   Library/items/     the items, as before, never replaced
 *   Library/changes/   one file per change: 20261219T130512345Z-a1b2c3d4.json
 *
 * The changes/ folder mirrors with the items (iCloud, or
 * ENKERLI_LIBRARY_MIRROR_DIR), the same add-only copy both ways, so an edit made
 * on the iPad reaches the Mac and the two agree once both have every record.
 *
 * Emptying the trash is the one act that loses anything. It writes a record
 * with "remove": true first, then deletes the item's file here and in the
 * mirror, and a take's folder with it (to the system Trash on a Mac or on
 * Linux, where there is one). The record stays, so a copy that comes back from
 * a device that was offline is deleted again by the next listing ("the sweep")
 * instead of reappearing.
 *
 * Where the C++ and the TypeScript can differ: tags are compared with case
 * and accents folded. The TypeScript folds every script (toLowerCase, NFKD);
 * this folds ASCII, the Latin-1 letters and Œ (enough for English and French,
 * the suite's two languages) and compares anything else as written.
 *
 * Needs SuiteLibrary.hpp and a Json with members() and remove(): a Json.hpp
 * beside this file (the copy a JUCE plugin repo carries), else the DPF
 * shells' one, unless one was included before this file.
 * Not for the audio thread: it reads and writes files.
 */
#ifndef ENKERLI_SUITE_LIBRARY_CHANGES_HPP_INCLUDED
#define ENKERLI_SUITE_LIBRARY_CHANGES_HPP_INCLUDED

#include "SuiteLibrary.hpp"
#ifndef ENKERLI_JSON_HPP_INCLUDED
 #if __has_include("Json.hpp")
  #include "Json.hpp"   // a JUCE plugin repo's copy, beside this file in its Source/
 #else
  #include "../../../plugins/consort-dpf/core/Json.hpp"
 #endif
#endif

#include <cctype>
#include <chrono>
#include <cstdint>
#include <ctime>
#include <map>
#include <random>
#include <set>

namespace enkerli {
namespace suitelib {

inline const char* changeFormat() { return "enkerli-library-change"; }

/* ---------------------------------------------------------------------------
 * Tags, tidied and compared the Take Player's way (take-library.mjs).
 */

/** Appends the UTF-8 for one code point. */
inline void appendUtf8(std::string& out, uint32_t cp)
{
    if (cp < 0x80) out += (char) cp;
    else if (cp < 0x800) { out += (char) (0xC0 | (cp >> 6)); out += (char) (0x80 | (cp & 0x3F)); }
    else if (cp < 0x10000) { out += (char) (0xE0 | (cp >> 12)); out += (char) (0x80 | ((cp >> 6) & 0x3F)); out += (char) (0x80 | (cp & 0x3F)); }
    else { out += (char) (0xF0 | (cp >> 18)); out += (char) (0x80 | ((cp >> 12) & 0x3F)); out += (char) (0x80 | ((cp >> 6) & 0x3F)); out += (char) (0x80 | (cp & 0x3F)); }
}

/** The code points of a UTF-8 string; a broken byte reads as U+FFFD. */
inline std::vector<uint32_t> codePoints(const std::string& s)
{
    std::vector<uint32_t> out;
    for (size_t i = 0; i < s.size();)
    {
        const unsigned char c = (unsigned char) s[i];
        const int n = c < 0x80 ? 1 : (c >> 5) == 6 ? 2 : (c >> 4) == 14 ? 3 : (c >> 3) == 30 ? 4 : 0;
        if (n == 0 || i + n > s.size()) { out.push_back(0xFFFD); ++i; continue; }
        uint32_t cp = n == 1 ? c : n == 2 ? (c & 0x1F) : n == 3 ? (c & 0x0F) : (c & 0x07);
        for (int k = 1; k < n; ++k) cp = (cp << 6) | ((unsigned char) s[i + k] & 0x3F);
        out.push_back(cp);
        i += n;
    }
    return out;
}

/**
 * A tag folded for comparing: lower case, Latin-1 accents taken off, ♭ and ♯
 * as b and #. "Été" and "ete" are the same tag; so are "B♭ blues" and "bb blues".
 */
inline std::string foldTag(const std::string& s)
{
    // U+00C0..U+00FF as JavaScript's toLowerCase().normalize("NFKD") minus accents leaves them:
    // the accented letters lose their accent; Æ Ð Ø Þ only go to lower case (NFKD keeps æ ð ø þ ß whole);
    // nullptr for × and ÷, kept as they are.
    static const char* const latin1[64] = {
        "a","a","a","a","a","a","\xC3\xA6","c","e","e","e","e","i","i","i","i",
        "\xC3\xB0","n","o","o","o","o","o",nullptr,"\xC3\xB8","u","u","u","u","y","\xC3\xBE","\xC3\x9F",
        "a","a","a","a","a","a","\xC3\xA6","c","e","e","e","e","i","i","i","i",
        "\xC3\xB0","n","o","o","o","o","o",nullptr,"\xC3\xB8","u","u","u","u","y","\xC3\xBE","y" };
    std::string out;
    for (uint32_t cp : codePoints(s))
    {
        if (cp >= 'A' && cp <= 'Z') out += (char) (cp - 'A' + 'a');
        else if (cp >= 0xC0 && cp <= 0xFF && latin1[cp - 0xC0] != nullptr) out += latin1[cp - 0xC0];
        else if (cp == 0x266D) out += 'b';  // ♭
        else if (cp == 0x266F) out += '#';  // ♯
        else if (cp == 0x0152) out += "\xC5\x93"; // Œ to œ, which NFKD keeps whole
        else if (cp >= 0x0300 && cp <= 0x036F) {} // a combining accent, as NFKD leaves it
        else appendUtf8(out, cp);
    }
    return out;
}

/** Whether a code point is white space, as JavaScript's \s sees the common ones. */
inline bool isSpace(uint32_t cp)
{
    return cp == ' ' || (cp >= 0x09 && cp <= 0x0D) || cp == 0xA0 || cp == 0x2007 || cp == 0x202F || cp == 0x3000
        || (cp >= 0x2000 && cp <= 0x200A) || cp == 0x2028 || cp == 0x2029 || cp == 0xFEFF || cp == 0x1680 || cp == 0x205F;
}

/** One tag tidied: spaces folded, trimmed, no leading "#", 40 UTF-16 units at most (as the pages count). Empty when nothing is left. */
inline std::string tidyTag(const std::string& raw)
{
    std::vector<uint32_t> cps;
    bool space = false;
    for (uint32_t cp : codePoints(raw))
    {
        if (isSpace(cp)) { space = true; continue; }
        if (space && ! cps.empty()) cps.push_back(' ');
        space = false;
        cps.push_back(cp);
    }
    size_t start = 0;
    while (start < cps.size() && cps[start] == '#') ++start;
    while (start < cps.size() && cps[start] == ' ') ++start;
    std::vector<uint32_t> cut;
    int units = 0;
    for (size_t i = start; i < cps.size(); ++i)
    {
        units += cps[i] >= 0x10000 ? 2 : 1;
        if (units > 40) break;
        cut.push_back(cps[i]);
    }
    while (! cut.empty() && cut.back() == ' ') cut.pop_back();
    std::string out;
    for (uint32_t cp : cut) appendUtf8(out, cp);
    return out;
}

/** Tags tidied, none twice (whatever the case or accents), first spelling kept. */
inline std::vector<std::string> tidyTags(const std::vector<std::string>& list)
{
    std::vector<std::string> out;
    std::set<std::string> seen;
    for (const std::string& raw : list)
    {
        const std::string t = tidyTag(raw);
        if (! t.empty() && seen.insert(foldTag(t)).second)
            out.push_back(t);
    }
    return out;
}

inline std::vector<std::string> stringsOf(const Json& a)
{
    std::vector<std::string> out;
    for (const Json& s : a.items())
        if (s.isString()) out.push_back(s.asString());
    return out;
}

inline Json jsonStrings(const std::vector<std::string>& v)
{
    Json a = Json::array();
    for (const std::string& s : v) a.push(Json::string(s));
    return a;
}

/* ---------------------------------------------------------------------------
 * Records: checking, naming, making.
 */

/** "2026-12-19T13:05:12Z" or with a fraction: an ISO 8601 time in UTC. Fills the digits of the name when asked. */
inline bool isUtcTime(const std::string& at, std::string* stamp = nullptr)
{
    // yyyy-mm-ddThh:mm:ss[.f+]Z
    static const char* const shape = "dddd-dd-ddTdd:dd:dd";
    if (at.size() < 20) return false;
    for (size_t i = 0; i < 19; ++i)
    {
        const char want = shape[i], c = at[i];
        if (want == 'd' ? ! (c >= '0' && c <= '9') : c != want) return false;
    }
    size_t i = 19;
    std::string ms;
    if (at[i] == '.')
    {
        ++i;
        const size_t from = i;
        while (i < at.size() && at[i] >= '0' && at[i] <= '9') ++i;
        if (i == from) return false;
        ms = at.substr(from, std::min<size_t>(3, i - from));
    }
    if (i + 1 != at.size() || at[i] != 'Z') return false;
    if (stamp != nullptr)
    {
        while (ms.size() < 3) ms += '0';
        *stamp = at.substr(0, 4) + at.substr(5, 2) + at.substr(8, 2) + "T" + at.substr(11, 2) + at.substr(14, 2) + at.substr(17, 2) + ms + "Z";
    }
    return true;
}

/** What is wrong with a value that claims to be a change record; empty when nothing is. Same rules as changes.ts. */
inline std::vector<std::string> changeProblems(const Json& c)
{
    std::vector<std::string> p;
    if (! c.isObject()) return { "not an object" };
    if (c.text("format") != changeFormat()) p.push_back("format is not enkerli-library-change");
    if (! c.get("formatVersion").isNumber() || c.number("formatVersion", 0) != 1) p.push_back("formatVersion is not 1");
    if (! isUtcTime(c.text("at"))) p.push_back("at is not an ISO 8601 UTC time");
    if (c.text("app").empty()) p.push_back("app is missing");
    const Json& items = c.get("items");
    bool idsOk = items.isArray() && items.size() > 0;
    for (const Json& i : items.items()) idsOk = idsOk && i.isString() && ! i.asString().empty();
    if (! idsOk) p.push_back("items is not a list of ids");
    if (c.has("title") && (! c.get("title").isString() || tidyTag(c.text("title")).empty())) p.push_back("title is empty");
    if (c.has("rating"))
    {
        const Json& r = c.get("rating");
        const double v = r.asNumber(-1);
        if (! r.isNumber() || v != (double) (int) v || v < 0 || v > 5) p.push_back("rating is not 0 to 5");
    }
    for (const char* k : { "addTags", "removeTags" })
        if (c.has(k))
        {
            bool ok = c.get(k).isArray();
            for (const Json& t : c.get(k).items()) ok = ok && t.isString();
            if (! ok) p.push_back(std::string(k) + " is not a list of tags");
        }
    if (c.has("facets"))
    {
        if (! c.get("facets").isObject()) p.push_back("facets is not an object");
        for (const auto& m : c.get("facets").members())
        {
            const Json& v = m.second;
            if (! (v.isNull() || v.isString() || v.isNumber() || v.isBool())) p.push_back("facet " + m.first + " is not a plain value");
            if (m.first == "localOnly" && ! (v.isBool() && v.asBool())) p.push_back("localOnly can be set and not taken away");
        }
    }
    if (c.has("trash") && ! c.get("trash").isBool()) p.push_back("trash is not true or false");
    if (c.has("remove") && ! (c.get("remove").isBool() && c.get("remove").asBool())) p.push_back("remove is only ever true");
    bool says = false;
    for (const char* k : { "title", "rating", "addTags", "removeTags", "facets", "trash", "remove" }) says = says || c.has(k);
    if (! says) p.push_back("it changes nothing");
    return p;
}

inline bool isChange(const Json& c) { return changeProblems(c).empty(); }

/**
 * Now, as ISO 8601 in UTC with milliseconds, and never the same time twice in
 * one process: a trash then a restore made inside one millisecond (a script,
 * a test, a quick double tap) would otherwise tie, and a tie is decided by the
 * records' random names, so the restore could apply first. Each time is at
 * least a millisecond after the one before.
 */
inline std::string changeTimeNow()
{
    using namespace std::chrono;
    static std::mutex lock;
    static long long last = 0;
    long long ms = duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count();
    {
        const std::lock_guard<std::mutex> hold(lock);
        if (ms <= last) ms = last + 1;
        last = ms;
    }
    const std::time_t secs = (std::time_t) (ms / 1000);
    std::tm tm {};
#if defined(_WIN32)
    gmtime_s(&tm, &secs);
#else
    gmtime_r(&secs, &tm);
#endif
    char buf[96];
    std::snprintf(buf, sizeof buf, "%04d-%02d-%02dT%02d:%02d:%02d.%03dZ",
                  tm.tm_year + 1900, tm.tm_mon + 1, tm.tm_mday, tm.tm_hour, tm.tm_min, tm.tm_sec, (int) (ms % 1000));
    return buf;
}

inline std::string randomHex8()
{
    static std::mutex lock;
    static std::mt19937 gen { std::random_device {}() };
    const std::lock_guard<std::mutex> hold(lock);
    char buf[9];
    std::snprintf(buf, sizeof buf, "%08x", (unsigned) gen());
    return buf;
}

/** "20261219T130512345Z-a1b2c3d4.json": the record's time, then eight random hex digits. Empty when `at` isn't a UTC time. */
inline std::string changeFileName(const std::string& at, const std::string& random = randomHex8())
{
    std::string stamp;
    return isUtcTime(at, &stamp) ? stamp + "-" + random + ".json" : std::string();
}

/**
 * A change record for these items, from an edit: any of title, rating,
 * addTags, removeTags, facets, trash. Tags are tidied, ids repeated once.
 * `remove` is taken only with `allowRemove` (emptying the trash). Null, with
 * `error` set, when what is left isn't a valid record.
 */
inline Json makeChange(const std::vector<std::string>& ids, const Json& edit, const std::string& app,
                       std::string& error, bool allowRemove = false, const std::string& at = changeTimeNow())
{
    Json c = Json::object();
    c.set("format", Json::string(changeFormat()));
    c.set("formatVersion", Json::number(1));
    c.set("at", Json::string(at));
    c.set("app", Json::string(app));
    std::vector<std::string> unique;
    for (const std::string& id : ids)
        if (std::find(unique.begin(), unique.end(), id) == unique.end()) unique.push_back(id);
    c.set("items", jsonStrings(unique));
    if (edit.has("title")) c.set("title", edit.get("title").isString() ? Json::string(tidyTag(edit.text("title"))) : edit.get("title"));
    if (edit.has("rating")) c.set("rating", edit.get("rating"));
    for (const char* k : { "addTags", "removeTags" })
        if (edit.has(k)) c.set(k, edit.get(k).isArray() ? jsonStrings(tidyTags(stringsOf(edit.get(k)))) : edit.get(k));
    if (edit.has("facets")) c.set("facets", edit.get("facets"));
    if (edit.has("trash")) c.set("trash", edit.get("trash"));
    if (edit.has("remove"))
    {
        if (! allowRemove) { error = "only emptying the trash removes items"; return Json(); }
        c.set("remove", edit.get("remove"));
    }
    const std::vector<std::string> problems = changeProblems(c);
    if (! problems.empty())
    {
        error.clear();
        for (const std::string& s : problems) error += (error.empty() ? "" : "; ") + s;
        return Json();
    }
    return c;
}

/* ---------------------------------------------------------------------------
 * Applying records to items.
 */

struct StampedChange
{
    std::string file;
    Json change;
};

/** By time, then by file name, which decides only between equal times. */
inline void orderChanges(std::vector<StampedChange>& list)
{
    std::stable_sort(list.begin(), list.end(), [](const StampedChange& a, const StampedChange& b) {
        const std::string ta = a.change.text("at"), tb = b.change.text("at");
        return ta != tb ? ta < tb : a.file < b.file;
    });
}

/**
 * An item as it is now: its envelope with every valid record that names it
 * applied, in order. Adds what records say beyond the envelope: rating (1-5),
 * trashed and trashedAt, removed, changedAt. Same rules as applyToItem in
 * changes.ts.
 */
inline Json applyToItem(const Json& item, const std::vector<StampedChange>& ordered)
{
    Json out = item;
    const std::string id = item.text("id");
    bool removed = false;
    for (const StampedChange& s : ordered)
    {
        const Json& c = s.change;
        bool names = false;
        for (const Json& i : c.get("items").items()) names = names || i.asString() == id;
        if (! names || ! isChange(c))
            continue;
        out.set("changedAt", Json::string(c.text("at")));
        if (removed) continue; // nothing brings an emptied item back
        if (c.has("title")) out.set("title", Json::string(tidyTag(c.text("title"))));
        if (c.has("rating"))
        {
            const int r = (int) c.number("rating", 0);
            if (r > 0) out.set("rating", Json::number(r)); else out.remove("rating");
        }
        const std::vector<std::string> add = stringsOf(c.get("addTags")), drop = stringsOf(c.get("removeTags"));
        if (! add.empty() || ! drop.empty())
        {
            std::set<std::string> dropped;
            for (const std::string& t : drop) dropped.insert(foldTag(t));
            std::vector<std::string> tags;
            for (const std::string& t : stringsOf(out.get("tags")))
                if (dropped.count(foldTag(t)) == 0) tags.push_back(t);
            tags.insert(tags.end(), add.begin(), add.end());
            out.set("tags", jsonStrings(tidyTags(tags)));
        }
        if (c.get("facets").isObject())
        {
            Json f = out.get("facets").isObject() ? out.get("facets") : Json::object();
            for (const auto& m : c.get("facets").members())
            {
                if (m.first == "localOnly" && ! m.second.asBool()) continue; // private stays private
                if (m.second.isNull()) f.remove(m.first); else f.set(m.first, m.second);
            }
            out.set("facets", f);
        }
        if (c.get("trash").isBool())
        {
            if (c.get("trash").asBool()) { out.set("trashed", Json::boolean(true)); out.set("trashedAt", Json::string(c.text("at"))); }
            else { out.remove("trashed"); out.remove("trashedAt"); }
        }
        if (c.flag("remove", false)) { removed = true; out.set("removed", Json::boolean(true)); }
    }
    return out;
}

inline bool isTrashed(const Json& current) { return current.flag("trashed", false) && ! current.flag("removed", false); }
inline bool isRemoved(const Json& current) { return current.flag("removed", false); }
inline bool isShown(const Json& current) { return ! current.flag("trashed", false) && ! isRemoved(current); }

/* ---------------------------------------------------------------------------
 * The changes/ folder.
 */

inline fs::path changesDir() { const fs::path d = libraryDir(); return d.empty() ? d : d / "changes"; }

/** Whether this device mirrors (a mirror folder, and no .no-mirror in the library folder). */
inline fs::path activeMirror()
{
    const fs::path mirror = mirrorDir(), dir = libraryDir();
    std::error_code ec;
    if (mirror.empty() || dir.empty() || fs::exists(dir / ".no-mirror", ec))
        return {};
    return mirror;
}

/** Brings changes/ in step with the mirror's, both ways, adding only. Returns how many records it copied. */
inline int mirrorChangesNow()
{
    const fs::path mirror = activeMirror();
    if (mirror.empty())
        return 0;
    const int in = copyNewItemsInto(mirror / "changes", changesDir());
    return in + copyNewItemsInto(changesDir(), mirror / "changes");
}

/** Every valid record in changes/, in the order they apply (after mirroring). A record that isn't valid is left out. */
inline std::vector<StampedChange> readChanges()
{
    mirrorChangesNow();
    std::vector<StampedChange> out;
    const fs::path dir = changesDir();
    std::error_code ec;
    if (dir.empty() || ! fs::is_directory(dir, ec))
        return out;
    for (fs::directory_iterator it(dir, ec), end; ! ec && it != end; it.increment(ec))
    {
        const std::string name = it->path().filename().string();
        std::error_code fileEc;
        std::string text;
        if (! safeFileName(name) || ! it->is_regular_file(fileEc) || ! readWholeFile(it->path(), text))
            continue;
        bool ok = false;
        Json c = Json::parse(text, &ok);
        if (ok && isChange(c))
            out.push_back({ name, std::move(c) });
    }
    orderChanges(out);
    return out;
}

/** Writes a record as a new file in changes/ and mirrors it. Never replaces a file. `file` gets its name. */
inline bool writeChange(const Json& change, std::string& error, std::string* file = nullptr)
{
    const std::vector<std::string> problems = changeProblems(change);
    if (! problems.empty()) { error = problems.front(); return false; }
    const std::string name = changeFileName(change.text("at"));
    if (! writeNewItemIn(changesDir(), name, change.dump() + "\n", error))
        return false;
    if (file != nullptr) *file = name;
    mirrorChangesNow();
    return true;
}

/** Makes and writes a record in one step; false with `error` when the edit isn't a valid change. */
inline bool changeItems(const std::vector<std::string>& ids, const Json& edit, const std::string& app,
                        std::string& error, std::string* file = nullptr)
{
    const Json c = makeChange(ids, edit, app, error);
    return ! c.isNull() && writeChange(c, error, file);
}

inline bool trashItems(const std::vector<std::string>& ids, const std::string& app, std::string& error)
{
    Json edit = Json::object();
    edit.set("trash", Json::boolean(true));
    return changeItems(ids, edit, app, error);
}

inline bool restoreItems(const std::vector<std::string>& ids, const std::string& app, std::string& error)
{
    Json edit = Json::object();
    edit.set("trash", Json::boolean(false));
    return changeItems(ids, edit, app, error);
}

/* ---------------------------------------------------------------------------
 * The library as it is now, and the sweep.
 */

struct CurrentItem
{
    std::string file; // in items/
    Json item;        // the envelope with its changes applied
};

/** Deletes an emptied item's file here and in the mirror. A missing file is fine: it is already gone. */
inline void sweepItemFile(const std::string& file)
{
    if (! safeFileName(file)) return;
    std::error_code ec;
    fs::remove(itemsDir() / file, ec);
    const fs::path mirror = activeMirror();
    if (! mirror.empty() && ! isOnlyInTheCloud(mirror / "items" / file))
        fs::remove(mirror / "items" / file, ec);
}

/**
 * Every item in the library as it is now, emptied ones included (marked
 * "removed"), in file-name order. With `sweep`, the files of emptied items
 * that came back (from a mirror, or a device that was offline) are deleted
 * again, here and in the mirror.
 */
inline std::vector<CurrentItem> currentItems(bool sweep = true)
{
    const std::vector<StampedChange> changes = readChanges();
    std::vector<CurrentItem> out;
    for (const std::string& file : listItemFiles())
    {
        std::string text, error;
        if (! readItem(file, text, error))
            continue;
        bool ok = false;
        const Json item = Json::parse(text, &ok);
        if (! ok || item.text("envelope") != "enkerli-library-item")
            continue;
        CurrentItem c { file, changes.empty() ? item : applyToItem(item, changes) };
        if (sweep && isRemoved(c.item))
            sweepItemFile(file);
        out.push_back(std::move(c));
    }
    return out;
}

/* ---------------------------------------------------------------------------
 * Emptying the trash.
 */

/**
 * The system's trash, where there is one the suite can reach: ~/.Trash on a
 * Mac, the freedesktop.org trash on Linux. Moves `path` there and returns
 * true; false (and nothing moved) when there is none, or it is on another
 * drive (a rename can't cross drives, and copying a whole take to delete it
 * is not worth the risk of a half-copied one).
 */
inline bool moveToSystemTrash(const fs::path& path, std::string& error)
{
    std::error_code ec;
    const std::string home = env("HOME");
#if defined(__APPLE__) && ! TARGET_OS_IPHONE
    if (home.empty()) { error = "no home folder"; return false; }
    const fs::path trash = fs::path(home) / ".Trash";
    if (! fs::is_directory(trash, ec)) { error = "no Trash folder at " + trash.string(); return false; }
    fs::path target = trash / path.filename();
    for (int n = 2; fs::exists(target, ec) && n < 1000; ++n)
        target = trash / (path.filename().string() + " " + std::to_string(n));
    fs::rename(path, target, ec);
    if (ec) { error = "couldn't move " + path.string() + " to the Trash: " + ec.message(); return false; }
    return true;
#elif defined(__linux__)
    const std::string xdg = env("XDG_DATA_HOME");
    if (xdg.empty() && home.empty()) { error = "no home folder"; return false; }
    const fs::path trash = (xdg.empty() ? fs::path(home) / ".local" / "share" : fs::path(xdg)) / "Trash";
    fs::create_directories(trash / "files", ec);
    fs::create_directories(trash / "info", ec);
    if (! fs::is_directory(trash / "files", ec) || ! fs::is_directory(trash / "info", ec)) { error = "no trash folder"; return false; }
    std::string name = path.filename().string();
    for (int n = 2; (fs::exists(trash / "files" / name, ec) || fs::exists(trash / "info" / (name + ".trashinfo"), ec)) && n < 1000; ++n)
        name = path.filename().string() + " " + std::to_string(n);
    // The .trashinfo first, as the freedesktop.org spec asks, so a crash can't leave a file nobody can put back.
    const std::string at = changeTimeNow().substr(0, 19);
    std::string encoded; // the original path, percent-encoded where it must be
    for (unsigned char ch : fs::absolute(path, ec).string())
    {
        if (std::isalnum(ch) || std::strchr("/-_.~", ch) != nullptr) encoded += (char) ch;
        else { char b[4]; std::snprintf(b, sizeof b, "%%%02X", ch); encoded += b; }
    }
    if (! writeFileWhole(trash / "info" / (name + ".trashinfo"), "[Trash Info]\nPath=" + encoded + "\nDeletionDate=" + at + "\n"))
    { error = "couldn't write to the trash"; return false; }
    fs::rename(path, trash / "files" / name, ec);
    if (ec)
    {
        fs::remove(trash / "info" / (name + ".trashinfo"), ec);
        error = "couldn't move " + path.string() + " to the trash";
        return false;
    }
    return true;
#else
    (void) path; (void) home;
    error = "no system trash here";
    return false;
#endif
}

/**
 * Whether a folder is a take folder this may remove: it holds a take.json and
 * sits inside a folder named Takes, at most two levels up
 * (Takes/<Piece>/<take> for the suite, Takes/<take> for Vane's own), or inside
 * takesDir(). Anything else is left where it is and named in the report, so a
 * wrong path in an item can never delete a folder that isn't a take.
 */
inline bool isRemovableTakeFolder(const fs::path& folder)
{
    std::error_code ec;
    if (folder.empty() || fs::is_symlink(folder, ec) || ! fs::is_directory(folder, ec)
        || ! fs::is_regular_file(folder / "take.json", ec))
        return false;
    const fs::path takes = takesDir();
    if (! takes.empty() && isWithin(folder, takes) && folder.lexically_normal() != takes.lexically_normal())
        return true;
    const fs::path up1 = folder.parent_path(), up2 = up1.parent_path();
    return up1.filename() == "Takes" || up2.filename() == "Takes";
}

struct EmptyReport
{
    bool ok = false;
    std::string error;
    int items = 0;                     // emptied from the trash
    int takeFolders = 0;               // take folders removed with them
    int takeFoldersInSystemTrash = 0;  // of those, how many went to the system's trash (the rest were deleted)
    std::vector<std::string> kept;     // take folders left where they were, and why
};

/**
 * Empties the trash: every item in it, or only those of `ids` that are in it.
 * Writes the record first (so an item whose file can't be deleted now stays
 * gone from every listing, and is swept later), then deletes the items' files
 * here and in the mirror, and removes their take folders: to the system trash
 * where there is one, else for good. This cannot be undone from the library;
 * a page asks the musicker first.
 */
inline EmptyReport emptyTrash(const std::vector<std::string>& ids, const std::string& app)
{
    EmptyReport r;
    std::vector<CurrentItem> going;
    for (CurrentItem& c : currentItems(false))
        if (isTrashed(c.item) && (ids.empty() || std::find(ids.begin(), ids.end(), c.item.text("id")) != ids.end()))
            going.push_back(std::move(c));
    if (going.empty()) { r.ok = true; return r; }

    std::vector<std::string> goingIds;
    for (const CurrentItem& c : going) goingIds.push_back(c.item.text("id"));
    Json edit = Json::object();
    edit.set("remove", Json::boolean(true));
    const Json record = makeChange(goingIds, edit, app, r.error, true);
    if (record.isNull() || ! writeChange(record, r.error))
        return r;

    for (const CurrentItem& c : going)
    {
        ++r.items;
        const std::string given = c.item.get("payload").text("folder");
        if (! given.empty())
        {
            const fs::path folder = findTakeFolder(given);
            std::error_code ec;
            if (folder.empty())
                {} // its files are already gone, or on a drive that isn't here: nothing to remove
            else if (! isRemovableTakeFolder(folder))
                r.kept.push_back(folder.string() + " (not inside a Takes folder, or no take.json in it)");
            else
            {
                std::string why;
                if (moveToSystemTrash(folder, why)) { ++r.takeFolders; ++r.takeFoldersInSystemTrash; }
                else if (fs::remove_all(folder, ec) != static_cast<std::uintmax_t>(-1) && ! ec) ++r.takeFolders;
                else r.kept.push_back(folder.string() + " (" + (ec ? ec.message() : why) + ")");
            }
        }
        sweepItemFile(c.file);
    }
    r.ok = true;
    return r;
}

} // namespace suitelib
} // namespace enkerli

#endif
