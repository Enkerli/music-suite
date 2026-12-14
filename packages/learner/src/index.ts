/**
 * @enkerli/learner — an offline pattern learner.
 *
 *   incoming MIDI ──ingest──► Clip ──Learner.observe──► LearnerModel ──generate──► take ──takeToSmf──► .mid
 *   (file, corpus, live)       (notes + chords)          (cells, stats)            (over any progression)
 *
 * See README.md for the design, the modes, and how live input and a DPF
 * plugin fit on top of this without a second engine.
 */
export * from "./types.js";
export { encodeTone, targetPc, toneLabel, chordShape, intervalFor, rootShift, type Tone, type Fn } from "./harmony.js";
export { clipToCells, cellRhythm, detectGrid, barTicks, MODEL_TPB, type Cell, type Hit, type CellTone, type Grid } from "./cells.js";
export { Learner, learn, serializeModel, parseModel, MODEL_KIND, MODEL_V, type LearnerModel, type LearnOptions, type StepStats } from "./model.js";
export { clipFromSmf, clipFromNotes, chordFromSymbol, spansFromBars, detectPerBar, readTimeSignature, type IngestOptions } from "./ingest.js";
export { generate, spell, type GenerateOptions, type GenerateResult } from "./generate.js";
export { voiceCompHit, voiceLineNote, nearestWithPc } from "./realize.js";
export { takeToSmf } from "./smf.js";
export { describeModel } from "./describe.js";
export { LiveSession, barToClip, chordSpansFromNotes, followedProgression, takeToLoop, tryChord, type CapturedBar, type CapturedNote, type LoopClip, type LoopNote, type LiveOptions, type LiveState, type TakeOptions } from "./live.js";
export { heardPhrase, replay, type HeardPhrase, type ReplayOptions, type ReplayResult, type ShapedNote } from "./replay.js";
export { GATES, GLIDE_MS, isGate, rhythmProblem, shapingOptions, type Gate, type Shaping } from "./shaping.js";
export {
  defaultModelName, slugify, uniqueName, wrapLearnerModel, unwrapLearnerModel, readModelText, itemFileName, isLearnerItem, serializeItem, distinctItems,
  wrapGloriArpStyle, wrapLearnerTake, nextTakeName, learnerSaveKind, MODEL_FORMAT, STYLE_FORMAT, TAKE_FORMAT, TAKE_V,
  type ReadModel, type ListedItem, type WrapModelOptions, type WrapStyleOptions, type WrapTakeOptions, type LearnerTake, type TakeSource,
} from "./library.js";
export { toStyleModel, mostHeardChord, type StyleExportOptions } from "./gloriarp.js";
export { playStyle, sampledSource, STYLE_SOURCE_BARS, type StyleTakeOptions } from "./style.js";
export {
  DIMENSIONS, SIGNALS, SIGNAL_STRENGTH, CHOICE_LOG_FORMAT, CHOICE_LOG_V,
  emptyLog, choiceStrength, checkChoice,
  fromProgGenieTransition, fromProgGenieRating, fromVersionPick, fromSpanMark, versionOption, fromTap, fromSlider, fromLibraryItem,
  contextSimilarity, profile, stability, wrapChoiceLog, unwrapChoiceLog,
  type Dimension, type Signal, type ChoiceOption, type ChoiceContext, type Choice, type ChoiceSpan, type ChoiceLog,
  type ProfileOptions, type OptionScore, type WrapChoiceLogOptions,
} from "./choice.js";
