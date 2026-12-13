import { describe, it, expect } from 'vitest';
import { keepMemory, rememberPattern, rememberTap, keepWindow, keepTake } from './keep.js';
import { withEngineHits, filesForPlugin } from './keep-host.js';

describe('Keep in the plugin', () => {
  it('moves the engine\'s hits onto the page clock, named by lane', () => {
    const mem = keepMemory();
    rememberPattern(mem, { t: 5000, upi: 'E(3,8)', label: 'E(3,8)', tempo: 120, group: 4, swing: 0 });
    const reply = { now: 100000, hits: [[99000, -1, 36, 1, 102, true, 100], [99500, 2, 42, 10, 80, false, 90], ['x']] };
    const m = withEngineHits(mem, reply, 9000, (l) => (l < 0 ? 'Pattern' : ['a', 'b', 'c'][l]));
    expect(m.hits).toEqual([
      { t: 8000, lane: 0, name: 'Pattern', note: 36, ch: 1, vel: 102, accent: true, ms: 100 },
      { t: 8500, lane: 2, name: 'c', note: 42, ch: 10, vel: 80, accent: false, ms: 90 },
    ]);
    expect(m.oldest).toBe(8000);   // a pattern alone sets no start: the first hit does
    expect(mem.hits).toEqual([]);   // the page's own memory is left as it was
  });

  it('makes the same take the web version would, and hands its bytes over in base64', () => {
    const mem = keepMemory();
    rememberPattern(mem, { t: 1000, upi: 'E(3,8)', label: 'E(3,8)', tempo: 120, group: 4, swing: 0 });
    rememberTap(mem, { t: 1600 });
    const hits = [0, 375, 750, 1000, 1375, 1750].map((d) => [51000 + d, -1, 36, 1, 100, d === 0, 100]);
    const m = withEngineHits(mem, { now: 53000, hits }, 3000);
    const w = keepWindow('everything', m, 3000, 2000);
    let n = 0;
    const k = keepTake({ mem: m, w, when: new Date(2026, 11, 13, 23, 0, 0), reach: 'everything', id: () => `id-${++n}` });
    expect(k.take.lanes.map((l) => l.id)).toEqual(['lane-1', 'taps', 'patterns', 'patterns-played']);
    expect(k.notes).toBe(7);   // six hits and the tap
    const sent = filesForPlugin(k.files);
    expect(sent.map((f) => f.name)).toEqual([
      'Takes/Serpe/2026-12-13 23-00-00 Take 1/take.json',
      'Takes/Serpe/2026-12-13 23-00-00 Take 1/take.mid',
      'Takes/Serpe/2026-12-13 23-00-00 Take 1/state/patterns.json',
      'Library/items/id-1.json', 'Library/items/id-2.json',
    ]);
    const back = Uint8Array.from(atob(sent[1].data), (c) => c.charCodeAt(0));
    expect(back).toEqual(k.files[1].data);
    expect(JSON.parse(atob(sent[0].data)).title).toBe('Take 1');
  });
});
