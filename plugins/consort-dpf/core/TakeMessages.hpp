/*
 * Takes on disk, for a page that can't reach them (docs/LIBRARY_SPEC.md §8, §8.4).
 *
 * A take's files sit in a folder of their own outside the library
 * (Music/MTILT/Takes/<Piece>/<yyyy-mm-dd hh-mm-ss> <name>/), and the library
 * holds one small item that announces it. A browser page reaches those folders
 * through a folder picker; a page inside a plugin or an app has no picker that
 * works everywhere (an AUv3 can't show one at all), so it asks its shell:
 *
 *   enkerliTakesList  {}                        → enkerliTakes       { roots: [path…], folders: [{ path, name, files }] }
 *   enkerliTakeRead   { path, file }            → enkerliTakeFile    { path, file, b64 } or { path, file, error }
 *   enkerliTakeWrite  { path, file, text }      → enkerliTakeWritten { path, file, ok, error? }
 *   enkerliTakeAddSound { path, name, b64, laneName? } → enkerliTakeSoundAdded { path, ok, file?, error? }
 *
 * `files` are a take folder's own files, with those of its lanes/ and state/
 * folders as "lanes/<name>" and "state/<name>", the names the Take Player's
 * pages already use (docs/excerpts/lab-library.mjs). A take folder is one that
 * holds take.json or take.mid; the search goes three folders down from each
 * root, so a root can be MTILT/Takes (a folder per piece) or one piece's folder.
 *
 * What a page may do is narrow on purpose, since the page is web content:
 *  - read a file only inside a take folder found under one of the roots, by a
 *    plain name (no "..", nothing hidden, no folder but lanes/ or state/), and
 *    only when the file, links resolved, is still inside that folder;
 *  - write one file only, curation.json (the rating and tags, §8.2), which
 *    must be a mtilt-take-curation object. take.json and everything a piece
 *    kept are never written: a take is the piece's record of what was played;
 *  - add a sound the musicker brings (a render of the take from a DAW): a new
 *    audio file, never one that exists, listed in lanes/musicker.json as an
 *    add-on (§8.1), so every reader of add-ons plays it with no change.
 *
 * Where the roots are: takesDir() below is a stand-in until the movable
 * library location lands in SuiteLibrary.hpp (which then decides both the
 * library and the takes root); Vane's own Music/Vane/Takes is read too, since
 * Vane kept its takes there before the suite's format, and on the iPad the
 * app's own Documents/Takes, until the App Group holds them.
 *
 * Shell is anything with emit(const char* id, const std::string& json).
 * Not for the audio thread: it reads files and allocates.
 */
#ifndef ENKERLI_TAKE_MESSAGES_HPP_INCLUDED
#define ENKERLI_TAKE_MESSAGES_HPP_INCLUDED

#include "Json.hpp"
#include "../../../packages/library/native/SuiteLibrary.hpp"

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <string>
#include <system_error>
#include <vector>

namespace enkerli {
namespace takes {

namespace fs = std::filesystem;

/** The most a page may read of one file: a long take's WAV is well under this. */
constexpr std::uintmax_t kMaxReadBytes = 256u * 1024u * 1024u;
/** The most a curation.json may be: a rating, some tags and a date. */
constexpr size_t kMaxCurationBytes = 64u * 1024u;

/** Roots set in code (the tests); empty when none. */
inline std::vector<fs::path>& rootsSlot()
{
    static std::vector<fs::path> slot;
    return slot;
}

/** Look for takes in these folders only (tests); an empty list goes back to the usual ones. */
inline void setTakesRoots(std::vector<fs::path> roots) { rootsSlot() = std::move(roots); }

/**
 * The suite's takes folder. STAND-IN: SuiteLibrary.hpp gains takesDir() with
 * the movable library location (ENKERLI_TAKES_DIR, then the chosen MTILT
 * folder's Takes/, then this default); this goes when it lands.
 */
inline fs::path takesDir()
{
    const std::string chosen = suitelib::env("ENKERLI_TAKES_DIR");
    if (! chosen.empty())
        return fs::path(chosen);
#if defined(_WIN32)
    const std::string home = suitelib::env("USERPROFILE");
#else
    const std::string home = suitelib::env("HOME");
#endif
    return home.empty() ? fs::path() : fs::path(home) / "Music" / "MTILT" / "Takes";
}

/** Every folder takes may be in, that exists: the suite's, Vane's older one, the iPad's. */
inline std::vector<fs::path> takesRoots()
{
    if (! rootsSlot().empty())
        return rootsSlot();
    std::vector<fs::path> wanted;
    wanted.push_back(takesDir());
#if defined(_WIN32)
    const std::string home = suitelib::env("USERPROFILE");
#else
    const std::string home = suitelib::env("HOME");
#endif
    if (! home.empty())
    {
        wanted.push_back(fs::path(home) / "Music" / "Vane" / "Takes");
#if defined(__APPLE__) && TARGET_OS_IPHONE
        wanted.push_back(fs::path(home) / "Documents" / "Takes");   // the app's own, until the App Group holds them
#endif
    }
#if defined(__APPLE__) && TARGET_OS_IPHONE
    if (! suitelib::sharedContainerSlot().empty())
        wanted.insert(wanted.begin(), suitelib::sharedContainerSlot() / "Takes");
#endif
    std::vector<fs::path> roots;
    for (const fs::path& p : wanted)
    {
        std::error_code ec;
        if (p.empty() || ! fs::is_directory(p, ec))
            continue;
        const fs::path c = fs::weakly_canonical(p, ec);
        if (! ec && std::find(roots.begin(), roots.end(), c) == roots.end())
            roots.push_back(c);
    }
    return roots;
}

/** A take folder as a page sees it. */
struct Folder
{
    fs::path path;                    // canonical
    std::string name;                 // its own name ("2026-12-13 15-30-00 Phrase"), how pages match it to an item
    std::vector<std::string> files;   // "take.json", "lanes/cushion.json", "state/patterns.json"…
};

inline bool hidden(const std::string& name) { return name.empty() || name[0] == '.'; }

/** A take folder holds take.json or take.mid. */
inline bool isTakeFolder(const fs::path& dir)
{
    std::error_code ec;
    return fs::is_regular_file(dir / "take.json", ec) || fs::is_regular_file(dir / "take.mid", ec);
}

/** The files a page may ask for, sorted: the folder's own, then lanes/ and state/. */
inline std::vector<std::string> takeFiles(const fs::path& dir)
{
    std::vector<std::string> out;
    const auto listIn = [&out](const fs::path& d, const std::string& prefix) {
        std::error_code ec;
        for (fs::directory_iterator it(d, ec), end; ! ec && it != end; it.increment(ec))
        {
            const std::string name = it->path().filename().string();
            std::error_code fe;
            if (! hidden(name) && it->is_regular_file(fe))
                out.push_back(prefix + name);
        }
    };
    listIn(dir, "");
    for (const char* sub : { "lanes", "state" })
    {
        std::error_code ec;
        if (fs::is_directory(dir / sub, ec))
            listIn(dir / sub, std::string(sub) + "/");
    }
    std::sort(out.begin(), out.end());
    return out;
}

/** Every take folder under these roots, three folders down at most, in path order. */
inline std::vector<Folder> findTakeFolders(const std::vector<fs::path>& roots, int maxDepth = 3)
{
    std::vector<Folder> out;
    std::vector<fs::path> seen;
    struct Walk
    {
        std::vector<Folder>& out;
        std::vector<fs::path>& seen;
        int maxDepth;
        void visit(const fs::path& dir, int depth)
        {
            std::error_code ec;
            const fs::path c = fs::weakly_canonical(dir, ec);
            if (ec || std::find(seen.begin(), seen.end(), c) != seen.end())
                return;   // a link back up, or the same folder under two roots
            seen.push_back(c);
            if (isTakeFolder(c))
            {
                out.push_back({ c, c.filename().string(), takeFiles(c) });
                return;
            }
            if (depth >= maxDepth)
                return;
            std::vector<fs::path> subs;
            for (fs::directory_iterator it(c, ec), end; ! ec && it != end; it.increment(ec))
            {
                std::error_code de;
                if (! hidden(it->path().filename().string()) && it->is_directory(de))
                    subs.push_back(it->path());
            }
            std::sort(subs.begin(), subs.end());
            for (const fs::path& s : subs)
                visit(s, depth + 1);
        }
    } walk { out, seen, maxDepth };
    for (const fs::path& r : roots)
        walk.visit(r, 0);
    return out;
}

/** Is `p` (canonical) `root` itself or inside it? Both canonical; compares whole path elements. */
inline bool isInside(const fs::path& root, const fs::path& p)
{
    auto r = root.begin(), q = p.begin();
    for (; r != root.end(); ++r, ++q)
        if (q == p.end() || *r != *q)
            return false;
    return true;
}

/** A name a page may ask for in a take folder: "x", "lanes/x" or "state/x", plain. */
inline bool safeTakeFileName(const std::string& name)
{
    if (name.empty() || name.size() > 200 || name.find('\\') != std::string::npos || name.find('\0') != std::string::npos)
        return false;
    std::string leaf = name;
    const size_t slash = name.find('/');
    if (slash != std::string::npos)
    {
        const std::string sub = name.substr(0, slash);
        if (sub != "lanes" && sub != "state")
            return false;
        leaf = name.substr(slash + 1);
    }
    return ! hidden(leaf) && leaf.find('/') == std::string::npos && leaf != "." && leaf != "..";
}

/**
 * The take folder a page named, when it is one under a root: canonical, or
 * empty. The page's path is only a key; nothing outside the roots is opened.
 */
inline fs::path checkedFolder(const std::vector<fs::path>& roots, const std::string& path, std::string& error)
{
    std::error_code ec;
    const fs::path c = fs::weakly_canonical(fs::path(path), ec);
    if (path.empty() || ec || ! fs::path(path).is_absolute())
    {
        error = "not a take folder";
        return fs::path();
    }
    const bool under = std::any_of(roots.begin(), roots.end(), [&c](const fs::path& r) { return isInside(r, c); });
    if (! under || ! isTakeFolder(c))
    {
        error = under ? "not a take folder" : "outside the takes folders";
        return fs::path();
    }
    return c;
}

/** One file of a take folder, whole. */
inline bool readTakeFile(const std::vector<fs::path>& roots, const std::string& folder, const std::string& name,
                         std::vector<uint8_t>& bytes, std::string& error)
{
    if (! safeTakeFileName(name)) { error = "not a file name the player reads"; return false; }
    const fs::path dir = checkedFolder(roots, folder, error);
    if (dir.empty())
        return false;
    std::error_code ec;
    const fs::path file = fs::weakly_canonical(dir / fs::path(name), ec);
    if (ec || ! isInside(dir, file) || ! fs::is_regular_file(file, ec)) { error = "no such file in the take"; return false; }
    const std::uintmax_t size = fs::file_size(file, ec);
    if (ec || size > kMaxReadBytes) { error = ec ? "can't read its size" : "too large for the page"; return false; }
    FILE* const f = std::fopen(file.string().c_str(), "rb");
    if (f == nullptr) { error = "can't open it"; return false; }
    bytes.resize((size_t) size);
    const size_t got = size == 0 ? 0 : std::fread(bytes.data(), 1, bytes.size(), f);
    std::fclose(f);
    if (got != bytes.size()) { error = "read stopped short"; bytes.clear(); return false; }
    return true;
}

/**
 * A take's rating and tags (curation.json, §8.2), written whole: to a
 * temporary name, then renamed over the old one, so a reader never sees half.
 * The only file a page may write, and only a mtilt-take-curation object.
 */
inline bool writeTakeCuration(const std::vector<fs::path>& roots, const std::string& folder, const std::string& name,
                              const std::string& text, std::string& error)
{
    if (name != "curation.json") { error = "the player writes curation.json only"; return false; }
    if (text.size() > kMaxCurationBytes) { error = "too long for a rating and tags"; return false; }
    bool ok = false;
    const Json c = Json::parse(text.data(), text.size(), &ok);
    if (! ok || ! c.isObject() || c.text("format") != "mtilt-take-curation") { error = "not a take's rating and tags"; return false; }
    const fs::path dir = checkedFolder(roots, folder, error);
    if (dir.empty())
        return false;
    const fs::path tmp = dir / ".curation.json.tmp", target = dir / "curation.json";
    {
        FILE* const f = std::fopen(tmp.string().c_str(), "wb");
        if (f == nullptr) { error = "can't write in the take's folder"; return false; }
        const bool wrote = std::fwrite(text.data(), 1, text.size(), f) == text.size();
        if (std::fclose(f) != 0 || ! wrote) { std::error_code rm; fs::remove(tmp, rm); error = "the write failed"; return false; }
    }
    std::error_code ec;
    fs::rename(tmp, target, ec);
    if (ec) { fs::remove(tmp, ec); error = "couldn't put it in place"; return false; }
    return true;
}

/** The sound files a musicker may add to a take, by extension. */
inline bool isSoundName(const std::string& name)
{
    const size_t dot = name.rfind('.');
    if (dot == std::string::npos) return false;
    std::string ext = name.substr(dot + 1);
    for (char& c : ext) c = (char) std::tolower((unsigned char) c);
    for (const char* ok : { "wav", "aif", "aiff", "flac", "m4a", "mp3", "ogg", "caf" })
        if (ext == ok) return true;
    return false;
}

/** A plain file name from what the musicker's file was called: letters, digits, space, . - _ ( ); its extension kept. */
inline std::string plainSoundName(const std::string& given)
{
    std::string base = fs::path(given).filename().string(), out;
    for (char c : base)
        out += ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '-' || c == '_' || c == ' ' || c == '(' || c == ')') ? c : '_';
    while (! out.empty() && (out[0] == '.' || out[0] == ' ')) out.erase(0, 1);
    return out.size() > 120 ? out.substr(out.size() - 120) : out;
}

/**
 * Adds a sound to a take: the file, under a name no file there has yet
 * ("Render.wav", else "Render-2.wav"…), and a lane for it in
 * lanes/musicker.json (made if missing; the lanes already there are kept).
 * Returns the file name used, or empty with `error` set.
 */
inline std::string addTakeSound(const std::vector<fs::path>& roots, const std::string& folder, const std::string& given,
                                const std::vector<uint8_t>& bytes, const std::string& laneName, std::string& error)
{
    const std::string name = plainSoundName(given);
    if (! isSoundName(name) || name.size() < 5) { error = "not a sound file the player can add (WAV, AIFF, FLAC, M4A, MP3, Ogg)"; return std::string(); }
    if (bytes.empty() || bytes.size() > kMaxReadBytes) { error = bytes.empty() ? "the file is empty" : "too large"; return std::string(); }
    const fs::path dir = checkedFolder(roots, folder, error);
    if (dir.empty()) return std::string();
    std::error_code ec;
    const size_t dot = name.rfind('.');
    std::string file = name;
    for (int n = 2; fs::exists(dir / file, ec) && n < 1000; ++n)
        file = name.substr(0, dot) + "-" + std::to_string(n) + name.substr(dot);
    if (fs::exists(dir / file, ec)) { error = "no free name for it"; return std::string(); }

    // The lanes file first, from what is there, so a failure leaves the take as it was.
    const fs::path lanesDir = dir / "lanes", lanesFile = lanesDir / "musicker.json";
    Json doc = Json::object();
    if (fs::is_regular_file(lanesFile, ec))
    {
        std::vector<uint8_t> old;
        std::string readError;
        if (! readTakeFile(roots, dir.string(), "lanes/musicker.json", old, readError)) { error = "couldn't read lanes/musicker.json"; return std::string(); }
        bool ok = false;
        doc = Json::parse(reinterpret_cast<const char*>(old.data()), old.size(), &ok);
        if (! ok || ! doc.isObject() || doc.text("format") != "mtilt-take-lanes") { error = "lanes/musicker.json isn't an add-on lanes file"; return std::string(); }
    }
    Json lanes = Json::array();
    for (const Json& l : doc.get("lanes").items()) lanes.push(l);
    Json lane = Json::object();
    lane.set("id", Json::string("musicker-" + std::to_string(lanes.size() + 1)));
    lane.set("kind", Json::string("audio"));
    lane.set("name", Json::string(laneName.empty() ? file.substr(0, file.rfind('.')) : laneName.substr(0, 120)));
    lane.set("file", Json::string(file));
    lane.set("role", Json::string("render"));
    lane.set("start", Json::number(0));
    lanes.push(std::move(lane));
    Json out = Json::object();
    out.set("format", Json::string("mtilt-take-lanes"));
    out.set("formatVersion", Json::number(1));
    out.set("piece", Json::string("musicker"));
    out.set("lanes", std::move(lanes));
    const std::string text = out.dump();

    const auto writeWhole = [](const fs::path& target, const void* data, size_t size) {
        const fs::path tmp = target.parent_path() / ("." + target.filename().string() + ".tmp");
        FILE* const f = std::fopen(tmp.string().c_str(), "wb");
        if (f == nullptr) return false;
        const bool wrote = size == 0 || std::fwrite(data, 1, size, f) == size;
        if (std::fclose(f) != 0 || ! wrote) { std::error_code rm; fs::remove(tmp, rm); return false; }
        std::error_code rn;
        fs::rename(tmp, target, rn);
        if (rn) { fs::remove(tmp, rn); return false; }
        return true;
    };
    if (! writeWhole(dir / file, bytes.data(), bytes.size())) { error = "can't write in the take's folder"; return std::string(); }
    fs::create_directories(lanesDir, ec);
    if (! writeWhole(lanesFile, text.data(), text.size()))
    {
        fs::remove(dir / file, ec);   // no sound without its lane
        error = "couldn't write lanes/musicker.json";
        return std::string();
    }
    return file;
}

/** { roots, folders: [{ path, name, files }] } */
inline std::string listingJson(const std::vector<fs::path>& roots)
{
    Json rs = Json::array();
    for (const fs::path& r : roots)
        rs.push(Json::string(r.string()));
    Json fs_ = Json::array();
    for (const Folder& f : findTakeFolders(roots))
    {
        Json o = Json::object(), files = Json::array();
        for (const std::string& n : f.files)
            files.push(Json::string(n));
        o.set("path", Json::string(f.path.string()));
        o.set("name", Json::string(f.name));
        o.set("files", std::move(files));
        fs_.push(std::move(o));
    }
    Json o = Json::object();
    o.set("roots", std::move(rs));
    o.set("folders", std::move(fs_));
    return o.dump();
}

/** { path, file, b64 } or { path, file, error } */
inline std::string readJson(const std::vector<fs::path>& roots, const std::string& path, const std::string& file)
{
    std::vector<uint8_t> bytes;
    std::string error;
    Json o = Json::object();
    o.set("path", Json::string(path));
    o.set("file", Json::string(file));
    if (readTakeFile(roots, path, file, bytes, error)) o.set("b64", Json::string(base64Encode(bytes.data(), bytes.size())));
    else o.set("error", Json::string(error));
    return o.dump();
}

/** { path, file, ok, error? } */
inline std::string writeJson(const std::vector<fs::path>& roots, const std::string& path, const std::string& file, const std::string& text)
{
    std::string error;
    const bool ok = writeTakeCuration(roots, path, file, text, error);
    Json o = Json::object();
    o.set("path", Json::string(path));
    o.set("file", Json::string(file));
    o.set("ok", Json::boolean(ok));
    if (! ok) o.set("error", Json::string(error));
    return o.dump();
}

/** { path, ok, file? , error? } */
inline std::string addSoundJson(const std::vector<fs::path>& roots, const Json& p)
{
    std::vector<uint8_t> bytes;
    std::string error, file;
    if (! base64Decode(p.text("b64"), bytes)) error = "the file didn't arrive whole";
    else file = addTakeSound(roots, p.text("path"), p.text("name"), bytes, p.text("laneName"), error);
    Json o = Json::object();
    o.set("path", Json::string(p.text("path")));
    o.set("ok", Json::boolean(! file.empty()));
    if (! file.empty()) o.set("file", Json::string(file));
    else o.set("error", Json::string(error));
    return o.dump();
}

/** Answers enkerliTakesList, enkerliTakeRead, enkerliTakeWrite and enkerliTakeAddSound; false for any other id. */
template <typename Shell>
bool handleTakeMessage(const std::string& id, const Json& p, Shell& shell)
{
    if (id == "enkerliTakesList") { shell.emit("enkerliTakes", listingJson(takesRoots())); return true; }
    if (id == "enkerliTakeRead") { shell.emit("enkerliTakeFile", readJson(takesRoots(), p.text("path"), p.text("file"))); return true; }
    if (id == "enkerliTakeWrite") { shell.emit("enkerliTakeWritten", writeJson(takesRoots(), p.text("path"), p.text("file"), p.text("text"))); return true; }
    if (id == "enkerliTakeAddSound") { shell.emit("enkerliTakeSoundAdded", addSoundJson(takesRoots(), p)); return true; }
    return false;
}

} // namespace takes
} // namespace enkerli

#endif
