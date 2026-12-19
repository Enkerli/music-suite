/*
 * A small JSON value: parse and write, enough for the page's messages
 * (apps/arranger/src/bridge-contract.js) and the session state. No framework.
 *
 * Numbers are doubles; objects keep their keys in order (written back as
 * read). Not for the audio thread: it allocates.
 */

#ifndef ENKERLI_JSON_HPP_INCLUDED
#define ENKERLI_JSON_HPP_INCLUDED

#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace enkerli {

class Json
{
public:
    enum class Type { kNull, kBool, kNumber, kString, kArray, kObject }; // k: X11 #defines Bool (Linux)

    Json() = default;
    static Json boolean(bool b) { Json j; j.fType = Type::kBool; j.fBool = b; return j; }
    static Json number(double d) { Json j; j.fType = Type::kNumber; j.fNumber = d; return j; }
    static Json string(std::string s) { Json j; j.fType = Type::kString; j.fString = std::move(s); return j; }
    static Json array() { Json j; j.fType = Type::kArray; return j; }
    static Json object() { Json j; j.fType = Type::kObject; return j; }

    Type type() const noexcept { return fType; }
    bool isNull() const noexcept { return fType == Type::kNull; }
    bool isObject() const noexcept { return fType == Type::kObject; }
    bool isArray() const noexcept { return fType == Type::kArray; }
    bool isNumber() const noexcept { return fType == Type::kNumber; }
    bool isString() const noexcept { return fType == Type::kString; }
    bool isBool() const noexcept { return fType == Type::kBool; }

    double asNumber(double fallback = 0.0) const noexcept { return fType == Type::kNumber ? fNumber : fallback; }
    bool asBool(bool fallback = false) const noexcept { return fType == Type::kBool ? fBool : fallback; }
    const std::string& asString() const noexcept { static const std::string empty; return fType == Type::kString ? fString : empty; }

    /** Array items (empty for anything else). */
    const std::vector<Json>& items() const noexcept { static const std::vector<Json> none; return fType == Type::kArray ? fItems : none; }
    size_t size() const noexcept { return fType == Type::kArray ? fItems.size() : fType == Type::kObject ? fMembers.size() : 0; }
    const Json& operator[](size_t i) const noexcept { return i < items().size() ? fItems[i] : null(); }

    /** An object's member, or null. */
    const Json& get(const char* key) const noexcept
    {
        if (fType == Type::kObject)
            for (const auto& m : fMembers)
                if (m.first == key)
                    return m.second;
        return null();
    }
    bool has(const char* key) const noexcept { return &get(key) != &null(); }

    /** An object's members in order (empty for anything else). */
    const std::vector<std::pair<std::string, Json>>& members() const noexcept
    {
        static const std::vector<std::pair<std::string, Json>> none;
        return fType == Type::kObject ? fMembers : none;
    }
    /** Takes a member out of an object; false when it wasn't there. */
    bool remove(const std::string& key)
    {
        for (auto it = fMembers.begin(); it != fMembers.end(); ++it)
            if (it->first == key) { fMembers.erase(it); return true; }
        return false;
    }

    double number(const char* key, double fallback) const noexcept { const Json& v = get(key); return v.isNumber() ? v.fNumber : fallback; }
    bool flag(const char* key, bool fallback) const noexcept { const Json& v = get(key); return v.isBool() ? v.fBool : fallback; }
    std::string text(const char* key, const std::string& fallback = std::string()) const { const Json& v = get(key); return v.isString() ? v.fString : fallback; }

    Json& push(Json v) { fType = Type::kArray; fItems.push_back(std::move(v)); return fItems.back(); }
    Json& set(const std::string& key, Json v)
    {
        fType = Type::kObject;
        for (auto& m : fMembers)
            if (m.first == key) { m.second = std::move(v); return m.second; }
        fMembers.emplace_back(key, std::move(v));
        return fMembers.back().second;
    }

    static const Json& null() noexcept { static const Json n; return n; }

    // ── Reading ────────────────────────────────────────────────────────────

    /** Parse `text`; on any error, `ok` is false and the result is null. */
    static Json parse(const char* text, size_t length, bool* ok = nullptr)
    {
        Parser p { text, text + length };
        Json v;
        bool good = p.value(v, 0);
        p.ws();
        good = good && p.at == p.end;
        if (ok != nullptr) *ok = good;
        return good ? v : Json();
    }
    static Json parse(const std::string& text, bool* ok = nullptr) { return parse(text.data(), text.size(), ok); }

    // ── Writing ────────────────────────────────────────────────────────────

    std::string dump() const { std::string out; write(out); return out; }

    void write(std::string& out) const
    {
        switch (fType)
        {
        case Type::kNull: out += "null"; break;
        case Type::kBool: out += fBool ? "true" : "false"; break;
        case Type::kNumber: writeNumber(out, fNumber); break;
        case Type::kString: writeString(out, fString); break;
        case Type::kArray:
            out += '[';
            for (size_t i = 0; i < fItems.size(); ++i) { if (i) out += ','; fItems[i].write(out); }
            out += ']';
            break;
        case Type::kObject:
            out += '{';
            for (size_t i = 0; i < fMembers.size(); ++i)
            {
                if (i) out += ',';
                writeString(out, fMembers[i].first);
                out += ':';
                fMembers[i].second.write(out);
            }
            out += '}';
            break;
        }
    }

    static void writeNumber(std::string& out, double d)
    {
        if (! std::isfinite(d)) { out += "null"; return; }
        char buf[32];
        if (d == std::floor(d) && std::fabs(d) < 1e15)
            std::snprintf(buf, sizeof buf, "%.0f", d);
        else
            std::snprintf(buf, sizeof buf, "%.17g", d);
        // A locale with a decimal comma must not leak into JSON.
        for (char* c = buf; *c; ++c) if (*c == ',') *c = '.';
        out += buf;
    }

    static void writeString(std::string& out, const std::string& s)
    {
        out += '"';
        for (size_t i = 0; i < s.size(); ++i)
        {
            const unsigned char c = (unsigned char) s[i];
            // U+2028/2029 are fine in JSON but end a line in older JavaScript, and
            // the shell evaluates what it writes: escape them.
            if (c == 0xE2 && i + 2 < s.size() && (unsigned char) s[i + 1] == 0x80
                && ((unsigned char) s[i + 2] == 0xA8 || (unsigned char) s[i + 2] == 0xA9))
            {
                out += (unsigned char) s[i + 2] == 0xA8 ? "\\u2028" : "\\u2029";
                i += 2;
                continue;
            }
            switch (c)
            {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            default:
                if (c < 0x20) { char buf[8]; std::snprintf(buf, sizeof buf, "\\u%04x", c); out += buf; }
                else out += (char) c;
            }
        }
        out += '"';
    }

private:
    struct Parser
    {
        const char* at;
        const char* end;

        void ws() { while (at < end && (*at == ' ' || *at == '\t' || *at == '\n' || *at == '\r')) ++at; }
        bool lit(const char* s) { const size_t n = std::strlen(s); if ((size_t) (end - at) < n || std::memcmp(at, s, n) != 0) return false; at += n; return true; }

        bool value(Json& v, int depth)
        {
            if (depth > 256) return false;
            ws();
            if (at >= end) return false;
            switch (*at)
            {
            case 'n': return lit("null") && (v = Json(), true);
            case 't': return lit("true") && (v = boolean(true), true);
            case 'f': return lit("false") && (v = boolean(false), true);
            case '"': { std::string s; if (! str(s)) return false; v = string(std::move(s)); return true; }
            case '[':
            {
                ++at; v = array(); ws();
                if (at < end && *at == ']') { ++at; return true; }
                for (;;)
                {
                    Json item;
                    if (! value(item, depth + 1)) return false;
                    v.fItems.push_back(std::move(item));
                    ws();
                    if (at < end && *at == ',') { ++at; continue; }
                    if (at < end && *at == ']') { ++at; return true; }
                    return false;
                }
            }
            case '{':
            {
                ++at; v = object(); ws();
                if (at < end && *at == '}') { ++at; return true; }
                for (;;)
                {
                    ws();
                    std::string key;
                    if (at >= end || *at != '"' || ! str(key)) return false;
                    ws();
                    if (at >= end || *at != ':') return false;
                    ++at;
                    Json item;
                    if (! value(item, depth + 1)) return false;
                    v.fMembers.emplace_back(std::move(key), std::move(item));
                    ws();
                    if (at < end && *at == ',') { ++at; continue; }
                    if (at < end && *at == '}') { ++at; return true; }
                    return false;
                }
            }
            default: return num(v);
            }
        }

        bool num(Json& v)
        {
            const char* const start = at;
            if (at < end && (*at == '-' || *at == '+')) ++at;
            while (at < end && ((*at >= '0' && *at <= '9') || *at == '.' || *at == 'e' || *at == 'E' || *at == '-' || *at == '+')) ++at;
            if (at == start) return false;
            const std::string s(start, at);
            // strtod follows the C locale's decimal point; the plugin never changes it.
            char* stop = nullptr;
            const double d = std::strtod(s.c_str(), &stop);
            if (stop == s.c_str() || *stop != '\0') return false;
            v = number(d);
            return true;
        }

        static void utf8(std::string& out, uint32_t cp)
        {
            if (cp < 0x80) out += (char) cp;
            else if (cp < 0x800) { out += (char) (0xC0 | (cp >> 6)); out += (char) (0x80 | (cp & 0x3F)); }
            else if (cp < 0x10000) { out += (char) (0xE0 | (cp >> 12)); out += (char) (0x80 | ((cp >> 6) & 0x3F)); out += (char) (0x80 | (cp & 0x3F)); }
            else { out += (char) (0xF0 | (cp >> 18)); out += (char) (0x80 | ((cp >> 12) & 0x3F)); out += (char) (0x80 | ((cp >> 6) & 0x3F)); out += (char) (0x80 | (cp & 0x3F)); }
        }

        bool hex4(uint32_t& cp)
        {
            if (end - at < 4) return false;
            cp = 0;
            for (int i = 0; i < 4; ++i)
            {
                const char c = *at++;
                cp <<= 4;
                if (c >= '0' && c <= '9') cp |= (uint32_t) (c - '0');
                else if (c >= 'a' && c <= 'f') cp |= (uint32_t) (c - 'a' + 10);
                else if (c >= 'A' && c <= 'F') cp |= (uint32_t) (c - 'A' + 10);
                else return false;
            }
            return true;
        }

        bool str(std::string& out)
        {
            ++at; // the opening quote
            while (at < end)
            {
                const char c = *at++;
                if (c == '"') return true;
                if (c != '\\') { out += c; continue; }
                if (at >= end) return false;
                const char e = *at++;
                switch (e)
                {
                case '"': out += '"'; break;
                case '\\': out += '\\'; break;
                case '/': out += '/'; break;
                case 'b': out += '\b'; break;
                case 'f': out += '\f'; break;
                case 'n': out += '\n'; break;
                case 'r': out += '\r'; break;
                case 't': out += '\t'; break;
                case 'u':
                {
                    uint32_t cp;
                    if (! hex4(cp)) return false;
                    if (cp >= 0xD800 && cp < 0xDC00 && end - at >= 6 && at[0] == '\\' && at[1] == 'u')
                    {
                        at += 2;
                        uint32_t lo;
                        if (! hex4(lo)) return false;
                        if (lo >= 0xDC00 && lo < 0xE000) cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00);
                        else { utf8(out, 0xFFFD); cp = lo; }
                    }
                    utf8(out, cp);
                    break;
                }
                default: return false;
                }
            }
            return false;
        }
    };

    Type fType = Type::kNull;
    bool fBool = false;
    double fNumber = 0.0;
    std::string fString;
    std::vector<Json> fItems;
    std::vector<std::pair<std::string, Json>> fMembers;
};

// ── Base64 (the page's files: enkerliSaveFile, fileOpened) ──────────────────

inline bool base64Decode(const std::string& in, std::vector<uint8_t>& out)
{
    static int8_t table[256];
    static bool init = false;
    if (! init)
    {
        std::memset(table, -1, sizeof table);
        const char* const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        for (int i = 0; i < 64; ++i) table[(unsigned char) a[i]] = (int8_t) i;
        table[(unsigned char) '-'] = 62; table[(unsigned char) '_'] = 63; // URL-safe too
        init = true;
    }
    out.clear();
    out.reserve(in.size() * 3 / 4);
    uint32_t acc = 0;
    int bits = 0;
    for (const unsigned char c : in)
    {
        if (c == '=' || c == '\n' || c == '\r' || c == ' ') continue;
        const int v = table[c];
        if (v < 0) return false;
        acc = (acc << 6) | (uint32_t) v;
        bits += 6;
        if (bits >= 8) { bits -= 8; out.push_back((uint8_t) ((acc >> bits) & 0xFF)); }
    }
    return true;
}

inline std::string base64Encode(const uint8_t* data, size_t size)
{
    static const char* const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string out;
    out.reserve((size + 2) / 3 * 4);
    size_t i = 0;
    for (; i + 2 < size; i += 3)
    {
        const uint32_t n = (uint32_t) data[i] << 16 | (uint32_t) data[i + 1] << 8 | data[i + 2];
        out += a[n >> 18]; out += a[(n >> 12) & 63]; out += a[(n >> 6) & 63]; out += a[n & 63];
    }
    if (i < size)
    {
        uint32_t n = (uint32_t) data[i] << 16;
        if (i + 1 < size) n |= (uint32_t) data[i + 1] << 8;
        out += a[n >> 18]; out += a[(n >> 12) & 63];
        out += i + 1 < size ? a[(n >> 6) & 63] : '=';
        out += '=';
    }
    return out;
}

} // namespace enkerli

#endif // ENKERLI_JSON_HPP_INCLUDED
