/*
 * Sessions saved by the JUCE Consort, read by this one.
 *
 * Consort took over the JUCE build's identity (Enke/Arrg, com.enkerli.arranger),
 * so hosts hand it the state the JUCE build saved. That state is the session
 * itself, { "v": 1, "ui": …, "clip": … }, as raw bytes:
 *   AU and AUv3: the "jucePluginState" data (clap-wrapper passes it on);
 *   CLAP (clap-juce-extensions): the bytes alone;
 *   VST3: the bytes, then JUCE's private data: an int64 0, a ValueTree, its
 *         size as an int64 and "JUCEPrivateData". JSON holds no NUL, so the
 *         session ends at the first one.
 * DPF's CLAP reads its own stream instead (key, value, … split by NULs, see
 * DistrhoPluginCLAP.cpp's stateLoad). sessionFromJuce() writes the JUCE
 * session as that stream, with the session as the one state, "session".
 * Anything that is not a JUCE session (DPF's own stream starts "__dpf_") is
 * left alone: it returns false.
 */

#pragma once

#include <string>

namespace consort {

inline bool sessionFromJuce(const std::string& bytes, std::string& dpfStream)
{
    std::string::size_type start = 0;
    while (start < bytes.size() && (bytes[start] == ' ' || bytes[start] == '\t'
                                    || bytes[start] == '\n' || bytes[start] == '\r'))
        ++start;
    if (start >= bytes.size() || bytes[start] != '{')
        return false;

    std::string::size_type end = bytes.find('\0', start);
    if (end == std::string::npos)
        end = bytes.size();
    const std::string json = bytes.substr(start, end - start);
    // DPF ends its stream at 0xFE and splits it at NULs; UTF-8 has neither.
    if (json.find('\xfe') != std::string::npos || json.find('\xff') != std::string::npos)
        return false;

    dpfStream.clear();
    dpfStream.append("__dpf_state_begin__", 19).push_back('\0');
    dpfStream.append("session").push_back('\0');
    dpfStream.append(json).push_back('\0');
    dpfStream.append("__dpf_state_end__", 17).push_back('\0');
    return true;
}

} // namespace consort
