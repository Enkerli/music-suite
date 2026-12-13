# Lets clap-wrapper's standalone run a plugin that has no audio ports at all.
#
# GloriArp is a note effect: MIDI in, MIDI out, no audio on the Mac. clap-wrapper's
# standalone only opens an audio device for a side the plugin has ports on, so for
# such a plugin it opens none and says "No audio input or output device is
# available" (Consort.app did). With no stream, process() never runs, and no MIDI
# moves either. consort-dpf/apple has the same script for Consort.
#
# This edits clap-wrapper's fetched copy (in the build folder) so that a plugin with
# neither inputs nor outputs still gets the output device as its clock, played
# silent: the host already silences outputs the plugin does not fill.
#
# Run with -DCW_SOURCE=<clap-wrapper source dir>. Safe to run again: it looks for
# its own marker first.

set(_file "${CW_SOURCE}/src/detail/standalone/standalone_host_audio.cpp")
if(NOT EXISTS "${_file}")
    message(WARNING "clap-wrapper-note-effect: ${_file} not found; GloriArp.app may find no audio device")
    return()
endif()

file(READ "${_file}" _src)
set(_marker "gloriarp: a note effect runs on the output device")
string(FIND "${_src}" "${_marker}" _done)
if(NOT _done EQUAL -1)
    return()
endif()

set(_old [=[  lastAudioError.clear();

  try
  {
    startAudioThreadOnImpl(inputDevice, inputChannels, useInput, outputDevice, outputChannels, useOutput,
                           reqSampleRate);]=])

set(_new [=[  lastAudioError.clear();

  // gloriarp: a note effect runs on the output device. a plugin with no audio ports
  // still needs a stream: its callback is the clock and carries the midi. it plays silent
  std::string clockDevice;
  if (numAudioInputs == 0 && numAudioOutputs == 0 && !useInput && !useOutput)
  {
    clockDevice = resolveOutputDevice(outputDevice);
    useOutput = isKnownDevice(clockDevice);
    if (useOutput) outputChannels = std::max<uint32_t>(outputChannels, 1);
  }
  const std::string &openOutput{clockDevice.empty() ? outputDevice : clockDevice};

  try
  {
    startAudioThreadOnImpl(inputDevice, inputChannels, useInput, openOutput, outputChannels, useOutput,
                           reqSampleRate);]=])

string(FIND "${_src}" "${_old}" _at)
if(_at EQUAL -1)
    message(WARNING "clap-wrapper-note-effect: clap-wrapper's startAudioThreadOn changed; not patched, so GloriArp.app may find no audio device")
    return()
endif()

string(REPLACE "${_old}" "${_new}" _src "${_src}")
file(WRITE "${_file}" "${_src}")
message(STATUS "clap-wrapper-note-effect: the standalone now opens the output device for a plugin with no audio ports")
