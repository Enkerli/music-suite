#pragma once
/*
 * The suite library's messages, for JUCE plugins.
 *
 * SuiteLibrary.hpp (beside this file) finds the shared folder and reads and
 * writes its files, and SuiteLibraryChanges.hpp keeps the edits made to it;
 * this file turns those into the messages every page of the suite uses
 * (docs/LIBRARY_SPEC.md §7 and §11), the same answers the DPF shells give
 * (plugins/consort-dpf/core/LibraryMessages.hpp):
 *
 *   enkerliLibraryList {kinds?, formats?, trash?} -> enkerliLibrary {dir, items}
 *   enkerliLibraryLoad {file}              ->  enkerliLibraryItem {file, text} or {file, error}
 *   enkerliLibrarySave {file, text}        ->  enkerliLibrarySaved {file, ok, error?}
 *   enkerliLibraryChange {items, title?, rating?, addTags?, removeTags?, facets?, trash?}
 *                                          ->  enkerliLibraryChanged {ok, items, file?, error?}
 *   enkerliLibraryEmptyTrash {items?}      ->  enkerliLibraryEmptied {ok, items, takeFolders,
 *                                                takeFoldersInSystemTrash, kept, error?}
 *
 * items are {file, id, kind, format, title, savedAt, app?, facets?, tags?,
 * rating?, trashed?, trashedAt?, changedAt?}, newest first, each item *as it
 * is now*: its envelope with every change record that names it applied. So a
 * take the musicker retitled, tagged or rated in the Take Player shows that
 * way here too, and one they put in the trash is left out ({trash: true}
 * lists only the trash). An emptied item is never listed, and its file is
 * deleted again if a device that was offline brings it back. A save writes
 * one new file and never replaces one that is there; a change writes a small
 * record of its own and never touches the item.
 *
 * This is the one source. Each JUCE plugin repo carries byte-identical copies
 * in Source/: this file, SuiteLibrary.hpp, SuiteLibraryChanges.hpp and Json.hpp
 * (the DPF shells' plugins/consort-dpf/core/Json.hpp, which the changes need).
 * Its processor calls useAppGroup() once, so the iPad app and its AUv3 share
 * the suite's folder. Its editor wires each message it uses to one call,
 * answering with the name in the table: listing(v), load(v),
 * save(v, "<its app>") so a save must be the plugin's own item, and, for a
 * page that edits the library, change(v, "<its app>") and emptyTrash(v, "<its app>").
 * (The wiring is written out in the editor, not here, so that the suite's
 * bridge audit sees which messages each plugin really answers: MIDIcurator's
 * PluginEditor.h is an example.)
 *
 * mtilt-suite's tools/library-copies.test.mjs checks that the copies match.
 * Not for the audio thread: it reads and writes files.
 */
#include <juce_core/juce_core.h>

#include <algorithm>
#include <string>
#include <vector>

#include "SuiteLibrary.hpp"
#include "SuiteLibraryChanges.hpp"

namespace enkerli
{
namespace suitejuce
{

namespace lib = enkerli::suitelib;

/** A path as a juce::String (UTF-8 on every platform). */
inline juce::String pathString (const lib::fs::path& p)
{
    const auto u = p.u8string();
    return juce::String::fromUTF8 (reinterpret_cast<const char*> (u.c_str()));
}

/** The library folder as a juce::File; an invalid File when no home is known. */
inline juce::File libraryFolder()
{
    const auto d = lib::libraryDir();
    return d.empty() ? juce::File() : juce::File (pathString (d));
}

inline juce::String text (const juce::var& o, const char* key)
{
    const auto v = o.getProperty (key, {});
    return v.isString() ? v.toString() : juce::String();
}

/** The strings in o[key] when it is an array; empty otherwise (no filter). */
inline juce::StringArray strings (const juce::var& o, const char* key)
{
    juce::StringArray out;
    if (const auto* a = o.getProperty (key, {}).getArray())
        for (const auto& v : *a)
            if (v.isString())
                out.add (v.toString());
    return out;
}

/**
 * On iPadOS, keeps the library in the suite's App Group folder, the one place
 * every suite app and AUv3 can all reach (enkerli-juce's EnkerliPlugin.cmake
 * puts the group in their entitlements and defines ENKERLI_APP_GROUP). Items
 * this app kept in its own folder before are copied in, none replaced. Call
 * it when the plugin is made, before the library is used. Returns whether
 * the shared folder is in use; elsewhere, or without the group, it does
 * nothing and returns false.
 */
inline bool useAppGroup()
{
   #if JUCE_IOS && defined (ENKERLI_APP_GROUP)
    static const bool inUse = []
    {
        const auto container = juce::File::getContainerForSecurityApplicationGroupIdentifier (ENKERLI_APP_GROUP);
        if (! container.isDirectory())
            return false;   // not entitled (an unsigned build): the app's own folder, as before
        const auto own = lib::itemsDir();
        lib::setSharedContainer (container.getFullPathName().toStdString());
        lib::copyNewItemsFrom (own);
        return true;
    }();
    return inUse;
   #else
    return false;
   #endif
}

/** A Json value (SuiteLibraryChanges.hpp's) as a juce::var. */
inline juce::var toVar (const enkerli::Json& j)
{
    const auto text = j.dump();
    // fromString, not parse: parse takes only an object or an array, and a
    // rating is a bare number (which is how the first try lost every rating).
    return juce::JSON::fromString (juce::String::fromUTF8 (text.data(), (int) text.size()));
}

/** A juce::var as a Json value; null when it has no JSON form. */
inline enkerli::Json toJson (const juce::var& v)
{
    return enkerli::Json::parse (juce::JSON::toString (v, true).toStdString());
}

/**
 * enkerliLibrary {dir, items}, newest first, kept to the request's kinds and
 * formats when it names them: what is in the library, or with {trash: true}
 * only what is in its trash. Each row is the item as it is now.
 */
inline juce::var listing (const juce::var& request = {})
{
    const auto kinds = strings (request, "kinds");
    const auto formats = strings (request, "formats");
    const bool trashShelf = (bool) request.getProperty ("trash", false);

    auto* out = new juce::DynamicObject();
    const auto dir = lib::libraryDir();
    out->setProperty ("dir", dir.empty() ? juce::String() : pathString (dir));

    struct Row { std::string savedAt; juce::var item; };
    std::vector<Row> rows;
    for (const auto& c : lib::currentItems())
    {
        const auto& item = c.item;
        if (trashShelf ? ! lib::isTrashed (item) : ! lib::isShown (item))
            continue;
        if (! kinds.isEmpty() && ! kinds.contains (juce::String::fromUTF8 (item.text ("kind").c_str())))
            continue;
        if (! formats.isEmpty() && ! formats.contains (juce::String::fromUTF8 (item.text ("format").c_str())))
            continue;
        const auto file = juce::String::fromUTF8 (c.file.c_str());
        const auto str = [&] (const char* key) { return juce::String::fromUTF8 (item.text (key).c_str()); };
        auto* row = new juce::DynamicObject();
        row->setProperty ("file", file);
        for (auto* key : { "id", "kind", "format", "title", "savedAt" })
            row->setProperty (key, str (key));
        if (str ("title").isEmpty())
            row->setProperty ("title", file.upToLastOccurrenceOf (".json", false, false));
        if (item.get ("app").isString())
            row->setProperty ("app", str ("app"));
        for (auto* key : { "facets", "tags", "rating", "changedAt" })
            if (item.has (key) && ! item.get (key).isNull())
                row->setProperty (key, toVar (item.get (key)));
        if (lib::isTrashed (item))
        {
            row->setProperty ("trashed", true);
            row->setProperty ("trashedAt", str ("trashedAt"));
        }
        rows.push_back ({ item.text ("savedAt"), juce::var (row) });
    }
    std::stable_sort (rows.begin(), rows.end(), [] (const Row& a, const Row& b) { return a.savedAt > b.savedAt; });

    juce::Array<juce::var> items;
    for (auto& r : rows)
        items.add (r.item);
    out->setProperty ("items", items);
    return juce::var (out);
}

/** enkerliLibraryItem {file, text} or {file, error}. */
inline juce::var loadFile (const juce::String& file)
{
    auto* out = new juce::DynamicObject();
    out->setProperty ("file", file);
    const auto name = file.toStdString();
    std::string body, error;
    if (! lib::safeFileName (name))
        out->setProperty ("error", "not a library file name");
    else if (lib::itemsDir().empty() || ! juce::File (pathString (lib::itemsDir() / name)).existsAsFile())
        out->setProperty ("error", "the library has no " + file);
    else if (! lib::readItem (name, body, error))
        out->setProperty ("error", juce::String::fromUTF8 (error.c_str()));
    else
        out->setProperty ("text", juce::String::fromUTF8 (body.data(), (int) body.size()));
    return juce::var (out);
}

/** The same, from the page's {file} message. */
inline juce::var load (const juce::var& request) { return loadFile (text (request, "file")); }

/**
 * enkerliLibrarySaved {file, ok, error?}: writes one new item. Only a library
 * item envelope; when app is given, only one that says that app made it.
 */
inline juce::var saveFile (const juce::String& file, const juce::String& body, const juce::String& app = {})
{
    auto* out = new juce::DynamicObject();
    out->setProperty ("file", file);
    const auto fail = [&] (const juce::String& why)
    {
        out->setProperty ("ok", false);
        out->setProperty ("error", why);
        return juce::var (out);
    };

    if (! lib::safeFileName (file.toStdString()))
        return fail ("not a library file name");
    const auto parsed = juce::JSON::parse (body);
    if (text (parsed, "envelope") != "enkerli-library-item")
        return fail ("not a library item");
    if (app.isNotEmpty() && text (parsed, "app") != app)
        return fail ("not a library item from " + app);
    std::string error;
    if (! lib::writeNewItem (file.toStdString(), body.toStdString(), error))
        return fail (juce::String::fromUTF8 (error.c_str()));
    out->setProperty ("ok", true);
    return juce::var (out);
}

/** The same, from the page's {file, text} message. */
inline juce::var save (const juce::var& request, const juce::String& app = {})
{
    return saveFile (text (request, "file"), text (request, "text"), app);
}

/**
 * enkerliLibraryChanged {ok, items, file?, error?}: one change record for
 * the items the page names, by id. app is who made the change; the page's own
 * {app} is used when none is given ("page" when it sends none either). The
 * page cannot remove anything this way: only emptyTrash does.
 */
inline juce::var change (const juce::var& request, const juce::String& app = {})
{
    const auto p = toJson (request);
    std::vector<std::string> ids;
    for (const auto& id : strings (request, "items"))
        ids.push_back (id.toStdString());
    enkerli::Json edit = enkerli::Json::object();
    for (const char* k : { "title", "rating", "addTags", "removeTags", "facets", "trash" })
        if (p.has (k))
            edit.set (k, p.get (k));
    const auto who = app.isNotEmpty() ? app.toStdString() : p.text ("app", "page");

    std::string error, file;
    const bool asksRemove = p.has ("remove");
    const bool ok = ! asksRemove && lib::changeItems (ids, edit, who, error, &file);
    if (asksRemove)
        error = "only emptying the trash removes items";

    auto* out = new juce::DynamicObject();
    out->setProperty ("ok", ok);
    out->setProperty ("items", request.getProperty ("items", juce::Array<juce::var>()));
    if (ok) out->setProperty ("file", juce::String::fromUTF8 (file.c_str()));
    else    out->setProperty ("error", juce::String::fromUTF8 (error.c_str()));
    return juce::var (out);
}

/**
 * enkerliLibraryEmptied: empties the trash, all of it or only the items named
 * that are in it. This is the one message that loses anything (their take
 * folders go to the system's trash where there is one), so a page asks the
 * musicker before it sends it.
 */
inline juce::var emptyTrash (const juce::var& request, const juce::String& app = {})
{
    std::vector<std::string> ids;
    for (const auto& id : strings (request, "items"))
        ids.push_back (id.toStdString());
    const auto who = app.isNotEmpty() ? app.toStdString() : text (request, "app").isNotEmpty() ? text (request, "app").toStdString() : std::string ("page");
    const auto r = lib::emptyTrash (ids, who);

    auto* out = new juce::DynamicObject();
    out->setProperty ("ok", r.ok);
    out->setProperty ("items", r.items);
    out->setProperty ("takeFolders", r.takeFolders);
    out->setProperty ("takeFoldersInSystemTrash", r.takeFoldersInSystemTrash);
    juce::Array<juce::var> kept;
    for (const auto& k : r.kept)
        kept.add (juce::String::fromUTF8 (k.c_str()));
    out->setProperty ("kept", kept);
    if (! r.ok) out->setProperty ("error", juce::String::fromUTF8 (r.error.c_str()));
    return juce::var (out);
}

} // namespace suitejuce
} // namespace enkerli
