# Keeps GloriArp.app from hearing its own playback.
#
# GloriArp listens and plays at once. clap-wrapper's standalone listens to every
# MIDI input by default, so when GloriArp plays to a port that also comes back as
# an input (an IAC bus, or one port of a device), it hears what it plays, learns
# from it and plays it again: a feedback loop.
#
# This edits clap-wrapper's fetched copy of its CoreMIDI backend (in the build
# folder) so that an input is held back while the app plays to the other side of
# the same port: the same CoreMIDI entity, or, for another app's virtual ports,
# which have none, the same name. Listening on one port and playing on another
# goes on as before. When the outputs change, the inputs are looked at again, so a
# held-back input comes back once the app stops playing to its port.
#
# Run with -DCW_SOURCE=<clap-wrapper source dir>. Safe to run again: it looks for
# its own marker first. Each anchor must be found exactly as written, or nothing is
# changed and the build says so (CI then fails on the missing marker).

set(_file "${CW_SOURCE}/src/detail/standalone/macos/coremidi_backend.cpp")
if(NOT EXISTS "${_file}")
    message(WARNING "clap-wrapper-no-feedback: ${_file} not found; GloriArp.app may hear its own playback")
    return()
endif()

file(READ "${_file}" _src)
set(_marker "gloriarp: no input from a port it plays to")
string(FIND "${_src}" "${_marker}" _done)
if(NOT _done EQUAL -1)
    return()
endif()

# ── 1. openInputs: hold back the inputs that are the other side of an output ──
set(_old1 [=[  std::vector<std::string> openInputs(const std::vector<std::string> &ids) override
  {
]=])
set(_new1 [=[  std::vector<std::string> openInputs(const std::vector<std::string> &chosen) override
  {
    // gloriarp: no input from a port it plays to. what it plays would come back in,
    // be learned and be played again. the choice is kept, so that openOutputs() can
    // look at it again when the outputs change
    wantedInputs = chosen;
    std::vector<std::string> ids, heldBack;
    for (const auto &id : chosen)
    {
      const auto source{endpointWithId(id, true)};
      if (source != 0 && playsTo(source))
        heldBack.push_back(id);
      else
        ids.push_back(id);
    }

]=])

set(_old2 [=[      connected.push_back({id, source, std::move(parser)});
      opened.push_back(id);
    }
    return opened;
  }
]=])
set(_new2 [=[      connected.push_back({id, source, std::move(parser)});
      opened.push_back(id);
    }

    // held back, not failed: counted as open, so the host neither reports an error nor
    // keeps trying to open them
    for (const auto &id : heldBack)
    {
      LOGINFO("MIDI: not listening to '{}' while playing to the same port",
              connectedEndpointName(endpointWithId(id, true)));
      opened.push_back(id);
    }
    return opened;
  }
]=])

# ── 2. openOutputs: look at the chosen inputs again against the new outputs ───
set(_old3 [=[    std::lock_guard<std::mutex> guard(outputLock);
    outputDestinations = destinations;
    return opened;
  }
]=])
set(_new3 [=[    {
      std::lock_guard<std::mutex> guard(outputLock);
      outputDestinations = destinations;
    }

    // gloriarp: an input from a port now played to is let go, and one from a port no
    // longer played to comes back
    const auto chosen{wantedInputs};
    openInputs(chosen);
    return opened;
  }
]=])

# ── 3. the test, and the choice it is made against ───────────────────────────
set(_old4 [=[  MIDIClientRef client{0};
  MIDIPortRef inputPort{0}, outputPort{0};
]=])
set(_new4 [=[  // gloriarp: whether a source is the other side of a destination the app plays to:
  // the same entity (an IAC bus, one port of a device) or, for endpoints with no entity
  // (another app's virtual ports), the same name. [main-thread], as openOutputs() is,
  // so outputDestinations needs no lock here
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

  // the inputs last chosen, before any were held back
  std::vector<std::string> wantedInputs;

  MIDIClientRef client{0};
  MIDIPortRef inputPort{0}, outputPort{0};
]=])

foreach(_i 1 2 3 4)
    string(FIND "${_src}" "${_old${_i}}" _at)
    if(_at EQUAL -1)
        message(WARNING "clap-wrapper-no-feedback: clap-wrapper's CoreMIDI backend changed (anchor ${_i}); not patched, so GloriArp.app may hear its own playback")
        return()
    endif()
endforeach()

foreach(_i 1 2 3 4)
    string(REPLACE "${_old${_i}}" "${_new${_i}}" _src "${_src}")
endforeach()
file(WRITE "${_file}" "${_src}")
message(STATUS "clap-wrapper-no-feedback: GloriArp.app no longer listens to a port it plays to")
