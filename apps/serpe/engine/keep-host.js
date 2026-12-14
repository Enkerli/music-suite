// Keep in the plugin (docs/SERPE_KEEP.md, "In the plugin"). The web version plays its
// own notes and remembers them as it goes; in the plugin the C++ engine plays them, so
// the engine remembers (Source/Takes/HitMemory.h in rhythm_pattern_explorer) and the
// page asks for them when Keep is pressed. The page still remembers the patterns it
// put on stage and the taps it was given, so a take is built the same way as on the
// web (keep.js, keepTake), then sent back to be written where the suite looks.

/**
 * The memory as it stands, with the engine's hits in place of the page's own.
 * reply: what the plugin sent, { now, hits: [[ms, lane, note, ch, vel, accent, lengthMs], ...] },
 *   ms and now on the plugin's clock; pageNow: performance.now() when the reply came;
 * laneName(lane): the name for a lane (-1 is the mono pattern).
 */
export function withEngineHits(mem, reply, pageNow, laneName = (l) => (l < 0 ? 'Pattern' : `Lane ${l + 1}`)) {
  const shift = pageNow - (Number(reply?.now) || 0);
  const hits = (Array.isArray(reply?.hits) ? reply.hits : [])
    .filter((h) => Array.isArray(h) && h.length >= 7 && Number.isFinite(+h[0]))
    .map(([ms, lane, note, ch, vel, accent, len]) => ({
      t: +ms + shift, lane: Math.max(0, +lane), name: laneName(+lane),
      note: +note, ch: +ch, vel: +vel, accent: !!accent, ms: Math.max(30, +len),
    }))
    .sort((a, b) => a.t - b.t);
  const firsts = [mem.oldest, hits[0]?.t].filter((t) => t != null);
  return { ...mem, hits, oldest: firsts.length ? Math.min(...firsts) : null };
}

/** keepTake's files as the plugin takes them: { name, data } with the bytes in base64. */
export function filesForPlugin(files) {
  return files.map(({ name, data }) => {
    let s = '';
    for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
    return { name, data: btoa(s) };
  });
}
