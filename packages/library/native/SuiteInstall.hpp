/*
 * The shared library as a piece of its own, and the suite's pieces on a
 * computer: what is installed where, and taking it away again
 * (docs/LIBRARY_SPEC.md §12).
 *
 * The library is not inside any plugin. Every piece finds the same folder, so
 * uninstalling a plugin leaves the library where it is, which is right (the
 * library is the musicker's material, not the plugin's), and leaves no way to
 * remove it either, which is what this file is for.
 *
 *   installLibrary()     makes the folders (library, items/, changes/, takes)
 *                        with a note in the library folder saying what it is
 *   uninstallLibrary()   moves the library folder, the takes folder and the
 *                        location pointer to the system Trash. Never deletes;
 *                        never touches the iCloud folder, which an iPad
 *                        still uses
 *   findPieces()         the suite's plugins and apps installed on a Mac:
 *                        AU, VST3, CLAP bundles and apps whose bundle id
 *                        starts with com.enkerli.
 *   removePiece()        moves every bundle of one piece to the Trash
 *
 * Everything goes to the system Trash (moveToSystemTrash), so a mistake is a
 * trip to the Trash, not a loss. Where there is no Trash the suite can reach
 * (Windows, a bundle on another drive, one that needs an administrator),
 * nothing is moved and the report says why.
 *
 * For a command-line tool (mtilt-library.cpp) and, later, a control in a
 * piece. Not for the audio thread.
 */
#ifndef ENKERLI_SUITE_INSTALL_HPP_INCLUDED
#define ENKERLI_SUITE_INSTALL_HPP_INCLUDED

#include "SuiteLibraryChanges.hpp"

namespace enkerli {
namespace suitelib {

/* ---------------------------------------------------------------------------
 * The library.
 */

inline const char* aboutFileName() { return "About this folder.txt"; }

inline std::string aboutText()
{
    return "This is the MTILT Suite library: what the suite's plugins and apps keep\n"
           "(takes, styles, choices, progressions), one file per item in items/,\n"
           "and the edits made to them (tags, ratings, the trash) in changes/.\n"
           "Every piece of the suite reads and writes this same folder.\n\n"
           "Removing a plugin leaves this folder where it is: it is your material.\n"
           "To remove it too, on a Mac open /Applications/MTILT Suite/Uninstall MTILT Suite.command\n"
           "and type \"library\", or run: mtilt-library uninstall\n"
           "(either moves this folder and the takes to the Trash; nothing is deleted).\n\n"
           "More: docs/LIBRARY_SPEC.md in the mtilt-suite repository.\n";
}

struct InstallReport
{
    bool ok = false;
    std::string error;
    fs::path library, takes;
    std::vector<std::string> made; // folders and files that weren't there before
};

/** Makes the library's folders and its note, where they don't exist yet. Changes nothing that is there. */
inline InstallReport installLibrary()
{
    InstallReport r;
    r.library = libraryDir();
    r.takes = takesDir();
    if (r.library.empty() || r.takes.empty()) { r.error = "no home folder to keep the library in"; return r; }
    std::error_code ec;
    for (const fs::path& d : { r.library / "items", r.library / "changes", r.takes })
    {
        if (fs::is_directory(d, ec)) continue;
        fs::create_directories(d, ec);
        if (! fs::is_directory(d, ec)) { r.error = "couldn't make " + d.string(); return r; }
        r.made.push_back(d.string());
    }
    const fs::path about = r.library / aboutFileName();
    if (! fs::exists(about, ec))
    {
        if (! writeFileWhole(about, aboutText())) { r.error = "couldn't write " + about.string(); return r; }
        r.made.push_back(about.string());
    }
    r.ok = true;
    return r;
}

struct UninstallReport
{
    bool ok = false;
    std::string error;
    std::vector<std::string> moved; // to the system Trash
    std::vector<std::string> left;  // left where it is, and why
};

/**
 * What uninstalling the library would move, in order: the library folder, the
 * takes folder, and the location pointer (when the library was moved, the
 * chosen folder's Library/ and Takes/ are the ones named, and the marker goes
 * with the chosen folder's contents). Only what exists.
 */
inline std::vector<fs::path> libraryPaths()
{
    std::vector<fs::path> out;
    std::error_code ec;
    for (const fs::path& p : { libraryDir(), takesDir(), locationFile() })
        if (! p.empty() && fs::exists(p, ec) && std::find(out.begin(), out.end(), p) == out.end())
            out.push_back(p);
    const fs::path chosen = chosenFolder();
    if (! chosen.empty() && fs::exists(chosen / markerFileName(), ec))
        out.push_back(chosen / markerFileName());
    return out;
}

/**
 * Moves the library, the takes and the location pointer to the system Trash.
 * Refused on an iPad's shared container (an App Group folder belongs to the
 * apps; deleting the apps removes it). The iCloud folder is never touched: an
 * iPad may still be using it, and its copy is the iPad's way back.
 */
inline UninstallReport uninstallLibrary()
{
    UninstallReport r;
    if (! sharedContainerSlot().empty()) { r.error = "the library here is the apps' shared folder: removing the apps removes it"; return r; }
    const std::vector<fs::path> paths = libraryPaths();
    if (paths.empty()) { r.ok = true; return r; }
    for (const fs::path& p : paths)
    {
        std::string why;
        if (moveToSystemTrash(p, why)) r.moved.push_back(p.string());
        else r.left.push_back(p.string() + " (" + why + ")");
    }
    const fs::path mirror = mirrorDir();
    std::error_code ec;
    if (! mirror.empty() && fs::is_directory(mirror, ec))
        r.left.push_back(mirror.string() + " (the iCloud copy, which an iPad may still use; remove it in Finder if you want it gone everywhere)");
    const fs::path earlier = platformLibraryDir(true);
    if (! earlier.empty() && fs::is_directory(earlier, ec))
        r.left.push_back(earlier.string() + " (the library from before the suite was called MTILT; left as it was)");
    r.ok = r.moved.size() == paths.size();
    if (! r.ok) r.error = "some of it couldn't be moved to the Trash";
    return r;
}

/* ---------------------------------------------------------------------------
 * The pieces on a Mac.
 */

/** A bundle's id, from its Contents/Info.plist (XML), or empty. Reads the plist as text: no framework. */
inline std::string bundleIdOf(const fs::path& bundle)
{
    std::string text;
    if (! readWholeFile(bundle / "Contents" / "Info.plist", text))
        return {};
    const std::string key = "<key>CFBundleIdentifier</key>";
    const size_t k = text.find(key);
    if (k == std::string::npos) return {};
    const size_t open = text.find("<string>", k + key.size());
    const size_t close = open == std::string::npos ? open : text.find("</string>", open);
    if (close == std::string::npos) return {};
    // Only white space may come between the key and its string.
    for (size_t i = k + key.size(); i < open; ++i)
        if (! std::isspace((unsigned char) text[i])) return {};
    return text.substr(open + 8, close - open - 8);
}

struct PieceBundle
{
    fs::path path;
    std::string format; // AU, VST3, CLAP, app
    std::string bundleId;
};

struct Piece
{
    std::string name;                 // the bundle's name without its extension: Consort, GloriArp…
    std::vector<PieceBundle> bundles; // every format of it found
};

/** Where a Mac keeps plugins and apps: the user's own folders first, then the computer's. */
inline std::vector<std::pair<fs::path, std::string>> pieceFolders()
{
    std::vector<std::pair<fs::path, std::string>> out;
    const std::string home = env("HOME");
    std::vector<fs::path> bases;
    if (! home.empty()) bases.push_back(fs::path(home));
    bases.push_back(fs::path("/"));
    for (const fs::path& b : bases)
    {
        out.push_back({ b / "Library" / "Audio" / "Plug-Ins" / "Components", "AU" });
        out.push_back({ b / "Library" / "Audio" / "Plug-Ins" / "VST3", "VST3" });
        out.push_back({ b / "Library" / "Audio" / "Plug-Ins" / "CLAP", "CLAP" });
        out.push_back({ b / "Applications", "app" });
    }
    return out;
}

/** The bundle extension each format uses. */
inline const char* extensionFor(const std::string& format)
{
    return format == "AU" ? ".component" : format == "VST3" ? ".vst3" : format == "CLAP" ? ".clap" : ".app";
}

/**
 * The suite's pieces in these folders: bundles of the folder's format whose id
 * starts with `idPrefix` (com.enkerli.), grouped by name, case aside.
 * Bundles of anyone else are never listed, so never removed.
 */
inline std::vector<Piece> findPieces(const std::vector<std::pair<fs::path, std::string>>& folders = pieceFolders(),
                                     const std::string& idPrefix = "com.enkerli.")
{
    std::map<std::string, Piece> byName;
    std::error_code ec;
    for (const auto& [folder, format] : folders)
    {
        if (! fs::is_directory(folder, ec)) continue;
        for (fs::directory_iterator it(folder, ec), end; ! ec && it != end; it.increment(ec))
        {
            const fs::path p = it->path();
            std::error_code e2;
            if (p.extension() != extensionFor(format) || fs::is_symlink(p, e2) || ! fs::is_directory(p, e2)) continue;
            const std::string id = bundleIdOf(p);
            if (id.compare(0, idPrefix.size(), idPrefix) != 0) continue;
            const std::string name = p.stem().string();
            std::string key;
            for (char c : name) key += (char) std::tolower((unsigned char) c);
            Piece& piece = byName[key];
            if (piece.name.empty()) piece.name = name;
            piece.bundles.push_back({ p, format, id });
        }
    }
    std::vector<Piece> out;
    for (auto& [k, piece] : byName) out.push_back(std::move(piece));
    return out;
}

/** Moves every bundle of a piece to the Trash; what moved and what didn't, and why. */
inline UninstallReport removePiece(const Piece& piece)
{
    UninstallReport r;
    for (const PieceBundle& b : piece.bundles)
    {
        std::string why;
        if (moveToSystemTrash(b.path, why)) r.moved.push_back(b.path.string());
        else r.left.push_back(b.path.string() + " (" + why + ")");
    }
    r.ok = r.left.empty();
    if (! r.ok) r.error = "some of it couldn't be moved to the Trash: in Finder, drag it there (it may ask for an administrator)";
    return r;
}

} // namespace suitelib
} // namespace enkerli

#endif
