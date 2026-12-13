/*
 * The suite library's messages, answered the same way by every DPF shell
 * (docs/LIBRARY_SPEC.md §7). The page can't reach the folder, so it asks:
 *
 *   enkerliLibraryList  { kinds?, formats? }  → enkerliLibrary     { dir, items: [summary…] }
 *   enkerliLibraryLoad  { file }              → enkerliLibraryItem { file, text | error }
 *   enkerliLibrarySave  { file, text }        → enkerliLibrarySaved { file, ok, error? }
 *
 * A summary is the item's file, id, kind, format, title, savedAt, and app and
 * facets when it has them, without its payload; newest first. kinds and
 * formats, when given, keep only items of those kinds and formats. A save
 * never replaces a file. The folder rules are SuiteLibrary.hpp's
 * (packages/library/native); this file adds only the JSON, with Json.hpp.
 *
 * Shell is anything with emit(const char* id, const std::string& json).
 * Not for the audio thread: it reads files and allocates.
 */
#ifndef ENKERLI_LIBRARY_MESSAGES_HPP_INCLUDED
#define ENKERLI_LIBRARY_MESSAGES_HPP_INCLUDED

#include "Json.hpp"
#include "../../../packages/library/native/SuiteLibrary.hpp"

#include <algorithm>
#include <functional>
#include <string>
#include <vector>

namespace enkerli {
namespace suitelib {

/** Which items a listing keeps; an empty function keeps them all. */
using Keep = std::function<bool(const Json& item)>;

/** The folder's items as the page sees them: { dir, items }, newest first. */
inline std::string listingJson(const Keep& keep = Keep())
{
    struct Entry { std::string savedAt; Json summary; };
    std::vector<Entry> entries;
    for (const std::string& file : listItemFiles())
    {
        std::string text, error;
        if (! readItem(file, text, error))
            continue;
        bool ok = false;
        const Json item = Json::parse(text.data(), text.size(), &ok);
        if (! ok || item.text("envelope") != "enkerli-library-item")
            continue;
        if (keep && ! keep(item))
            continue;
        Json e = Json::object();
        e.set("file", Json::string(file));
        e.set("id", Json::string(item.text("id")));
        e.set("kind", Json::string(item.text("kind")));
        e.set("format", Json::string(item.text("format")));
        e.set("title", Json::string(item.text("title", file)));
        e.set("savedAt", Json::string(item.text("savedAt")));
        if (item.get("app").isString()) e.set("app", item.get("app"));
        if (item.get("facets").isObject()) e.set("facets", item.get("facets"));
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

/** Answers enkerliLibraryList, enkerliLibraryLoad and enkerliLibrarySave; false for any other id. */
template <typename Shell>
bool handleLibraryMessage(const std::string& id, const Json& p, Shell& shell)
{
    if (id == "enkerliLibraryList") { shell.emit("enkerliLibrary", listingJson(keepFromRequest(p))); return true; }
    if (id == "enkerliLibraryLoad") { shell.emit("enkerliLibraryItem", loadJson(p.text("file"))); return true; }
    if (id == "enkerliLibrarySave") { shell.emit("enkerliLibrarySaved", saveJson(p.text("file"), p.text("text"))); return true; }
    return false;
}

} // namespace suitelib
} // namespace enkerli

#endif
