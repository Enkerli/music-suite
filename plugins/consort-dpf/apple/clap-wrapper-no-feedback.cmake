# Keeps the Mac apps (GloriArp.app, Consort.app) from hearing their own playback.
#
# Both apps listen and play at once. clap-wrapper's standalone listens to every MIDI
# input by default, so when an app plays to a port that also comes back as an input
# (an IAC bus, or one port of a device), it hears what it plays: GloriArp learns from
# it and plays it again, Consort records or follows it. A feedback loop.
#
# This edits clap-wrapper's fetched copy of its CoreMIDI backend (in the build folder)
# so that what comes in from the other side of a port the app plays to is dropped: the
# same CoreMIDI entity, or, for another app's virtual ports, which have none, the same
# name. Listening on one port and playing on another goes on as before. The input stays
# connected and read, so dropping starts and stops at once whenever the outputs change.
#
# The plugin can turn the guard off and on again while the app runs ("listen anyway"),
# through a C function this adds to the app: enkerli_standalone_listen_to_own_port(int).
# The plugin finds it at run time (plugins/consort-dpf/core/StandaloneMidi.hpp); in a
# DAW there is none and nothing changes. Off by default: the guard holds until asked.
#
# Run with -DCW_SOURCE=<clap-wrapper source dir>. Safe to run again: it looks for its
# own marker first. Each anchor must be found exactly as written, or nothing is changed
# and the build says so (CI then fails on the missing marker).

set(_file "${CW_SOURCE}/src/detail/standalone/macos/coremidi_backend.cpp")
if(NOT EXISTS "${_file}")
    message(WARNING "clap-wrapper-no-feedback: ${_file} not found; the app may hear its own playback")
    return()
endif()

file(READ "${_file}" _src)
set(_marker "enkerli: no input from a port it plays to")
string(FIND "${_src}" "${_marker}" _done)
if(NOT _done EQUAL -1)
    return()
endif()

# ── 1. the switch, and each parser's mark ────────────────────────────────────
set(_old1 [=[// splits a byte stream into complete messages, one per source: running status expanded,
// sysex reassembled across packets, realtime bytes passed on where they arrive
struct MidiParser
{
  static constexpr size_t maxSysex{64 * 1024};
]=])
set(_new1 [=[// enkerli: no input from a port it plays to, unless the plugin asks to listen anyway.
// read on the MIDI thread, set from any thread
static std::atomic<bool> enkerliListenToOwnPort{false};

}  // namespace
}  // namespace freeaudio::clap_wrapper::standalone

// looked up by the plugin with dlsym (in a DAW there is none), so exported and kept
extern "C" __attribute__((visibility("default"), used)) void enkerli_standalone_listen_to_own_port(int on)
{
  freeaudio::clap_wrapper::standalone::enkerliListenToOwnPort.store(on != 0, std::memory_order_relaxed);
}

namespace freeaudio::clap_wrapper::standalone
{
namespace
{

// splits a byte stream into complete messages, one per source: running status expanded,
// sysex reassembled across packets, realtime bytes passed on where they arrive
struct MidiParser
{
  static constexpr size_t maxSysex{64 * 1024};

  // enkerli: this source is the other side of a port the app plays to. still parsed, so
  // it keeps its place in a message, but what it sends is dropped unless listening anyway
  std::atomic<bool> echo{false};
]=])

# ── 2. receive: drop what comes back from a port the app plays to ────────────
set(_old2 [=[    const auto out{[this](const uint8_t *data, size_t size) { onMessage(data, size); }};
]=])
set(_new2 [=[    const bool drop{parser->echo.load(std::memory_order_relaxed) &&
                    !enkerliListenToOwnPort.load(std::memory_order_relaxed)};
    const auto out{[this, drop](const uint8_t *data, size_t size) {
      if (!drop) onMessage(data, size);
    }};
]=])

# ── 3. openInputs: mark the inputs that are the other side of an output ──────
set(_old3 [=[      connected.push_back({id, source, std::move(parser)});
      opened.push_back(id);
    }
    return opened;
  }
]=])
set(_new3 [=[      connected.push_back({id, source, std::move(parser)});
      opened.push_back(id);
    }
    markEchoes();
    return opened;
  }
]=])

# ── 4. openOutputs: look at the inputs again against the new outputs ─────────
set(_old4 [=[    std::lock_guard<std::mutex> guard(outputLock);
    outputDestinations = destinations;
    return opened;
  }
]=])
set(_new4 [=[    {
      std::lock_guard<std::mutex> guard(outputLock);
      outputDestinations = destinations;
    }
    markEchoes();
    return opened;
  }
]=])

# ── 5. the test ──────────────────────────────────────────────────────────────
set(_old5 [=[  MIDIClientRef client{0};
  MIDIPortRef inputPort{0}, outputPort{0};
]=])
set(_new5 [=[  // enkerli: whether a source is the other side of a destination the app plays to: the
  // same entity (an IAC bus, one port of a device) or, for endpoints with no entity
  // (another app's virtual ports), the same name. [main-thread], as openOutputs() is, so
  // outputDestinations needs no lock here
  bool playsTo(MIDIEndpointRef source)
  {
    MIDIEntityRef entity{0};
    MIDIEndpointGetEntity(source, &entity);
    const auto name{stringProperty(source, kMIDIPropertyName)};
    for (auto destination : outputDestinations)
    {
      MIDIEntityRef other{0};
      MIDIEndpointGetEntity(destination, &other);
      if (entity != 0 && entity == other) return true;
      if (entity == 0 && other == 0 && !name.empty() &&
          name == stringProperty(destination, kMIDIPropertyName))
        return true;
    }
    return false;
  }

  // [main-thread]: marks each connected input by whether the app plays to its port
  void markEchoes()
  {
    for (auto &c : connected)
    {
      const bool echo{playsTo(c.source)};
      if (echo && !c.parser->echo.load(std::memory_order_relaxed))
        LOGINFO("MIDI: not hearing '{}' while playing to the same port",
                connectedEndpointName(c.source));
      c.parser->echo.store(echo, std::memory_order_relaxed);
    }
  }

  MIDIClientRef client{0};
  MIDIPortRef inputPort{0}, outputPort{0};
]=])

foreach(_i 1 2 3 4 5)
    string(FIND "${_src}" "${_old${_i}}" _at)
    if(_at EQUAL -1)
        message(WARNING "clap-wrapper-no-feedback: clap-wrapper's CoreMIDI backend changed (anchor ${_i}); not patched, so the app may hear its own playback")
        return()
    endif()
endforeach()

foreach(_i 1 2 3 4 5)
    string(REPLACE "${_old${_i}}" "${_new${_i}}" _src "${_src}")
endforeach()
file(WRITE "${_file}" "${_src}")
message(STATUS "clap-wrapper-no-feedback: the app no longer hears a port it plays to")
