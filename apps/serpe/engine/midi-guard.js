/**
 * Keeping Serpe (web version) from hearing what it plays.
 *
 * The suite's rule, shared with GloriArp.app and Consort.app (their CoreMIDI
 * guard, plugins/consort-dpf/apple/clap-wrapper-no-feedback.cmake): input from
 * the port Serpe plays to is dropped, unless the musicker asks to hear it
 * anyway. Web MIDI gives an input and an output separate ids even when they
 * are the two sides of one port (an IAC bus, a device's single port), so the
 * same port is recognised by its name, as the Mac apps do for virtual ports.
 *
 * Without this, a virtual port routed back to Serpe's input loops: each note
 * Serpe plays comes back as a tap (Tap with MIDI notes), a pitch change, or
 * an advance (advance on note-in).
 */

const norm = (s) => String(s || "").trim().toLowerCase();

/** Whether the chosen input is the other side of the port Serpe plays to. */
export function isOwnPort(inId, outId, ports) {
  if (!inId || !outId) return false;
  if (inId === outId) return true;
  const inp = (ports?.inputs || []).find((p) => p.id === inId);
  const out = (ports?.outputs || []).find((p) => p.id === outId);
  return !!(inp && out && norm(inp.name) && norm(inp.name) === norm(out.name));
}

/**
 * When the musicker does hear the port Serpe plays to, the notes Serpe just
 * sent still don't count: a note-on with the same number and channel within
 * `windowMs` of one Serpe sent is its echo. `sent` is a list of
 * { n, c, t }; the match is removed so a second, real note still gets through.
 * Returns true when `e` is an echo.
 */
export function takeEcho(sent, e, now, windowMs = 200) {
  for (let i = sent.length - 1; i >= 0; i--) if (now - sent[i].t >= windowMs) sent.splice(i, 1);
  const i = sent.findIndex((s) => s.n === e.note && s.c === e.channel);
  if (i < 0) return false;
  sent.splice(i, 1);
  return true;
}
