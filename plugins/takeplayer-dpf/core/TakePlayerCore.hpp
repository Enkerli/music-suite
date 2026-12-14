/*
 * The Take Player's native side, without DPF (so tests/core_test.cpp can run
 * it on its own). The page does the playing, the drawing and the packing; this
 * answers what a page can't do for itself:
 *
 *   the suite library        enkerliLibraryList / Load / Save   (LibraryMessages.hpp, as every DPF shell)
 *   the takes folders        enkerliTakesList / Read / Write    (TakeMessages.hpp, LIBRARY_SPEC §8.4)
 *   files the musicker picks enkerliSaveFile { name, b64 }      a save dialog (a shared take, one HTML file)
 *                            enkerliOpenFile { patterns }       → fileOpened { name, b64 }  (a shared .zip)
 *   the session              takePlayerHello                    → takePlayerSession { take }
 *                            takePlayerRemember { take }        the take that is open, kept with the host's project
 *   playing into the host    takePlayerHost…                    (HostPlayback.hpp: the take's sound and MIDI on the host's clock)
 *
 * Messages arrive on the page's thread. Only host().render() runs on the audio thread.
 */
#ifndef TAKEPLAYER_CORE_HPP_INCLUDED
#define TAKEPLAYER_CORE_HPP_INCLUDED

#include "../../consort-dpf/core/Json.hpp"
#include "../../consort-dpf/core/LibraryMessages.hpp"
#include "../../consort-dpf/core/TakeMessages.hpp"
#include "HostPlayback.hpp"

#include <cstring>
#include <mutex>
#include <string>
#include <vector>

namespace takeplayer {

using enkerli::Json;

/** What the core asks of its shell (the DPF plugin, or a test). */
struct Shell
{
    virtual ~Shell() {}
    virtual void emit(const char* id, const std::string& payloadJson) = 0;
    virtual void saveFile(const std::string& name, const std::vector<uint8_t>& bytes) = 0;
    virtual void openFile(const std::string& patterns) = 0;
};

class TakePlayerCore
{
public:
    /** The session the host keeps: { "v": 1, "take": "<library item id or file>" }. */
    std::string sessionState() const
    {
        const std::lock_guard<std::mutex> lock(fMutex);
        Json o = Json::object();
        o.set("v", Json::number(1));
        o.set("take", Json::string(fTake));
        return o.dump();
    }

    void restoreSession(const char* text)
    {
        bool ok = false;
        const Json o = Json::parse(text, std::strlen(text), &ok);
        const std::lock_guard<std::mutex> lock(fMutex);
        fTake = ok && o.isObject() ? o.text("take") : std::string();
    }

    std::string take() const { const std::lock_guard<std::mutex> lock(fMutex); return fTake; }

    /** A file name the save dialog may suggest: no folders in it. */
    static std::string plainName(std::string name)
    {
        for (char& c : name)
            if (c == '/' || c == '\\' || c == ':' || c == '\0')
                c = '-';
        while (! name.empty() && name[0] == '.')
            name.erase(0, 1);
        return name.empty() ? std::string("take") : name.substr(0, 160);
    }

    bool handle(const std::string& id, const Json& p, Shell& shell)
    {
        if (id == "takePlayerHello")
        {
            Json o = Json::object();
            o.set("take", Json::string(take()));
            shell.emit("takePlayerSession", o.dump());
            return true;
        }
        if (id == "takePlayerRemember")
        {
            const std::lock_guard<std::mutex> lock(fMutex);
            fTake = p.text("take").substr(0, 400);
            return true;
        }
        if (id == "enkerliSaveFile")
        {
            std::vector<uint8_t> bytes;
            if (enkerli::base64Decode(p.text("b64"), bytes))
                shell.saveFile(plainName(p.text("name", "take")), bytes);
            return true;
        }
        if (id == "enkerliOpenFile") { shell.openFile(p.text("patterns", "*")); return true; }
        if (fHost.handle(id, p, [&](const char* rid, const std::string& json) { shell.emit(rid, json); })) return true;
        if (enkerli::suitelib::handleLibraryMessage(id, p, shell)) return true;
        if (enkerli::takes::handleTakeMessage(id, p, shell)) return true;
        return false;
    }

    /** "enkerli {"id":…, "payload":…}", as the page posts it. */
    bool handleWire(const char* msg, size_t length, Shell& shell)
    {
        static const char prefix[] = "enkerli ";
        const size_t n = sizeof prefix - 1;
        if (length < n || std::memcmp(msg, prefix, n) != 0)
            return false;
        bool ok = false;
        const Json m = Json::parse(msg + n, length - n, &ok);
        if (! ok || ! m.get("id").isString())
            return false;
        return handle(m.get("id").asString(), m.get("payload"), shell);
    }

    static std::string fileOpenedPayload(const std::string& name, const std::vector<uint8_t>& bytes)
    {
        Json o = Json::object();
        o.set("name", Json::string(name));
        o.set("b64", Json::string(enkerli::base64Encode(bytes.data(), bytes.size())));
        return o.dump();
    }

    HostPlayback& host() { return fHost; }

private:
    HostPlayback fHost;
    mutable std::mutex fMutex;
    std::string fTake;
};

} // namespace takeplayer

#endif
