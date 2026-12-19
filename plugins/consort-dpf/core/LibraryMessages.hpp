/*
 * The suite library's messages, answered the same way by every DPF shell
 * (docs/LIBRARY_SPEC.md §7 and §11). The page can't reach the folder, so it asks:
 *
 *   enkerliLibraryList       { kinds?, formats?, trash? }   → enkerliLibrary      { dir, items: [summary…] }
 *   enkerliLibraryLoad       { file }                       → enkerliLibraryItem  { file, text | error }
 *   enkerliLibrarySave       { file, text }                 → enkerliLibrarySaved { file, ok, error? }
 *   enkerliLibraryChange     { items, title?, rating?,      → enkerliLibraryChanged { ok, items, file?, error? }
 *                              addTags?, removeTags?,
 *                              facets?, trash? }
 *   enkerliLibraryEmptyTrash { items? }                     → enkerliLibraryEmptied { ok, items, takeFolders,
 *                                                                                    takeFoldersInSystemTrash, kept, error? }
 *
 * A summary is the item's file, id, kind, format, title, savedAt, and app,
 * facets and tags when it has them, without its payload; newest first. It is
 * the item *as it is now*: its change records applied (SuiteLibraryChanges.hpp),
 * so it can also carry rating, trashed and trashedAt, and changedAt (the time of
 * the last record that named it, which says which of two copies of a rating is newer). kinds and formats, when
 * given, keep only items of those kinds and formats. A listing leaves out what
 * is in the trash; { trash: true } lists only that. Emptied items are never
 * listed.
 *
 * A change names items by id (the envelope's, not a file name) and writes one
 * record for all of them: a bulk edit is one message. The page cannot remove
 * anything with it; only enkerliLibraryEmptyTrash does, and only what is in
 * the trash, so the page asks the musicker before it sends that one. A save
 * never replaces a file. The folder rules are SuiteLibrary.hpp's
 * (packages/library/native); this file adds only the JSON, with Json.hpp.
 *
 * Shell is anything with emit(const char* id, const std::string& json).
 * Not for the audio thread: it reads files and allocates.
 */
#ifndef ENKERLI_LIBRARY_MESSAGES_HPP_INCLUDED
#define ENKERLI_LIBRARY_MESSAGES_HPP_INCLUDED

#include "Json.hpp"
#include "../../../packages/library/native/SuiteLibraryChanges.hpp"

#include <algorithm>
#include <functional>
#include <string>
#include <vector>

namespace enkerli {
namespace suitelib {

/** Which items a listing keeps; an empty function keeps them all. */
using Keep = std::function<bool(const Json& item)>;

/** Which part of the library a listing shows: what is in it, or what is in its trash. */
enum class Shelf { kLibrary, kTrash };

/** The folder's items as the page sees them, as they are now: { dir, items }, newest first. */
inline std::string listingJson(const Keep& keep = Keep(), Shelf shelf = Shelf::kLibrary)
{
    struct Entry { std::string savedAt; Json summary; };
    std::vector<Entry> entries;
    for (CurrentItem& c : currentItems())
    {
        const Json& item = c.item;
        if (shelf == Shelf::kTrash ? ! isTrashed(item) : ! isShown(item))
            continue;
        if (keep && ! keep(item))
            continue;
        Json e = Json::object();
        e.set("file", Json::string(c.file));
        e.set("id", Json::string(item.text("id")));
        e.set("kind", Json::string(item.text("kind")));
        e.set("format", Json::string(item.text("format")));
        e.set("title", Json::string(item.text("title", c.file)));
        e.set("savedAt", Json::string(item.text("savedAt")));
        if (item.get("app").isString()) e.set("app", item.get("app"));
        if (item.get("facets").isObject()) e.set("facets", item.get("facets"));
        if (item.get("tags").isArray()) e.set("tags", item.get("tags"));
        if (item.get("rating").isNumber()) e.set("rating", item.get("rating"));
        if (isTrashed(item)) { e.set("trashed", Json::boolean(true)); e.set("trashedAt", item.get("trashedAt")); }
        if (item.get("changedAt").isString()) e.set("changedAt", item.get("changedAt"));
        entries.push_back({ item.text("savedAt"), std::move(e) });
    }
    std::stable_sort(entries.begin(), entries.end(), [](const Entry& a, const Entry& b) { return a.savedAt > b.savedAt; });
    Json list = Json::array();
    for (Entry& e : entries)
        list.push(std::move(e.summary));
    Json o = Json::object();
    o.set("dir", Json::string(libraryDir().string()));
    o.set("items", std::move(list));
    return o.dump();
}

/** The page's kinds and formats as a Keep: an item passes when it is one of each list given. */
inline Keep keepFromRequest(const Json& p)
{
    const auto strings = [](const Json& a) {
        std::vector<std::string> out;
        for (const Json& s : a.items())
            if (s.isString()) out.push_back(s.asString());
        return out;
    };
    const std::vector<std::string> kinds = strings(p.get("kinds")), formats = strings(p.get("formats"));
    if (kinds.empty() && formats.empty())
        return Keep();
    return [kinds, formats](const Json& item) {
        const auto in = [](const std::vector<std::string>& v, const std::string& s) { return v.empty() || std::find(v.begin(), v.end(), s) != v.end(); };
        return in(kinds, item.text("kind")) && in(formats, item.text("format"));
    };
}

/** { file, text } or { file, error }. */
inline std::string loadJson(const std::string& file)
{
    std::string text, error;
    Json o = Json::object();
    o.set("file", Json::string(file));
    if (readItem(file, text, error)) o.set("text", Json::string(text));
    else o.set("error", Json::string(error));
    return o.dump();
}

/** Writes a new item; { file, ok, error? }. */
inline std::string saveJson(const std::string& file, const std::string& text, bool* saved = nullptr)
{
    std::string error;
    const bool ok = writeNewItem(file, text, error);
    if (saved != nullptr) *saved = ok;
    Json o = Json::object();
    o.set("file", Json::string(file));
    o.set("ok", Json::boolean(ok));
    if (! ok) o.set("error", Json::string(error));
    return o.dump();
}

/**
 * Writes one change record for the items the page names; { ok, items, file?, error? }.
 * The page's app id goes in the record as who made the change ("page" when it sends none).
 */
inline std::string changeJson(const Json& p)
{
    std::string error, file;
    const std::vector<std::string> ids = stringsOf(p.get("items"));
    Json edit = Json::object();
    for (const char* k : { "title", "rating", "addTags", "removeTags", "facets", "trash" })
        if (p.has(k)) edit.set(k, p.get(k));
    const std::string app = p.text("app", "page");
    const bool ok = ! p.has("remove") && changeItems(ids, edit, app, error, &file);
    if (p.has("remove")) error = "only emptying the trash removes items";
    Json o = Json::object();
    o.set("ok", Json::boolean(ok));
    o.set("items", jsonStrings(ids));
    if (ok) o.set("file", Json::string(file));
    else o.set("error", Json::string(error));
    return o.dump();
}

/** Empties the trash (all of it, or the items named that are in it); what was removed and what was kept. */
inline std::string emptyTrashJson(const Json& p)
{
    const EmptyReport r = emptyTrash(stringsOf(p.get("items")), p.text("app", "page"));
    Json o = Json::object();
    o.set("ok", Json::boolean(r.ok));
    o.set("items", Json::number(r.items));
    o.set("takeFolders", Json::number(r.takeFolders));
    o.set("takeFoldersInSystemTrash", Json::number(r.takeFoldersInSystemTrash));
    o.set("kept", jsonStrings(r.kept));
    if (! r.ok) o.set("error", Json::string(r.error));
    return o.dump();
}

/** Answers the enkerliLibrary* messages; false for any other id. */
template <typename Shell>
bool handleLibraryMessage(const std::string& id, const Json& p, Shell& shell)
{
    if (id == "enkerliLibraryList")
    {
        shell.emit("enkerliLibrary", listingJson(keepFromRequest(p), p.flag("trash", false) ? Shelf::kTrash : Shelf::kLibrary));
        return true;
    }
    if (id == "enkerliLibraryLoad") { shell.emit("enkerliLibraryItem", loadJson(p.text("file"))); return true; }
    if (id == "enkerliLibrarySave") { shell.emit("enkerliLibrarySaved", saveJson(p.text("file"), p.text("text"))); return true; }
    if (id == "enkerliLibraryChange") { shell.emit("enkerliLibraryChanged", changeJson(p)); return true; }
    if (id == "enkerliLibraryEmptyTrash") { shell.emit("enkerliLibraryEmptied", emptyTrashJson(p)); return true; }
    return false;
}

} // namespace suitelib
} // namespace enkerli

#endif
