/**
 * The global-controls cluster — the constant of the shared frame.
 * Order, everywhere: Display and play · MIDI · Library. Stable ids:
 * #display-toggle #midi-chip #library-toggle.
 *
 * Framework-agnostic (the createSection idiom); React apps mount it in
 * a ref'd host. Slot 1 is the Display and play panel (Universal Design
 * plan, Dec 2026): colour scheme, text size, spacing and motion, set once
 * for every app of the suite on this device (@enkerli/ui/prefs). It
 * replaced the theme button and the Cozy/Dense toggle; Spacing's Compact
 * is what Dense did. MIDI is presentation-only: the app feeds port lists
 * and selection callbacks from its own manager (@enkerli/webmidi or
 * bespoke).
 *
 * Spec: the "Shared Frame — Consistency Pass" design document, and the
 * "Universal Design plan for the MTILT Suite".
 */

import {
  PREF_CHOICES, getPrefs, setPrefs, resetPrefs, resolvedColorScheme, onPrefsChange,
} from "../prefs.js";

/** What the panel calls each option and choice (plain words, no jargon). */
const PREF_LABELS = {
  colorScheme: { legend: "Colour scheme", system: "System", light: "Light", dark: "Dark" },
  textSize: { legend: "Text size", system: "System", large: "Large", larger: "Larger" },
  spacing: { legend: "Spacing", comfortable: "Comfortable", compact: "Compact", spacious: "Spacious" },
  motion: { legend: "Motion", system: "System", reduced: "Reduced", still: "Still" },
};

/** One line under an option, said only where the choice isn't obvious. */
const PREF_HINTS = {
  spacing: "Spacious keeps large targets with a mouse too.",
  motion: "Still: nothing moves on its own.",
};

let clusterCount = 0;

/** The suite's ONE DIN-5 MIDI icon (was copy-pasted per app). */
export const DIN5_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">' +
  '<circle cx="12" cy="12" r="9.2"/>' +
  '<circle cx="12" cy="7.6" r="1.15" fill="currentColor" stroke="none"/>' +
  '<circle cx="7.2" cy="10.2" r="1.15" fill="currentColor" stroke="none"/>' +
  '<circle cx="16.8" cy="10.2" r="1.15" fill="currentColor" stroke="none"/>' +
  '<circle cx="8.6" cy="14.8" r="1.15" fill="currentColor" stroke="none"/>' +
  '<circle cx="15.4" cy="14.8" r="1.15" fill="currentColor" stroke="none"/>' +
  "</svg>";

const LIB_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
  '<path d="M4 20V5a1 1 0 0 1 1-1h3v16H5a1 1 0 0 1-1-1Z"/><path d="M8 4h4v16H8z"/>' +
  '<path d="m13.3 5.2 3.8-1 4.2 15.5-3.9 1z"/></svg>';

function el(tag, className, html) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (html != null) n.innerHTML = html;
  return n;
}

/** One .es-device-select endpoint (In or Out) inside the MIDI panel. */
function endpoint({ label, kind, ports, selectedId, sysex, noneOption, onSelect }) {
  // A port that is SELECTED is not necessarily a port that is THERE. Hardware
  // MIDI ports are exclusive on ALSA and WinMM, so a DAW taking the device
  // makes it disappear from the list while our selection still names it. The
  // old test was "is anything selected", which in that state reported
  // "Connected · SysEx" over a <select> rendering blank -- confident and wrong,
  // about the one device the panel exists to talk to.
  const present = ports.some((p) => p.id === selectedId);
  const connected = ports.length > 0 && (noneOption ? present : true);
  const box = el("div", "es-device-select");
  box.dataset.state = ports.length ? (connected ? "connected" : "available") : "empty";
  const head = el("div", "es-device-select-head");
  head.append(
    el("span", "es-device-icon", DIN5_SVG),
    Object.assign(el("span", "es-device-name"), { textContent: label }),
  );
  const status = el("span", "es-device-status");
  status.append(el("span", "es-device-led"));
  status.append(document.createTextNode(
    ports.length ? (connected ? (sysex ? "Connected · SysEx" : "Connected") : "None") : "None",
  ));
  head.append(status);
  box.append(head);
  if (ports.length) {
    const sel = el("select", "es-control");
    sel.setAttribute("aria-label", label);
    const opt = (text, value) => Object.assign(document.createElement("option"), { textContent: text, value });
    if (noneOption) sel.append(opt(noneOption, ""));
    for (const p of ports) sel.append(opt(p.name, p.id));
    // Same reason: assigning an id with no matching <option> leaves the select
    // showing nothing at all. Fall back to the none option so a vanished
    // device reads as disconnected rather than as an empty box.
    sel.value = present ? selectedId : "";
    sel.addEventListener("change", () => onSelect?.(sel.value || null));
    box.append(sel);
  } else {
    box.append(el("div", "es-device-empty",
      `No ${kind === "in" ? "input" : "output"} — connect a device`));
  }
  return box;
}

/**
 * The Display and play panel: a disclosure (a button that shows and hides
 * the panel right after it), not a modal, so focus is never trapped. Each
 * option is a native radio group in a fieldset, so arrow keys, Tab and
 * screen readers work as they do everywhere else.
 * @returns {{ anchor:HTMLElement, isOpen():boolean, open():void,
 *   close(o?:{focus?:boolean}):void, sync():void, destroy():void }}
 */
function createDisplayPanel(uid, { onColorScheme, onSpacing } = {}) {
  const panelId = `es-display-panel-${uid}`;
  const anchor = el("div", "pop-anchor es-display");

  const button = el("button", "es-btn es-small es-display-toggle");
  button.id = "display-toggle";
  button.type = "button";
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", panelId);
  button.innerHTML = '<span class="glyph" aria-hidden="true">◐</span>Display and play';

  const panel = el("div", "es-popover es-prefs");
  panel.id = panelId;
  panel.hidden = true;
  // A labelled group, not a dialog: it opens in place and Tab moves on
  // through it and out of it like the rest of the page.
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-labelledby", `${panelId}-title`);

  const head = el("div", "pop-head");
  const title = el("span", "es-eyebrow es-prefs-title");
  title.id = `${panelId}-title`;
  title.textContent = "Display and play";
  head.append(title);
  panel.append(head);

  const inputs = {};
  for (const [key, choices] of Object.entries(PREF_CHOICES)) {
    const labels = PREF_LABELS[key];
    const field = el("fieldset", "es-prefs-field");
    const legend = el("legend", "es-prefs-legend");
    legend.textContent = labels.legend;
    field.append(legend);
    const row = el("div", "es-prefs-choices");
    inputs[key] = {};
    for (const value of choices) {
      const label = el("label", "es-prefs-choice");
      const input = el("input");
      input.type = "radio";
      input.name = `es-pref-${key}-${uid}`;
      input.value = value;
      input.addEventListener("change", () => {
        if (!input.checked) return;
        setPrefs({ [key]: value });
        sync();
        if (key === "colorScheme") onColorScheme?.(resolvedColorScheme());
        if (key === "spacing") onSpacing?.(value);
      });
      const text = el("span", "es-prefs-choice-text");
      text.textContent = labels[value];
      label.append(input, text);
      row.append(label);
      inputs[key][value] = { input, text };
    }
    field.append(row);
    if (PREF_HINTS[key]) {
      const hint = el("p", "es-prefs-hint");
      hint.id = `${panelId}-${key}-hint`;
      hint.textContent = PREF_HINTS[key];
      field.setAttribute("aria-describedby", hint.id);
      field.append(hint);
    }
    panel.append(field);
  }

  const foot = el("div", "es-prefs-foot");
  const note = el("p", "es-prefs-note");
  note.textContent = "Saved on this device for every app in the suite. Nothing is sent anywhere.";
  const reset = el("button", "es-btn es-small es-prefs-reset");
  reset.type = "button";
  reset.textContent = "Reset to System";
  reset.addEventListener("click", () => {
    const before = getPrefs();
    const now = resetPrefs();
    sync();
    if (before.colorScheme !== now.colorScheme) onColorScheme?.(resolvedColorScheme());
    if (before.spacing !== now.spacing) onSpacing?.(now.spacing);
  });
  foot.append(note, reset);
  panel.append(foot);

  anchor.append(button, panel);

  /** Check the saved choices; say which scheme System gives right now. */
  function sync() {
    const prefs = getPrefs();
    for (const [key, byValue] of Object.entries(inputs)) {
      for (const [value, { input }] of Object.entries(byValue)) input.checked = prefs[key] === value;
    }
    const sys = inputs.colorScheme.system.text;
    sys.textContent = `System (${resolvedColorScheme({ ...prefs, colorScheme: "system" }) === "dark" ? "Dark" : "Light"})`;
  }

  /** Keep the panel on screen at any width: shift it, never clip it. */
  function place() {
    panel.style.left = "0";
    panel.style.right = "auto";
    const rect = panel.getBoundingClientRect?.();
    const vw = globalThis.innerWidth || globalThis.document?.documentElement?.clientWidth || 0;
    if (!rect || !vw || !rect.width) return;
    const margin = 8;
    let shift = 0;
    if (rect.right > vw - margin) shift = vw - margin - rect.right;
    if (rect.left + shift < margin) shift = margin - rect.left;
    if (shift) panel.style.left = `${shift}px`;
  }

  function open() {
    sync();
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
    place();
  }
  function close({ focus = true } = {}) {
    if (panel.hidden) return;
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (focus) button.focus();
  }
  button.addEventListener("click", () => (panel.hidden ? open() : close({ focus: false })));

  // Tabbing past the panel closes it, so it never sits over what has focus.
  anchor.addEventListener("focusout", (e) => {
    if (!panel.hidden && e.relatedTarget && !anchor.contains(e.relatedTarget)) close({ focus: false });
  });

  const stop = onPrefsChange(() => sync()); // another tab, or the page's own code
  const onResize = () => { if (!panel.hidden) place(); };
  globalThis.addEventListener?.("resize", onResize);
  sync();

  return {
    anchor,
    isOpen: () => !panel.hidden,
    open,
    close,
    sync,
    destroy() { stop(); globalThis.removeEventListener?.("resize", onResize); },
  };
}

/**
 * @param {Element} host
 * @param {object} opts
 * @param {(theme:"light"|"dark")=>void} [opts.onThemeChange] app hook after the colour scheme changes
 *   in the Display and play panel (gets the scheme now in effect)
 * @param {object|null} [opts.midi] omit/null to skip slot 2 (apps with no MIDI).
 *   { unavailable?:boolean, native?:boolean, sysex?:boolean,
 *     // native: MIDI is handled by the app/host itself (JUCE standalone,
 *     // plugin) — the chip reads "MIDI · native" instead of the misleading
 *     // "No Web MIDI", and the popover says where routing actually lives.
 *     inputs?:{id,name}[]|null, outputs?:{id,name}[]|null,   // null = app has no such direction
 *     selectedInId?, selectedOutId?, noneOption?:string,     // e.g. "Internal (Web Audio)"
 *     onSelectIn?, onSelectOut?, badge?:string }             // e.g. "Standalone"
 * @param {Element|null} [opts.densityTarget] still accepted: gets .es-dense while Spacing is
 *   Compact, so app CSS written for the old Dense toggle keeps working
 * @param {object|null} [opts.library] omit/null to skip slot 3.
 *   { count?:number, onToggle:()=>void }
 * @param {string|null} [opts.build] omit/null to skip slot 4 — a rightmost,
 *   non-interactive build-id chip ("which build am I looking at?" — the Vane
 *   diagnostic blessed suite-wide; design audit 2026-07-19 D3). Pass the id
 *   your build stamps (e.g. a __BUILD_ID__ sed step).
 * @returns {{ root:HTMLElement, update(next?:object):void, destroy():void }}
 */
export function createGlobalCluster(host, opts = {}) {
  let state = { ...opts };
  const uid = ++clusterCount;
  const root = el("div", "es-cluster");
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", "Global controls");
  host.appendChild(root);

  let popover = null;
  const closePopover = () => { popover?.remove(); popover = null; };

  // slot 1 · Display and play — built once and kept across render(), so an
  // app's update() (MIDI ports coming and going) never closes the panel or
  // takes focus away from a choice someone is making.
  const display = createDisplayPanel(uid, {
    onColorScheme: (scheme) => state.onThemeChange?.(scheme),
    onSpacing: (spacing) => syncDensity(spacing),
  });
  root.append(display.anchor);

  function syncDensity(spacing, initial = false) {
    const t = state.densityTarget;
    if (!t) return;
    // At start, only ever add: an app may set .es-dense itself (Serpe's
    // AUv3 config) and the panel's default shouldn't undo that.
    if (spacing === "compact") t.classList.add("es-dense");
    else if (!initial) t.classList.remove("es-dense");
  }
  syncDensity(getPrefs().spacing, true);

  const onDocDown = (e) => {
    if (popover && !root.contains(e.target)) closePopover();
    if (display.isOpen() && !display.anchor.contains(e.target)) display.close({ focus: false });
  };
  const onKey = (e) => {
    if (e.key !== "Escape") return;
    closePopover();
    if (display.isOpen()) {
      const inside = display.anchor.contains(globalThis.document?.activeElement);
      display.close({ focus: inside });
    }
  };
  document.addEventListener("mousedown", onDocDown, true);
  document.addEventListener("keydown", onKey);

  function render() {
    closePopover();
    for (const child of [...root.children]) if (child !== display.anchor) child.remove();

    // slot 2 · MIDI status chip → popover panel (omitted when the app has no MIDI)
    if (state.midi) {
      const m = state.midi;
      const ins = m.inputs ?? null, outs = m.outputs ?? null;
      const n = (ins?.length ?? 0) + (outs?.length ?? 0);
      const chipState = m.native ? "connected" : m.unavailable ? "unavailable" : n > 0 ? "connected" : "none";
      const anchor = el("div", "pop-anchor");
      const chip = el("button", "es-btn es-small midi-chip");
      chip.id = "midi-chip";
      chip.dataset.state = chipState;
      chip.title = "MIDI devices";
      chip.setAttribute("aria-haspopup", "dialog");
      chip.setAttribute("aria-expanded", "false");
      chip.innerHTML = `<span class="midi-led"></span>${DIN5_SVG}${
        m.native ? "MIDI · native" : m.unavailable ? "No Web MIDI" : `MIDI · ${n}`}`;
      chip.addEventListener("click", () => {
        if (popover) { closePopover(); chip.setAttribute("aria-expanded", "false"); return; }
        popover = el("div", "es-popover");
        popover.setAttribute("role", "dialog");
        popover.setAttribute("aria-label", "MIDI devices");
        const head = el("div", "pop-head");
        head.append(el("span", "es-eyebrow", "MIDI Devices"));
        if (m.badge) head.append(el("span", "feat-badge standalone", m.badge));
        popover.append(head);
        const bar = el("div", "es-device-bar");
        if (m.native) {
          bar.append(el("div", "es-device-empty",
            "MIDI is handled by the app itself — choose devices in its audio/MIDI settings (standalone) or route in the host (plugin)."));
        } else if (m.unavailable) {
          const empty = el("div", "es-device-empty", "MIDI unavailable — use Chrome, Edge or Brave");
          empty.style.borderColor = "var(--es-danger)";
          bar.append(empty);
        } else {
          if (ins) bar.append(endpoint({ label: "MIDI In", kind: "in", ports: ins,
            selectedId: m.selectedInId, sysex: m.sysex, onSelect: m.onSelectIn }));
          if (outs) bar.append(endpoint({ label: "MIDI Out", kind: "out", ports: outs,
            selectedId: m.selectedOutId, sysex: m.sysex, noneOption: m.noneOption,
            onSelect: m.onSelectOut }));
        }
        popover.append(bar);
        anchor.append(popover);
        // Keep the popover on-screen: it's right-anchored (opens leftward), but
        // when the chip sits near the left edge (e.g. exquisite-fingerings) that
        // runs off the viewport — flip it to open rightward instead.
        const rect = popover.getBoundingClientRect?.();
        if (rect && rect.left < 8) { popover.style.right = "auto"; popover.style.left = "0"; }
        chip.setAttribute("aria-expanded", "true");
      });
      anchor.append(chip);
      root.append(anchor);
    }

    // slot 3 · Library — rightmost: the destination slot
    if (state.library) {
      const lBtn = el("button", "es-btn es-small");
      lBtn.id = "library-toggle";
      lBtn.title = "Your saved things";
      lBtn.setAttribute("aria-haspopup", "dialog");
      lBtn.innerHTML = `${LIB_SVG}Library${
        state.library.count != null ? `<span class="lib-count-badge">${state.library.count}</span>` : ""}`;
      lBtn.addEventListener("click", () => state.library.onToggle?.());
      root.append(lBtn);
    }

    // slot 4 · build-id — rightmost of all, non-interactive (D3): the
    // "which build am I looking at?" chip, generalized from Vane.
    if (state.build) {
      const bChip = el("span", "es-btn es-small es-build-chip");
      bChip.id = "build-chip";
      bChip.title = "Build id";
      bChip.setAttribute("aria-label", `Build ${state.build}`);
      bChip.style.cursor = "default";
      bChip.style.pointerEvents = "none";
      bChip.style.opacity = "0.75";
      bChip.textContent = state.build;
      root.append(bChip);
    }
  }

  render();
  return {
    root,
    update(next = {}) { state = { ...state, ...next }; render(); },
    destroy() {
      display.destroy();
      document.removeEventListener("mousedown", onDocDown, true);
      document.removeEventListener("keydown", onKey);
      root.remove();
    },
  };
}
