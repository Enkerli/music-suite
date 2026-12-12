import { useEffect, useRef, useState } from 'react';
import { allStyleNames, importStyleFromJson } from '../lib/gloriarp-clip';
import type { GrooveClipRequest } from '../lib/gloriarp-clip';
import { bridge, IN_PLUGIN, b64ToBytes } from '../lib/juce-bridge';
import { createKnob } from '@enkerli/ui/knob';
import { STYLES_CHANGED } from '../lib/suite-library';

/**
 * A knob as a React island (docs/DESIGN_AGENT_ANSWERS.md §3 — "a slider
 * that looks like a knob") — same wrap-a-vanilla-component pattern as
 * SharedFrame.tsx's GlobalClusterMount: mount once, sync live value
 * changes in a second effect, route onChange through a ref so the mount
 * effect never needs to re-run just because a fresh closure came in.
 */
function KnobField({ value, onChange, label, hue, format, title }: {
  value: number; onChange: (v: number) => void; label: string; hue: string;
  format: (v: number) => string; title?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<ReturnType<typeof createKnob> | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    knobRef.current = createKnob(hostRef.current!, {
      min: 0, max: 1, step: 0.01, value, label, hue, format,
      onChange: (v) => onChangeRef.current(v),
    });
    return () => knobRef.current?.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mounts once; value syncs below
  }, []);
  useEffect(() => {
    if (knobRef.current && knobRef.current.value !== value) knobRef.current.update({ value });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <div ref={hostRef} className="mc-knob-field" title={title} />;
}

interface GrooveGeneratorProps {
  onGenerate: (req: GrooveClipRequest) => void;
  /** Leadsheet text of the currently selected clip, for one-tap reuse. */
  selectedLeadsheet?: string;
  /** Learn the selected clip as a style under the given name; returns the
   *  saved name on success, throws with a human-readable reason otherwise. */
  onLearnStyle?: (name: string) => string;
  /** Learn the selected clip's WHOLE variant family (VP intensity siblings,
   *  density/quantize variants…) as one style MODEL — statistics across the
   *  family instead of one throwaway single-take model per clip. */
  onLearnFamilyStyle?: (name: string) => string;
  /** Size of the selected clip's variant family (1 = no siblings yet). */
  familySize?: number;
  /** Generate a density family (×¼…×1½) from a style MODEL in one action,
   *  saved as sibling clips; resolves to a summary, throws if the chosen
   *  style is a single phrase (nothing to resample density from). */
  onGenerateVariants?: (req: GrooveClipRequest) => Promise<string>;
  /** Whether a clip is selected (enables the learn action). */
  hasSelectedClip?: boolean;
}

/**
 * The GloriArp panel: a prog goes in, an accompaniment comes out — as a
 * regular clip, so the plugin's host-synced playback (and the iPad share
 * sheet) apply to it like any other. Sits beside the progression generator.
 *
 * "Learn" (docs/GLORIARP_NEXT.md slice C): the selected clip becomes a
 * style — curated capture through extractPhrase, persisted locally, offered
 * in the same dropdown as the bundled styles.
 */
export function GrooveGenerator({
  onGenerate, selectedLeadsheet, onLearnStyle, onLearnFamilyStyle, familySize = 0,
  onGenerateVariants, hasSelectedClip,
}: GrooveGeneratorProps) {
  const [expanded, setExpanded] = useState(false);
  const [progression, setProgression] = useState('Dm7 | G7 | Cmaj7 | A7');
  const [styleNames, setStyleNames] = useState<string[]>(() => allStyleNames());
  const [style, setStyle] = useState('walking-bass');
  const [rhythm, setRhythm] = useState('');
  const [seed, setSeed] = useState(42);
  const [bpm, setBpm] = useState(120);
  const [gate, setGate] = useState('');
  const [dynamics, setDynamics] = useState(0);
  const [rests, setRests] = useState(0);
  const [anticipation, setAnticipation] = useState(0);
  const [variety, setVariety] = useState(0);
  const [pocket, setPocket] = useState(0);
  const [inflect, setInflect] = useState(0);
  const [pass, setPass] = useState(0);
  // Continuous mutation (docs/GLORIARP_NEXT.md §3e/§3f) — independent
  // per-pass re-roll of each dimension, plus slide promotion. Collapsed by
  // default (morphExpanded): 6 more controls would clutter the common path,
  // and none of them matter until `pass` is actually stepping through takes.
  const [morphExpanded, setMorphExpanded] = useState(false);
  const [morphNotes, setMorphNotes] = useState(0);
  const [morphPocket, setMorphPocket] = useState(0);
  const [morphRests, setMorphRests] = useState(0);
  const [morphAccents, setMorphAccents] = useState(0);
  const [slide, setSlide] = useState(0);
  const [glideMs, setGlideMs] = useState(120);
  const [learnName, setLearnName] = useState('');
  const [learnMsg, setLearnMsg] = useState('');
  const [importMsg, setImportMsg] = useState('');
  const [variantsMsg, setVariantsMsg] = useState('');
  const [variantsBusy, setVariantsBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const importJsonText = (text: string, filename: string) => {
    const name = filename.replace(/\.json$/i, '');
    try {
      const kind = importStyleFromJson(text, name);
      setStyleNames(allStyleNames());
      setStyle(name);
      setImportMsg(`⬆ imported "${name}" — a ${kind === 'model' ? 'style MODEL' : 'source phrase'}`);
    } catch (err) {
      setImportMsg(`✗ import "${filename}": ${err instanceof Error ? err.message : err}`);
    }
  };

  // Plugin: the native picker answers bridge.openFile('*.json') with a
  // fileOpened event ({ name, b64 }). Only .json is ours — .mid imports are
  // handled by MidiCurator's own fileOpened listener. Hooks must sit above
  // the collapsed-state early return (hooks order is per-render).
  const importJsonRef = useRef(importJsonText);
  importJsonRef.current = importJsonText;
  useEffect(() => {
    if (!IN_PLUGIN) return;
    return bridge.on('fileOpened', (data) => {
      const { name, b64 } = (data ?? {}) as { name?: string; b64?: string };
      if (!name || !b64 || !/\.json$/i.test(name)) return;
      importJsonRef.current(new TextDecoder().decode(b64ToBytes(b64)), name);
    });
  }, []);

  // A style taken from the suite library panel joins the list and is picked.
  useEffect(() => {
    const onStyles = (e: Event) => {
      const name = (e as CustomEvent<{ name?: string }>).detail?.name;
      setStyleNames(allStyleNames());
      if (name) { setStyle(name); setExpanded(true); }
    };
    window.addEventListener(STYLES_CHANGED, onStyles);
    return () => window.removeEventListener(STYLES_CHANGED, onStyles);
  }, []);

  if (!expanded) {
    return (
      <button className="mc-btn--gen-toggle" onClick={() => setExpanded(true)}>
        + GloriArp groove
      </button>
    );
  }

  const feelNum = (label: string, value: number, set: (v: number) => void) => (
    <label className="mc-groove-gen__feel">
      {label}
      <input
        type="number" min={0} max={1} step={0.1} value={value}
        onChange={e => set(Math.min(1, Math.max(0, Number(e.target.value) || 0)))}
        className="mc-groove-gen__num"
      />
    </label>
  );

  const pct = (v: number) => `${Math.round(v * 100)}%`;

  /** The morph/slide fields, only included when nonzero — same
   *  spreading discipline as the rest of this component's request
   *  builders, and matches the engine's own "0/undefined = off" contract. */
  const morphFields = () => ({
    ...(morphNotes ? { morphNotes } : {}),
    ...(morphPocket ? { morphPocket } : {}),
    ...(morphRests ? { morphRests } : {}),
    ...(morphAccents ? { morphAccents } : {}),
    ...(slide ? { slide, glideMs } : {}),
  });
  /** Whether any of the blanket-aliased trio (notes/pocket/rests) was set —
   *  when it hasn't, and a take is requested, default to morph:1 so "take N"
   *  alone still visibly differs per pass (the original, pre-slider
   *  behavior); an explicit slider value always overrides that default. */
  const anyAliasableMorph = () => !!(morphNotes || morphPocket || morphRests);

  const learn = (fn: ((name: string) => string) | undefined, kind: 'clip' | 'family') => {
    if (!fn) return;
    const name = learnName.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
    if (!name) { setLearnMsg('give the style a name first'); return; }
    try {
      const saved = fn(name);
      setStyleNames(allStyleNames());
      setStyle(saved);
      setLearnName('');
      setLearnMsg(kind === 'family'
        ? `☆ learned "${saved}" from the whole variant family (${familySize} clip${familySize === 1 ? '' : 's'}) — a style MODEL, sampled fresh per pass`
        : `☆ learned "${saved}" — it's in the style list now`);
    } catch (err) {
      setLearnMsg(err instanceof Error ? err.message : 'could not learn from this clip');
    }
  };

  const generateVariants = async () => {
    if (!onGenerateVariants) return;
    setVariantsBusy(true);
    setVariantsMsg('');
    try {
      const summary = await onGenerateVariants({
        progression, style, seed, bpm,
        ...(rhythm.trim() ? { rhythm: rhythm.trim() } : {}),
        ...(gate ? { gate } : {}),
        ...(dynamics ? { dynamics } : {}),
        ...(rests ? { rests } : {}),
        ...(anticipation ? { anticipation } : {}),
        ...(variety ? { variety } : {}),
        ...(pocket ? { pocket } : {}),
        ...(inflect ? { inflect } : {}),
        ...morphFields(),
      });
      setVariantsMsg(`✓ ${summary}`);
    } catch (err) {
      setVariantsMsg(`✗ ${err instanceof Error ? err.message : 'could not generate variants'}`);
    } finally {
      setVariantsBusy(false);
    }
  };

  /** Import a phrase.json or style-model.json (msuite style learn / accompany
   *  --phrase-out, a workspace export, another MIDIcurator's export…) — the
   *  same contracts every GloriArp surface reads and writes, so this closes
   *  the loop: capture here, learn on the CLI from a whole corpus, bring the
   *  model back, or vice versa. */
  const importFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => importJsonText(String(reader.result), file.name);
    reader.readAsText(file);
  };

  return (
    <div className="mc-progression-gen mc-groove-gen">
      <div className="mc-progression-gen__row">
        <input
          type="text"
          value={progression}
          onChange={e => setProgression(e.target.value)}
          placeholder="Dm7 | G7 | Cmaj7 | A7"
          aria-label="Progression (bar notation)"
          className="mc-groove-gen__text"
        />
      </div>
      {selectedLeadsheet && selectedLeadsheet.trim() && selectedLeadsheet !== progression && (
        <div className="mc-progression-gen__row">
          <button
            className="mc-groove-gen__from-clip"
            onClick={() => setProgression(selectedLeadsheet)}
            title="Use the selected clip's leadsheet as the progression"
          >
            ⤷ from selected clip
          </button>
        </div>
      )}
      <div className="mc-progression-gen__row">
        <select
          value={style}
          onChange={e => setStyle(e.target.value)}
          aria-label="Style"
          className="mc-progression-gen__select"
        >
          {styleNames.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select
          value={gate}
          onChange={e => setGate(e.target.value)}
          aria-label="Gate"
          className="mc-progression-gen__select"
        >
          <option value="">gate: default</option>
          <option value="staccato">staccato</option>
          <option value="tenuto">tenuto</option>
          <option value="legato">legato</option>
          <option value="mixed">mixed</option>
        </select>
      </div>
      <div className="mc-progression-gen__row">
        <input
          type="text"
          value={rhythm}
          onChange={e => setRhythm(e.target.value)}
          placeholder="rhythm UPI, e.g. E(3,8) — optional"
          aria-label="Rhythm (UPI, optional)"
          className="mc-groove-gen__text"
        />
      </div>
      <div className="mc-progression-gen__row">
        <label className="mc-groove-gen__feel">
          seed
          <input
            type="number" min={0} step={1} value={seed}
            onChange={e => setSeed(Math.max(0, Math.round(Number(e.target.value) || 0)))}
            className="mc-groove-gen__num"
          />
        </label>
        <label className="mc-groove-gen__feel">
          bpm
          <input
            type="number" min={20} max={300} step={1} value={bpm}
            onChange={e => setBpm(Math.min(300, Math.max(20, Math.round(Number(e.target.value) || 120))))}
            className="mc-groove-gen__num"
          />
        </label>
        <label className="mc-groove-gen__feel" title="Loop-pass to render (with variety/pocket, each pass is a take — the cheap variant axis)">
          take
          <input
            type="number" min={0} step={1} value={pass}
            onChange={e => setPass(Math.max(0, Math.round(Number(e.target.value) || 0)))}
            className="mc-groove-gen__num"
          />
        </label>
      </div>
      <div className="mc-progression-gen__row">
        {feelNum('dyn', dynamics, setDynamics)}
        {feelNum('rests', rests, setRests)}
        {feelNum('push', anticipation, setAnticipation)}
      </div>
      <div className="mc-progression-gen__row">
        {feelNum('vary', variety, setVariety)}
        {feelNum('pocket', pocket, setPocket)}
        {feelNum('inflect', inflect, setInflect)}
      </div>
      <div className="mc-progression-gen__row">
        <button
          className="mc-groove-gen__from-clip"
          onClick={() => setMorphExpanded(v => !v)}
          aria-expanded={morphExpanded}
          title="Continuous mutation: re-roll each dimension independently per take, instead of a wholesale regenerate"
        >
          {morphExpanded ? '▾' : '▸'} morph (per-take mutation)
        </button>
      </div>
      {morphExpanded && (
        <>
          {/* Four knobs, one dial row (docs/DESIGN_AGENT_ANSWERS.md §3) —
              each dimension gets its own --es-dim-* hue from the Vane
              vocabulary, "slide" being the one exact name match. */}
          <div className="mc-progression-gen__row mc-knob-row">
            <KnobField label="notes" value={morphNotes} onChange={setMorphNotes} hue="var(--es-dim-vel)" format={pct}
              title="Re-roll note choice (passing tones, octave pops, chord-tone reselection) this much per take" />
            <KnobField label="pocket" value={morphPocket} onChange={setMorphPocket} hue="var(--es-dim-pressure)" format={pct}
              title="Re-roll timing/dynamics micro-variation this much per take" />
            <KnobField label="rests" value={morphRests} onChange={setMorphRests} hue="var(--es-dim-expr)" format={pct}
              title="Re-roll WHICH steps drop this much per take" />
            <KnobField label="accents" value={morphAccents} onChange={setMorphAccents} hue="var(--es-dim-bend)" format={pct}
              title="Re-roll inflect's own articulation choices (sforzando/marcato, staccato/tenuto) and slide promotion this much per take — needs inflect > 0" />
          </div>
          {/* slide is a real 0..1 PROBABILITY (an eligible legato transition
              becomes an audible portamento glide), not literally binary —
              kept as a knob rather than converted to a toggle/switch, so it
              doesn't lose that fine control; set in its own row, apart from
              the 4-dial row above, which is what actually mattered about
              "shouldn't read as a fifth dial". */}
          <div className="mc-progression-gen__row mc-knob-row">
            <KnobField label="slide" value={slide} onChange={setSlide} hue="var(--es-dim-slide)" format={pct}
              title="Probability an eligible legato transition becomes an audible portamento glide instead of an instant pitch join — needs inflect > 0" />
            <label className="mc-groove-gen__feel" title="Portamento time (ms) for a promoted slide">
              glide ms
              <input
                type="number" min={0} max={2000} step={10} value={glideMs}
                onChange={e => setGlideMs(Math.min(2000, Math.max(0, Math.round(Number(e.target.value) || 0))))}
                className="mc-groove-gen__num"
              />
            </label>
          </div>
        </>
      )}
      <div className="mc-progression-gen__row mc-progression-gen__actions">
        <button
          className="mc-btn--generate"
          onClick={() => onGenerate({
            progression,
            style,
            seed,
            bpm,
            ...(rhythm.trim() ? { rhythm: rhythm.trim() } : {}),
            ...(gate ? { gate } : {}),
            ...(dynamics ? { dynamics } : {}),
            ...(rests ? { rests } : {}),
            ...(anticipation ? { anticipation } : {}),
            ...(variety ? { variety } : {}),
            ...(pocket ? { pocket } : {}),
            ...(inflect ? { inflect } : {}),
            // A nonzero take only differs when something re-rolls per pass —
            // default to morph:1 unless a specific dimension slider is set,
            // which always wins over that default.
            ...(pass ? { pass, ...(anyAliasableMorph() ? {} : { morph: 1 }) } : {}),
            ...morphFields(),
          })}
        >
          Generate
        </button>
        <button className="mc-btn--gen-cancel" onClick={() => setExpanded(false)}>
          Cancel
        </button>
      </div>
      {onGenerateVariants && (
        <div className="mc-progression-gen__row">
          <button
            className="mc-groove-gen__from-clip"
            disabled={variantsBusy}
            title="Generate a density family (×¼ ×½ ×¾ ×1 ×1½) from the chosen style in one action — needs a style MODEL, not a single phrase"
            onClick={generateVariants}
          >
            {variantsBusy ? '… generating' : '⚡ generate variant family'}
          </button>
        </div>
      )}
      {variantsMsg && <div className="mc-progression-gen__row mc-groove-gen__msg">{variantsMsg}</div>}
      <div className="mc-progression-gen__row">
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={e => {
            const file = e.target.files?.[0];
            if (file) importFile(file);
            e.target.value = ''; // allow re-importing the same filename later
          }}
        />
        <button
          className="mc-groove-gen__from-clip"
          title="Import a phrase.json or style-model.json (msuite style learn, a workspace export…)"
          onClick={() => {
            // WKWebView has no working <input type=file> — go through the
            // native document picker in the plugin (TESTING.md trap list).
            if (IN_PLUGIN) bridge.openFile('*.json');
            else fileInputRef.current?.click();
          }}
        >
          ⬆ import .json
        </button>
      </div>
      {importMsg && <div className="mc-progression-gen__row mc-groove-gen__msg">{importMsg}</div>}
      {onLearnStyle && (
        <div className="mc-progression-gen__row">
          <input
            type="text"
            value={learnName}
            onChange={e => setLearnName(e.target.value)}
            placeholder="new style name…"
            aria-label="New style name"
            className="mc-groove-gen__text"
          />
          <button
            className="mc-groove-gen__from-clip"
            disabled={!hasSelectedClip}
            title={hasSelectedClip
              ? 'Capture the selected clip as a GloriArp style (it needs a chord — leadsheet or detected)'
              : 'Select a clip first'}
            onClick={() => learn(onLearnStyle, 'clip')}
          >
            ☆ learn clip as style
          </button>
          {onLearnFamilyStyle && (
            <button
              className="mc-groove-gen__from-clip"
              disabled={!hasSelectedClip}
              title={hasSelectedClip
                ? `Learn a style MODEL from the selected clip's whole variant family (${familySize} clip${familySize === 1 ? '' : 's'} — VP intensity siblings, density variants…), not just this one clip. A clip whose leadsheet has more than one chord learns real voice leading between them, not just one chord's vocabulary.`
                : 'Select a clip first'}
              onClick={() => learn(onLearnFamilyStyle, 'family')}
            >
              ☆ learn family ({familySize}) as style
            </button>
          )}
        </div>
      )}
      {learnMsg && <div className="mc-progression-gen__row mc-groove-gen__msg">{learnMsg}</div>}
    </div>
  );
}
