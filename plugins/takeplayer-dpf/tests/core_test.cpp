#include <unistd.h>
// The Take Player's native side on its own (core/TakePlayerCore.hpp and
// consort-dpf/core/TakeMessages.hpp): finding take folders, reading their
// files, writing a rating, and every way a page could try to reach further.
// Runs on a copy of docs/excerpts/samples/Takes in a temporary folder.
#include "../core/TakePlayerCore.hpp"

#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <string>
#include <vector>

namespace fs = std::filesystem;
using enkerli::Json;

static int gChecks = 0, gFailures = 0;
#define CHECK(cond, ...) do { ++gChecks; if (! (cond)) { ++gFailures; std::printf("FAIL %s:%d: ", __FILE__, __LINE__); std::printf(__VA_ARGS__); std::printf("\n"); } } while (0)

struct Recorder : takeplayer::Shell
{
    std::vector<std::pair<std::string, std::string>> sent;
    std::vector<std::pair<std::string, size_t>> saved;
    std::string opened;
    void emit(const char* id, const std::string& json) override { sent.push_back({ id, json }); }
    void saveFile(const std::string& name, const std::vector<uint8_t>& bytes) override { saved.push_back({ name, bytes.size() }); }
    void openFile(const std::string& patterns) override { opened = patterns; }
    Json last(const char* id) const
    {
        for (auto it = sent.rbegin(); it != sent.rend(); ++it)
            if (it->first == id) return Json::parse(it->second);
        return Json();
    }
};

static void send(takeplayer::TakePlayerCore& core, Recorder& r, const std::string& id, const std::string& payload)
{
    const std::string wire = "enkerli {\"id\":\"" + id + "\",\"payload\":" + payload + "}";
    core.handleWire(wire.c_str(), wire.size(), r);
}

static std::string q(const std::string& s) { std::string o; Json::writeString(o, s); return o; }

static std::string slurp(const fs::path& p) { std::ifstream f(p, std::ios::binary); return std::string(std::istreambuf_iterator<char>(f), {}); }

int main()
{
    const fs::path here = fs::path(__FILE__).parent_path();
    const fs::path samples = here / "../../../docs/excerpts/samples/Takes";
    const fs::path tmp = fs::temp_directory_path() / ("takeplayer-test-" + std::to_string(std::rand()) + std::to_string((long) ::getpid()));
    fs::remove_all(tmp);
    const fs::path root = tmp / "MTILT" / "Takes", outside = tmp / "elsewhere";
    fs::create_directories(root);
    fs::create_directories(outside);
    fs::copy(samples, root, fs::copy_options::recursive);
    { std::ofstream(outside / "secret.txt") << "not for the page"; }
    { std::ofstream(outside / "take.json") << "{}"; }   // a take folder, but not under a root
    // Something a take folder shouldn't hand over, and things to skip.
    const fs::path twirl = fs::weakly_canonical(root / "Twirl" / "2026-12-13 18-30-00 Two rings");
    const fs::path serpe = fs::weakly_canonical(root / "Serpe" / "2026-12-13 23-00-00 Take 1");
    { std::ofstream(twirl / ".DS_Store") << "x"; }
    fs::create_directories(root / "Twirl" / "not a take");
    std::error_code ec;
    fs::create_directory_symlink(outside, twirl / "escape", ec);              // a folder link out
    fs::create_symlink(outside / "secret.txt", twirl / "secret.txt", ec);      // a file link out
    fs::create_directory_symlink(root, root / "Twirl" / "loop", ec);           // a link back up

    enkerli::takes::setTakesRoots({ fs::weakly_canonical(root) });
    takeplayer::TakePlayerCore core;
    Recorder r;

    // 1. Listing: both sample takes, with their lanes/ and state/ files, nothing hidden.
    std::puts("listing the takes folders");
    send(core, r, "enkerliTakesList", "{}");
    const Json list = r.last("enkerliTakes");
    CHECK(list.get("folders").size() == 2, "two take folders, got %zu", list.get("folders").size());
    std::string tw, sp;
    for (const Json& f : list.get("folders").items())
    {
        std::string files;
        for (const Json& n : f.get("files").items()) files += n.asString() + "|";
        if (f.text("name") == "2026-12-13 18-30-00 Two rings") tw = files;
        if (f.text("name") == "2026-12-13 23-00-00 Take 1") sp = files;
    }
    CHECK(tw.find("take.json|") != std::string::npos && tw.find("lanes/cushion.json|") != std::string::npos && tw.find("cushion-wet.wav|") != std::string::npos,
          "Twirl's files with its add-on: %s", tw.c_str());
    CHECK(tw.find(".DS_Store") == std::string::npos, "hidden files left out");
    CHECK(sp.find("state/patterns.json|") != std::string::npos, "Serpe's state: %s", sp.c_str());

    // 2. Reading: the bytes come back whole.
    std::puts("reading a take's files");
    send(core, r, "enkerliTakeRead", "{\"path\":" + q(twirl.string()) + ",\"file\":\"take.json\"}");
    Json got = r.last("enkerliTakeFile");
    std::vector<uint8_t> bytes;
    CHECK(got.get("b64").isString() && enkerli::base64Decode(got.text("b64"), bytes)
          && std::string(bytes.begin(), bytes.end()) == slurp(twirl / "take.json"), "take.json read whole");
    send(core, r, "enkerliTakeRead", "{\"path\":" + q(twirl.string()) + ",\"file\":\"lanes/cushion.json\"}");
    CHECK(r.last("enkerliTakeFile").get("b64").isString(), "lanes/cushion.json read");
    send(core, r, "enkerliTakeRead", "{\"path\":" + q(twirl.string()) + ",\"file\":\"cushion-wet.wav\"}");
    bytes.clear();
    CHECK(enkerli::base64Decode(r.last("enkerliTakeFile").text("b64"), bytes) && bytes.size() == fs::file_size(twirl / "cushion-wet.wav"), "a WAV read whole");

    // 3. Everything a page might try that must fail, each with an error and no bytes.
    std::puts("reaching out of the takes folders");
    struct Try { std::string path, file, why; };
    const std::vector<Try> tries = {
        { twirl.string(), "../../../../elsewhere/secret.txt", "dot-dot in the name" },
        { twirl.string(), "escape/secret.txt", "a folder that isn't lanes/ or state/" },
        { twirl.string(), "lanes/../take.json", "dot-dot after lanes/" },
        { twirl.string(), "secret.txt", "a link out of the take folder" },
        { twirl.string(), ".DS_Store", "a hidden file" },
        { twirl.string(), "/etc/passwd", "an absolute name" },
        { twirl.string(), "lanes\\cushion.json", "a backslash" },
        { outside.string(), "take.json", "a take folder outside the roots" },
        { (twirl / "..").string(), "take.mid", "a folder above the take" },
        { (twirl / ".." / ".." / ".." / ".." / "elsewhere").string(), "secret.txt", "dot-dot in the path" },
        { "relative/path", "take.json", "a relative path" },
        { "", "take.json", "no path" },
        { (root / "Twirl" / "not a take").string(), "x", "a folder that isn't a take" },
    };
    for (const Try& t : tries)
    {
        send(core, r, "enkerliTakeRead", "{\"path\":" + q(t.path) + ",\"file\":" + q(t.file) + "}");
        const Json a = r.last("enkerliTakeFile");
        CHECK(a.get("error").isString() && ! a.get("b64").isString(), "refused: %s", t.why.c_str());
    }

    // 4. Writing: curation.json only, a real one only, put in place whole.
    std::puts("writing a rating and tags");
    const std::string cur = "{\"format\":\"mtilt-take-curation\",\"formatVersion\":1,\"rating\":4,\"tags\":[\"warm\"],\"updatedAt\":\"2026-12-14T03:00:00Z\"}";
    send(core, r, "enkerliTakeWrite", "{\"path\":" + q(twirl.string()) + ",\"file\":\"curation.json\",\"text\":" + q(cur) + "}");
    CHECK(r.last("enkerliTakeWritten").get("ok").asBool(), "curation.json written");
    CHECK(slurp(twirl / "curation.json") == cur, "as sent");
    CHECK(! fs::exists(twirl / ".curation.json.tmp"), "no temporary file left");
    const std::string cur2 = "{\"format\":\"mtilt-take-curation\",\"formatVersion\":1,\"rating\":5,\"tags\":[],\"updatedAt\":\"2026-12-14T03:01:00Z\"}";
    send(core, r, "enkerliTakeWrite", "{\"path\":" + q(twirl.string()) + ",\"file\":\"curation.json\",\"text\":" + q(cur2) + "}");
    CHECK(r.last("enkerliTakeWritten").get("ok").asBool() && slurp(twirl / "curation.json") == cur2, "and replaced by a newer one");
    const std::string takeBefore = slurp(twirl / "take.json");
    const std::vector<Try> writes = {
        { twirl.string(), "take.json", "take.json is the piece's" },
        { twirl.string(), "lanes/cushion.json", "an add-on is the other piece's" },
        { twirl.string(), "../curation.json", "dot-dot" },
        { outside.string(), "curation.json", "outside the roots" },
    };
    for (const Try& t : writes)
    {
        send(core, r, "enkerliTakeWrite", "{\"path\":" + q(t.path) + ",\"file\":" + q(t.file) + ",\"text\":" + q(cur) + "}");
        const Json a = r.last("enkerliTakeWritten");
        CHECK(! a.get("ok").asBool() && a.get("error").isString(), "write refused: %s", t.why.c_str());
    }
    CHECK(slurp(twirl / "take.json") == takeBefore, "take.json untouched");
    CHECK(! fs::exists(outside / "curation.json"), "nothing written outside");
    send(core, r, "enkerliTakeWrite", "{\"path\":" + q(serpe.string()) + ",\"file\":\"curation.json\",\"text\":\"{\\\"format\\\":\\\"something-else\\\"}\"}");
    CHECK(! r.last("enkerliTakeWritten").get("ok").asBool() && ! fs::exists(serpe / "curation.json"), "only a take's rating and tags");
    send(core, r, "enkerliTakeWrite", "{\"path\":" + q(serpe.string()) + ",\"file\":\"curation.json\",\"text\":\"not json\"}");
    CHECK(! r.last("enkerliTakeWritten").get("ok").asBool(), "not JSON: refused");

    // 4b. Adding a sound the musicker brings (a DAW's render): a new file and a lane in lanes/musicker.json.
    std::puts("adding a render to a take");
    const std::string wav = enkerli::base64Encode((const uint8_t*) "RIFF....WAVEfmt ", 16);
    send(core, r, "enkerliTakeAddSound", "{\"path\":" + q(serpe.string()) + ",\"name\":\"/Users/x/Bounce: final.wav\",\"b64\":" + q(wav) + ",\"laneName\":\"Logic bounce\"}");
    Json added = r.last("enkerliTakeSoundAdded");
    CHECK(added.get("ok").asBool() && added.text("file") == "Bounce_ final.wav", "added under a plain name, got %s", added.text("file").c_str());
    CHECK(slurp(serpe / "Bounce_ final.wav") == "RIFF....WAVEfmt ", "the bytes as sent");
    Json lanesDoc = Json::parse(slurp(serpe / "lanes" / "musicker.json"));
    CHECK(lanesDoc.text("format") == "mtilt-take-lanes" && lanesDoc.get("lanes").size() == 1
          && lanesDoc.get("lanes")[0].text("role") == "render" && lanesDoc.get("lanes")[0].text("name") == "Logic bounce", "and a lane for it");
    send(core, r, "enkerliTakeAddSound", "{\"path\":" + q(serpe.string()) + ",\"name\":\"Bounce: final.wav\",\"b64\":" + q(wav) + "}");
    added = r.last("enkerliTakeSoundAdded");
    CHECK(added.text("file") == "Bounce_ final-2.wav" && Json::parse(slurp(serpe / "lanes" / "musicker.json")).get("lanes").size() == 2,
          "a second one beside it, never over it");
    send(core, r, "enkerliTakesList", "{}");
    CHECK(r.last("enkerliTakes").dump().find("lanes/musicker.json") != std::string::npos, "the listing shows the new lanes file");
    const std::vector<std::pair<std::string, std::string>> badAdds = {
        { "take.json", "a name that isn't a sound" },
        { "evil.sh", "a script" },
        { ".wav", "a name that is only an extension" },
    };
    for (const auto& b : badAdds)
    {
        send(core, r, "enkerliTakeAddSound", "{\"path\":" + q(serpe.string()) + ",\"name\":" + q(b.first) + ",\"b64\":" + q(wav) + "}");
        CHECK(! r.last("enkerliTakeSoundAdded").get("ok").asBool(), "refused: %s", b.second.c_str());
    }
    send(core, r, "enkerliTakeAddSound", "{\"path\":" + q(outside.string()) + ",\"name\":\"x.wav\",\"b64\":" + q(wav) + "}");
    CHECK(! r.last("enkerliTakeSoundAdded").get("ok").asBool() && ! fs::exists(outside / "x.wav"), "refused: outside the takes folders");
    send(core, r, "enkerliTakeAddSound", "{\"path\":" + q(serpe.string()) + ",\"name\":\"empty.wav\",\"b64\":\"\"}");
    CHECK(! r.last("enkerliTakeSoundAdded").get("ok").asBool() && ! fs::exists(serpe / "empty.wav"), "refused: an empty file");
    { std::ofstream(twirl / "lanes" / "musicker.json") << "{ broken"; }
    send(core, r, "enkerliTakeAddSound", "{\"path\":" + q(twirl.string()) + ",\"name\":\"r.wav\",\"b64\":" + q(wav) + "}");
    CHECK(! r.last("enkerliTakeSoundAdded").get("ok").asBool() && ! fs::exists(twirl / "r.wav"), "a broken lanes file is left alone, and no sound without its lane");
    fs::remove(twirl / "lanes" / "musicker.json");

    // 5. The session, the save dialog's name, the open dialog.
    std::puts("the session and the dialogs");
    send(core, r, "takePlayerRemember", "{\"take\":\"twirl-two-rings\"}");
    takeplayer::TakePlayerCore other;
    other.restoreSession(core.sessionState().c_str());
    Recorder r2;
    send(other, r2, "takePlayerHello", "null");
    CHECK(r2.last("takePlayerSession").text("take") == "twirl-two-rings", "the open take comes back with the project");
    other.restoreSession("not json");
    CHECK(other.take().empty(), "a broken session opens on nothing");
    send(core, r, "enkerliSaveFile", "{\"name\":\"../../evil/Two rings.mtilt-take.zip\",\"b64\":\"UEsFBgAAAAAAAAAAAAAAAAAAAAAAAA==\"}");
    CHECK(r.saved.size() == 1 && r.saved[0].first.find('/') == std::string::npos && r.saved[0].first[0] != '.' && r.saved[0].second == 22,
          "a save names a file, no folder: %s", r.saved.empty() ? "" : r.saved[0].first.c_str());
    send(core, r, "enkerliOpenFile", "{\"patterns\":\"*.zip\"}");
    CHECK(r.opened == "*.zip", "the open dialog asked for zips");
    CHECK(! core.handleWire("hello", 5, r), "anything else is not for the core");

    // 6. The default roots: none of these folders exist in a fresh HOME, so nothing is listed.
    enkerli::takes::setTakesRoots({});
    setenv("HOME", (tmp / "home").c_str(), 1);
    unsetenv("ENKERLI_TAKES_DIR");
    CHECK(enkerli::takes::takesRoots().empty(), "no takes folders yet: none listed");
    fs::create_directories(tmp / "home" / "Music" / "MTILT" / "Takes");
    fs::create_directories(tmp / "home" / "Music" / "Vane" / "Takes");
    CHECK(enkerli::takes::takesRoots().size() == 2, "the suite's and Vane's, got %zu", enkerli::takes::takesRoots().size());
    setenv("ENKERLI_TAKES_DIR", root.c_str(), 1);
    const auto rs = enkerli::takes::takesRoots();
    CHECK(rs.size() == 2 && rs[0] == fs::weakly_canonical(root), "ENKERLI_TAKES_DIR first");

    fs::remove_all(tmp);
    std::printf("%d checks, %d failures\n", gChecks, gFailures);
    return gFailures ? 1 : 0;
}
