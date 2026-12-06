/*
 * The host's position in quarter notes, from DPF's bar/beat/tick.
 *
 * Consort's clips are in quarter notes (the JUCE build used the host's PPQ).
 * DPF gives bar, beat and tick instead, and not with the same meaning in
 * every format (DPF 1fb9d03, read 2026-12-06):
 *
 *   - VST3, LV2, JACK: beats are the time signature's beat unit (eighths in
 *     6/8), so quarters = beats x 4 / beatType.
 *   - CLAP: DPF divides CLAP's song position (quarter notes) by the
 *     numerator, so its "beats" are already quarter notes whatever the
 *     denominator; scaling by 4 / beatType would be wrong in 6/8 (x 0.5).
 *     Bars are wrong there too in compound meters. Worth an upstream fix;
 *     until then the format decides.
 *
 * Kept free of DPF so it can be tested on its own.
 */

#ifndef ENKERLI_HOST_TIME_HPP_INCLUDED
#define ENKERLI_HOST_TIME_HPP_INCLUDED

namespace enkerli {

enum class BeatConvention { BeatUnit, QuarterNotes };

/** bar and beat are 1-based, as DPF gives them. */
inline double quartersFromBbt(int bar, int beat, double tick, double ticksPerBeat,
                              double beatsPerBar, double beatType, BeatConvention conv) noexcept
{
    if (ticksPerBeat <= 0.0 || beatsPerBar <= 0.0 || beatType <= 0.0)
        return 0.0;
    const double beats = (bar - 1) * beatsPerBar + (beat - 1) + tick / ticksPerBeat;
    return conv == BeatConvention::QuarterNotes ? beats : beats * 4.0 / beatType;
}

} // namespace enkerli

#endif
