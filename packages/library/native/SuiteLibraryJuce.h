#pragma once
/*
 * The suite library's messages, for JUCE plugins.
 *
 * SuiteLibrary.hpp (beside this file) finds the shared folder and reads and
 * writes its files; this file turns that into the three messages every
 * page of the suite uses (docs/LIBRARY_SPEC.md §7):
 *
 *   enkerliLibraryList {kinds?, formats?}  ->  enkerliLibrary {dir, items}
 *   enkerliLibraryLoad {file}              ->  enkerliLibraryItem {file, text} or {file, error}
 *   enkerliLibrarySave {file, text}        ->  enkerliLibrarySaved {file, ok, error?}
 *
 * items are {file, id, kind, format, title, savedAt, app?, facets?}, newest
 * first. A save writes one new file and never replaces one that is there.
 *
 * This is the one source. Each JUCE plugin repo carries a byte-identical
 * copy as Source/SuiteLibraryJuce.h, next to its copy of SuiteLibrary.hpp.
 * Its processor calls useAppGroup() once, so the iPad app and its AUv3 share
 * the suite's folder. Its editor wires each message it uses to one call,
 * answering with the name in the table: listing(v), load(v), and
 * save(v, "<its app>") so a save must be the plugin's own item. (The wiring is written out in the
 * editor, not here, so that the suite's bridge audit sees which messages
 * each plugin really answers: MIDIcurator's PluginEditor.h is an example.)
 *
 * music-suite's tools/library-copies.test.mjs checks that the copies match.
 */
#include <juce_core/juce_core.h>

#include <algorithm>
#include <string>
#include <vector>

#include "SuiteLibrary.hpp"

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

/** enkerliLibrary {dir, items}, newest first, kept to the request's kinds and formats when it names them. */
inline juce::var listing (const juce::var& request = {})
{
    const auto kinds = strings (request, "kinds");
    const auto formats = strings (request, "formats");

    auto* out = new juce::DynamicObject();
    const auto dir = lib::libraryDir();
    out->setProperty ("dir", dir.empty() ? juce::String() : pathString (dir));

    struct Row { juce::String savedAt; juce::var item; };
    std::vector<Row> rows;
    for (const auto& name : lib::listItemFiles())
    {
        std::string body, error;
        if (! lib::readItem (name, body, error))
            continue;
        const auto parsed = juce::JSON::parse (juce::String::fromUTF8 (body.data(), (int) body.size()));
        if (text (parsed, "envelope") != "enkerli-library-item")
            continue;
        if (! kinds.isEmpty() && ! kinds.contains (text (parsed, "kind")))
            continue;
        if (! formats.isEmpty() && ! formats.contains (text (parsed, "format")))
            continue;
        const auto file = juce::String::fromUTF8 (name.c_str());
        auto* row = new juce::DynamicObject();
        row->setProperty ("file", file);
        for (auto* key : { "id", "kind", "format", "title", "savedAt" })
            row->setProperty (key, text (parsed, key));
        if (text (parsed, "title").isEmpty())
            row->setProperty ("title", file.upToLastOccurrenceOf (".json", false, false));
        if (text (parsed, "app").isNotEmpty())
            row->setProperty ("app", text (parsed, "app"));
        const auto facets = parsed.getProperty ("facets", {});
        if (facets.isObject())
            row->setProperty ("facets", facets);
        rows.push_back ({ text (parsed, "savedAt"), juce::var (row) });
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

} // namespace suitejuce
} // namespace enkerli
