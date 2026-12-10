/**
 * The why in words (docs/CONSORT_DESIGN_ANSWERS.md §7): a headline per version, the differences between
 * two versions, and the trace grouped by phrase with a sentence for each group. Words first, numbers on
 * demand: the numbers stay in the meters and the trace's rows.
 */
import { shapeOf, shapeHeadline, spiceMetrics, voiceLeadingSummary, leadIndex, ROLE_WORDS } from "@enkerli/arrange";
import { TECHNIQUE_CHOICES } from "./settings.js";

/** Each voicing technique's name on the page ("drop 2"), for the trace's sentences and the comparisons. */
export const TECH_WORDS = Object.fromEntries(Object.values(TECHNIQUE_CHOICES).flat());
Object.assign(TECH_WORDS, {
  augmented: "augmented triads", fifths: "open fifths", "upper-triad": "upper-structure triads", pedal: "a pedal",
  "soli-passing": "passing chords", "bb-passing": "passing chords", melody: "the melody alone",
});
export const techWord = (t) => TECH_WORDS[t] ?? t;

const pc = (x) => `${Math.round(x * 100)}%`;

/** What the parts with a role (not voiced) do, in words, for a headline: "Baritone: walking bass". */
export function roleLines(parts, roles = {}) {
  if (!parts) return [];
  const li = leadIndex(parts);
  return parts.filter((p, i) => i !== li && roles[p.id] && roles[p.id] !== "voiced").map((p) => `${p.name}: ${ROLE_WORDS[roles[p.id]] ?? roles[p.id]}`);
}

/** A version's shape and a measure of its planing (when its candidates are still there; a restored session's aren't). */
export function measuresOf(result, frames) {
  const shape = shapeOf(result, frames);
  let planed;
  try { if (result.candidates?.length) planed = spiceMetrics(result, leadIndex(result.parts.map((p) => p.part))).planed; } catch { /* no candidates */ }
  return { shape, planed };
}

/** A version in one sentence (§7.1), from the arrangement as voiced and the roles its parts play. */
export function headlineOf(result, frames, roles = []) {
  if (!frames?.length) return "";
  const { shape, planed } = measuresOf(result, frames);
  return shapeHeadline(shape, { techniques: result.trace.summary.techniques, planed, roles });
}

/** The four meters of a card (§6.2), in the same order on every card: each { label, value 0-1, text, target? }. */
export function metersOf(shape, changes, targets = {}) {
  const vl = changes ? voiceLeadingSummary(changes) : null;
  return [
    { id: "tension", label: "Tension", value: Math.min(1, shape.outsideChord / 0.3), text: `${pc(shape.outsideChord)} outside the chord`, target: targets.tension },
    { id: "with", label: "Moving with the melody", value: shape.withLead, text: pc(shape.withLead), target: targets.with },
    { id: "rests", label: "Rests", value: shape.resting, text: pc(shape.resting), target: targets.rests },
    ...(vl ? [{ id: "smooth", label: "Smoothness", value: Math.max(0, 1 - vl.meanSemis / 6), text: `${vl.meanSemis.toFixed(1)} semitones a move` }] : []),
  ];
}

const topTechniques = (techniques) => Object.entries(techniques ?? {}).filter(([t]) => t !== "melody").sort((a, b) => b[1] - a[1]);

/**
 * Two versions' differences in words (§6.2): "2 moves less with the melody (40% vs 57%), uses drop 2 where 1
 * uses close, rests more (20% vs 3%)." a and b: { n (as numbered), shape, techniques, meanSemis? }.
 */
export function compareWords(a, b) {
  const bits = [];
  const cmp = (key, more, less, min = 0.06) => {
    const d = b.shape[key] - a.shape[key];
    if (Math.abs(d) < min) return;
    bits.push(`${d > 0 ? more : less} (${pc(b.shape[key])} vs ${pc(a.shape[key])})`);
  };
  cmp("withLead", "moves more with the melody", "moves less with the melody");
  cmp("outsideChord", "has more notes outside the chord", "has fewer notes outside the chord", 0.03);
  cmp("resting", "rests more", "rests less");
  cmp("held", "holds more", "holds less");
  const ta = topTechniques(a.techniques)[0]?.[0], tb = topTechniques(b.techniques)[0]?.[0];
  if (ta && tb && ta !== tb) bits.push(`uses ${techWord(tb)} where ${a.n} uses ${techWord(ta)}`);
  if (a.meanSemis !== undefined && b.meanSemis !== undefined && Math.abs(a.meanSemis - b.meanSemis) >= 0.3) {
    bits.push(`${b.meanSemis < a.meanSemis ? "is smoother" : "leaps more"} (${b.meanSemis.toFixed(1)} vs ${a.meanSemis.toFixed(1)} semitones a move)`);
  }
  return bits.length ? `${b.n} ${bits.join(", ")}.` : `${a.n} and ${b.n} are close: the same shape within a few points, the same main voicing.`;
}

/**
 * A version's trace grouped by phrase (§7.3): by four bars when there is no phrase information. Each group:
 * { first, last (bars), sentence, rows (indices into the trace) }. bar(tick) gives a tick's bar number.
 */
export function traceGroups(trace, bar, size = 4) {
  const groups = [];
  trace.forEach((t, i) => {
    const b = bar(t.tick);
    const start = Math.max(0, Math.floor((b - 1) / size)) * size + 1;
    let g = groups[groups.length - 1];
    if (!g || g.start !== start) { g = { start, first: b, last: b, rows: [] }; groups.push(g); }
    g.last = b;
    g.rows.push(i);
  });
  for (const g of groups) {
    const count = {};
    for (const i of g.rows) { const t = trace[i].technique; count[t] = (count[t] ?? 0) + 1; }
    const ranked = Object.entries(count).filter(([t]) => t !== "melody").sort((a, b) => b[1] - a[1]);
    const runnerUps = g.rows.filter((i) => trace[i].runnerUp).length;
    const times = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
    const [top, ...rest] = ranked;
    let s;
    if (!top) s = "The melody alone.";
    else if (top[1] === g.rows.length) s = `${cap(techWord(top[0]))} throughout.`;
    else s = `Mostly ${techWord(top[0])}${rest.length ? `, with ${rest.slice(0, 3).map(([t, n]) => `${techWord(t)} ${times(n)}`).join(", ")}` : ""}.`;
    if (runnerUps) s += runnerUps === g.rows.length && runnerUps > 1 ? " Every one had a close second." : ` ${runnerUps} had a close second.`;
    g.sentence = s;
  }
  return groups;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
