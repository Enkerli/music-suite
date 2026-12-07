// Rosette: a harmonic phase sequencer for MNodes, from the Enkerli music suite (Public Domain, CC0).
// Built by examples/mnodes/build.mjs from src/rosette-core.js and src/rosette-mnodes.js: edit those, not this.
// The harmony: ProgGenie's corpus transitions (pruned) and the suite's chord dictionary.

const HARMONY = {"major":{"start":"Imaj7","next":{"V7":[["I",2526],["Imaj7",2145],["I6",968],["IIm7",756],["I7",390],["IIIm7",367]],"IIm7":[["V7",5700],["IIIm7",313],["V7b9",273],["Imaj7",243],["I",156],["#IIdim7",138]],"I":[["V7",607],["IV",591],["IIm7",576],["VIm7",345],["I7",327],["VI7",241]],"Imaj7":[["IIm7",749],["VIm7",498],["I6",260],["Vm7",241],["IIIm7",210],["IVmaj7",186]],"VIm7":[["II7",1105],["IIm7",884],["Vm7",76],["IVmaj7",51],["IIIm7",43],["IV",39]],"II7":[["V7",904],["IIm7",646],["V",191],["Vm7",115],["VIm7",109],["I",52]],"I7":[["IVmaj7",706],["IV",611],["IV7",420],["IV6",150],["Vm7",150],["IVm7",104]],"VI7":[["IIm7",1230],["II7",643],["IIm",268],["VIm7",68],["bVI7",43],["IIIm7",38]],"IIIm7":[["VI7",952],["VIm7",331],["VI7b9",207],["IIm7",156],["#IIdim7",155],["IVmaj7",123]],"IV":[["I",634],["V7",227],["V",110],["IIm7",82],["I7",65],["IIm",55]],"I6":[["IIm7",381],["VIm7",185],["V7",121],["I7",101],["Imaj7",99],["VI7",87]],"Vm7":[["I7",1134],["Im7",67],["VIm7",30],["IVmaj7",27],["Imaj7",26],["IVm7",21]],"IVmaj7":[["IIIm7",190],["IIm7",142],["IVm7",139],["bVII7",133],["Imaj7",76],["Vm7",66]],"IV7":[["I7",183],["bVII",107],["bVII7",107],["IIIm7",102],["I",99],["III7",93]],"bVII7":[["VI7",185],["Imaj7",173],["IIIm7",155],["bIII7",66],["I",57],["IIm7",47]],"III7":[["VIm7",351],["VIm",237],["VI7",220],["bIII7",58],["IV",44],["VIIm7",31]],"IVm7":[["bVII7",562],["IIIm7",85],["Imaj7",51],["IIm7",23],["V7",23],["Vm7",23]],"V":[["I",217],["IV",104],["VIm",64],["VIm7",57],["II7",53],["V7",53]],"IIm":[["V7",245],["I",97],["IIm7",70],["VI7",50],["V",44],["IIIm",30]],"VIm":[["II7",112],["IV",98],["IIm7",86],["IIm",73],["I",62],["VIm7",56]],"VII7":[["IIIm7",146],["IIIm",90],["bVII7",88],["III7",67],["I",34],["Imaj7",20]],"Im7":[["IV7",384],["IVm7",49],["bVI7",20],["VIm7",17],["IIm7",16],["VIIm7",15]],"bVI7":[["V7",215],["IIm7",100],["I",30],["Vm7",22],["VI7",16],["V7#5",15]],"bIII7":[["IIm7",123],["II7",81],["bVI7",52],["VIm7",32],["III7",18],["IV7",15]],"#IIdim7":[["IIm7",319],["IIIm7",93],["I",61],["V7",48],["Imaj7",36],["IIm",11]],"VI7b9":[["IIm7",426],["II7",35],["IIm",16],["IIm7b5",16],["VI7",10],["VIm7",8]],"IIIm7b5":[["VI7",294],["VI7b9",148],["bIII7",6],["I7",6],["bVII7",4],["bIIIm7",3]],"V7b9":[["Imaj7",203],["I6",86],["I",83],["I7",23],["Im7",23],["IIIm7",13]],"VIIm7":[["III7",292],["IIIm7",27],["Imaj7",18],["VIm7",13],["bVII7",9],["Im7",8]],"IV6":[["V7",45],["I",41],["IV7",20],["IVm7",20],["Vm7",19],["Imaj7",18]],"V7#5":[["I",126],["Imaj7",116],["I6",93],["I7",26],["IIIm7b5",14],["V7",11]],"bIIIm7":[["bVI7",186],["IIm7",102],["IVm7",14],["IIIm7",13],["II7",4],["bIII7",3]],"bVII":[["IV",85],["I",51],["V7",39],["V",21],["I7",17],["Im7",17]],"IIIm":[["IV",59],["VIm",56],["IIm",43],["IIm7",36],["I",33],["VI7",22]],"IIm7b5":[["V7",169],["V7b9",84],["I",22],["V7#5",15],["Imaj7",12],["IIm7",7]],"VIIm7b5":[["III7",185],["bVII7",5],["IIIm7",4],["I",3],["IIm7",3],["IIIm7b5",2]]},"pcs":{"V7":[7,[7,11,2,5],"7"],"IIm7":[2,[2,5,9,0],"m7"],"I":[0,[0,4,7],""],"Imaj7":[0,[0,4,7,11],"maj7"],"VIm7":[9,[9,0,4,7],"m7"],"II7":[2,[2,6,9,0],"7"],"I7":[0,[0,4,7,10],"7"],"VI7":[9,[9,1,4,7],"7"],"IIIm7":[4,[4,7,11,2],"m7"],"IV":[5,[5,9,0],""],"I6":[0,[0,4,7,9],"6"],"Vm7":[7,[7,10,2,5],"m7"],"IVmaj7":[5,[5,9,0,4],"maj7"],"IV7":[5,[5,9,0,3],"7"],"bVII7":[10,[10,2,5,8],"7"],"III7":[4,[4,8,11,2],"7"],"IVm7":[5,[5,8,0,3],"m7"],"V":[7,[7,11,2],""],"IIm":[2,[2,5,9],"m"],"VIm":[9,[9,0,4],"m"],"VII7":[11,[11,3,6,9],"7"],"Im7":[0,[0,3,7,10],"m7"],"bVI7":[8,[8,0,3,6],"7"],"bIII7":[3,[3,7,10,1],"7"],"#IIdim7":[3,[3,6,9,0],"dim7"],"VI7b9":[9,[9,1,4,7,10],"7b9"],"IIIm7b5":[4,[4,7,10,2],"m7b5"],"V7b9":[7,[7,11,2,5,8],"7b9"],"VIIm7":[11,[11,2,6,9],"m7"],"IV6":[5,[5,9,0,2],"6"],"V7#5":[7,[7,11,3,5],"7#5"],"bIIIm7":[3,[3,6,10,1],"m7"],"bVII":[10,[10,2,5],""],"IIIm":[4,[4,7,11],"m"],"IIm7b5":[2,[2,5,8,0],"m7b5"],"VIIm7b5":[11,[11,2,5,9],"m7b5"]}},"minor":{"start":"Im7","next":{"Im7":[["IV7",251],["IVm7",107],["V7",84],["IIm7b5",74],["#VIm7b5",55],["IIm7",53]],"V7":[["Im",253],["Im7",225],["Im6",46],["I7",35],["Imaj7",23],["IIm7b5",21]],"Im":[["IIm7b5",78],["V7",62],["IVm",59],["VI7",44],["IVm7",39],["Im7",35]],"IVm7":[["VII7",204],["Im7",57],["IIm7b5",44],["V7",18],["Vm7",16],["IIImaj7",13]],"IIm7b5":[["V7",203],["V7b9",112],["V7alt",73],["V7#5",57],["V7#9",29],["Im",9]],"VImaj7":[["Vm7",40],["IIm7b5",34],["IVm7",27],["Im7",19],["V7",18],["II7",15]],"IV7":[["Im7",99],["VII7",45],["IVm7",32],["VIImaj7",32],["Im",23],["VIIm7",12]],"VII7":[["IIImaj7",114],["III",49],["IVm7",21],["III7",15],["IIIm7",11],["VIIm7",11]],"VI7":[["V7",83],["bIImaj7",27],["V7alt",19],["IIm7b5",16],["V7b9",16],["IIm7",14]],"IIImaj7":[["VImaj7",43],["IIm7b5",30],["IVm7",13],["VIIm7",13],["VI7",12],["Im7",10]],"Vm7":[["I7",43],["Im",40],["VImaj7",32],["Im7",25],["IVm7",21],["V7",5]],"V7b9":[["Im7",89],["Im",64],["Imaj7",10],["V7",8],["Im9",7],["Im6",6]],"VIIm7":[["III7",118],["Im7",8],["VI7",8],["Vm7b5",6],["#VIm7b5",5],["VImaj7",5]],"IIm7":[["V7",62],["Im7",36],["V7b9",17],["IIImaj7",7],["V7#5",7],["V7alt",5]],"III7":[["VImaj7",75],["VI",23],["VIm7",15],["VIIm7",13],["VI7",12],["IIm7b5",10]],"I7":[["IVm7",65],["IVm",34],["IV7",28],["Im7",10],["IVm6",5],["VI",4]],"Im6":[["IIm7b5",31],["Im",19],["#VIm7b5",12],["VIIm7",10],["Im7",9],["IVm7",8]],"#VIm7b5":[["VI7",25],["IIm7b5",23],["II7",20],["VImaj7",18],["IVm7",6],["VI",6]],"II7":[["V7",51],["IIm7b5",14],["Vm7",12],["V7#5",9],["bII7",6],["IIm7",5]],"IVm":[["Im",28],["V7",24],["VII7",17],["V7b9",13],["IIm7b5",10],["III",6]],"III":[["VI",27],["Im",16],["VII",12],["IVm7",11],["V7",9],["I7",7]],"V7#5":[["Im7",53],["Im",41],["Im9",13],["VI7",7],["V7",6],["ImM7",5]],"VI":[["III",21],["IIm7b5",12],["V7",10],["Im6",8],["IIImaj7",6],["IVm7",6]],"V7alt":[["Im7",89],["Im",26],["ImM7",3],["Vm7b5",3],["Im6",1],["Im9",1]],"Im9":[["VIIm7",8],["#VIm7b5",7],["IV7",6],["VIm7",6],["IVm7",5],["V7#5",5]],"V7#9":[["Im7",60],["Im",19],["Im6",5],["Im9",5],["VII",3],["VImaj7",3]],"bII7":[["Im",20],["Im7",16],["IIm7b5",8],["Vm7",7],["VIIm7",6],["IIImaj7",5]],"VIm7":[["bII7",43],["Vm7",5],["V7",4],["II7",3],["III",3],["VIIm7",3]],"VIImaj7":[["Im7",18],["IIImaj7",10],["VImaj7",5],["III7",4],["VI7",3],["#VIm7b5",2]],"bIImaj7":[["Im7",19],["IIm7",5],["IIm7b5",5],["V7alt",5],["Vm7b5",5],["V7",3]],"IIIm7":[["VI7",45],["Im7",5],["IIm7",3],["bIImaj7",2],["IIImaj7",2],["IIm7b5",2]],"VII":[["Im",22],["III",9],["Im7",6],["VI",5],["IVm",4],["IVm7",4]],"IVm6":[["Im",16],["Im7",11],["V7",8],["V7b9",8],["IIm7b5",4],["VI7",3]],"Imaj7":[["IIm7b5",4],["VII",4],["VIImaj7",4],["IIm7",3],["VII7",3],["I7",2]],"Vm7b5":[["I7",21],["IVm7",6],["Im",1],["Im9",1],["V7",1]],"ImM7":[["Im7",31],["Im6",11],["VIm7",6],["IVm6",3],["VIIm7",3],["VImaj7",3]]},"pcs":{"Im7":[0,[0,3,7,10],"m7"],"V7":[7,[7,11,2,5],"7"],"Im":[0,[0,3,7],"m"],"IVm7":[5,[5,8,0,3],"m7"],"IIm7b5":[2,[2,5,8,0],"m7b5"],"VImaj7":[8,[8,0,3,7],"maj7"],"IV7":[5,[5,9,0,3],"7"],"VII7":[10,[10,2,5,8],"7"],"VI7":[8,[8,0,3,6],"7"],"IIImaj7":[3,[3,7,10,2],"maj7"],"Vm7":[7,[7,10,2,5],"m7"],"V7b9":[7,[7,11,2,5,8],"7b9"],"VIIm7":[10,[10,1,5,8],"m7"],"IIm7":[2,[2,5,9,0],"m7"],"III7":[3,[3,7,10,1],"7"],"I7":[0,[0,4,7,10],"7"],"Im6":[0,[0,3,7,9],"m6"],"#VIm7b5":[9,[9,0,3,7],"m7b5"],"II7":[2,[2,6,9,0],"7"],"IVm":[5,[5,8,0],"m"],"III":[3,[3,7,10],""],"V7#5":[7,[7,11,3,5],"7#5"],"VI":[8,[8,0,3],""],"V7alt":[7,[7,11,5,8],"7alt"],"Im9":[0,[0,3,7,10,2],"m9"],"V7#9":[7,[7,11,2,5,10],"7#9"],"bII7":[1,[1,5,8,11],"7"],"VIm7":[8,[8,11,3,6],"m7"],"VIImaj7":[10,[10,2,5,9],"maj7"],"bIImaj7":[1,[1,5,8,0],"maj7"],"IIIm7":[3,[3,6,10,1],"m7"],"VII":[10,[10,2,5],""],"IVm6":[5,[5,8,0,2],"m6"],"Imaj7":[0,[0,4,7,11],"maj7"],"Vm7b5":[7,[7,10,1,5],"m7b5"],"ImM7":[0,[0,3,7,11],"mM7"]}}};
const QUALITIES = [[145,""],[137,"m"],[1169,"7"],[2193,"maj7"],[1161,"m7"],[73,"dim"],[1097,"m7b5"],[585,"dim7"],[657,"6"],[649,"m6"],[161,"sus4"],[133,"sus2"],[273,"+"],[1173,"9"],[1165,"m9"],[2197,"maj9"],[1065,"quartal"],[129,"5"],[1205,"11"],[1717,"13"],[2185,"mM7"],[2321,"M7#5"],[1677,"m9add13"],[2229,"maj11"],[1197,"m11"],[2741,"maj13"],[1709,"m13"],[1157,"7sus2"],[2181,"M7sus2"],[1669,"13sus2"],[2693,"M13sus2"],[1221,"7#11sus2"],[2245,"M7#11sus2"],[1733,"13#11sus2"],[2757,"M13#11sus2"],[1185,"7sus4"],[1189,"9sus4"],[1105,"7b5"],[1297,"7#5"],[1171,"7b9"],[1177,"7#9"],[1233,"7#11"],[1425,"7b13"],[1429,"9b13"],[661,"69"],[721,"M6#11"],[725,"69#11"],[2705,"maj7add13"],[2449,"maj7b13"],[2257,"M7#11"],[2769,"maj7#11add13"],[2709,"maj9add13"],[1685,"9add13"],[2261,"maj9#11"],[2265,"maj7#9#11"],[2773,"M13#11"],[2195,"M7b9"],[149,"add9"],[177,"add11"],[689,"6add11"],[693,"6_9_11"],[645,"6sus2"],[593,"6b5"],[147,"addb9"],[81,"Mb5"],[2129,"M7b5"],[2133,"M9b5"],[393,"mb6"],[653,"m69"],[1163,"m7b9"],[2189,"mM9"],[1193,"m7add11"],[169,"madd4"],[173,"m9add11"],[2441,"mMaj7b6"],[2445,"mMaj9b6"],[141,"madd9"],[1289,"m7#5"],[1293,"m9#5"],[1325,"m11A"],[395,"mb6b9"],[1101,"m9b5"],[2633,"o7M7"],[2121,"oM7"],[1043,"7alt"],[1489,"7#11b13"],[1681,"7add6"],[1241,"7#9#11"],[1753,"13#9#11"],[1497,"7#9#11b13"],[1721,"13#9"],[1433,"7#9b13"],[1237,"9#11"],[1749,"13#11"],[1493,"9#11b13"],[1235,"7b9#11"],[1747,"13b9#11"],[1491,"7b9b13#11"],[1715,"13b9"],[1427,"7b9b13"],[1179,"7b9#9"],[1305,"7#5#9"],[1301,"9#5"],[1365,"9#5#11"],[1299,"7#5b9"],[1363,"7#5b9#11"],[1653,"13b5"],[1109,"9b5"],[1041,"7no5"],[1045,"9no5"],[1589,"13no5"],[165,"sus24"],[1187,"7sus4b9"],[1701,"13sus4"],[1443,"7sus4b9b13"],[2209,"M7sus4"],[2213,"M9sus4"],[2337,"M7#5sus4"],[2341,"M9#5sus4"],[417,"7b13sus"],[1313,"7#5sus4"],[265,"m#5"],[2325,"maj9#5"],[277,"+add9"],[281,"+add#9"],[139,"mb9"],[3221,"7Maj7add9"],[1203,"7b9add11"],[673,"6sus4"],[77,"dimadd9"],[589,"dim7add9"],[1673,"m7add13"],[209,"add#11"],[1153,"7no3"],[397,"mAdd9b13"],[677,"sus4_6_9"],[1417,"m7b13"],[1441,"7sus4b13"],[941,"m6_9_11_b13"],[1155,"7b9no3"],[131,"5b9"],[2225,"M7add11"],[1697,"7sus4add13"],[217,"maj#9#11"],[713,"m6#11"],[2833,"augMaj7add13"],[2725,"maj13sus4"],[2451,"maj7b9b13"],[2641,"maj7b5add13"],[1201,"7add11"],[1421,"m9b13"],[1411,"7b9b13no3"],[75,"dimb9"],[1665,"5_7_13"],[181,"Madd9add11"],[641,"5add6"],[385,"5b13"],[1409,"5_7_b13"],[2177,"5Maj7"],[1217,"5_7_#11"],[2241,"5Maj7#11"],[337,"aug#11"],[389,"sus2b13"],[205,"mAdd9#11"],[387,"5b9b13"],[1283,"7b9#5no3"],[665,"6#9"],[1107,"7b5b9"],[1113,"7b5#9"],[2137,"M7#9b5"],[1133,"m11b5"]];
/**
 * Rosette: the core: a harmonic phase sequencer, as pure functions.
 *
 * The picture: petals turn round a centre, each on its own ring at its own
 * speed, and lines are drawn across the rings, anywhere, as Harmony Bloom
 * draws them. A petal crossing a line plays a note. Each petal makes a
 * whole number of turns per cycle (base + i x spread), so the polyrhythm comes
 * round again every cycle; the speeds spreading outward (Harmony Bloom's speed
 * offset) is what makes the patterns bloom and close.
 *
 * What the notes are comes from the suite:
 *   - ProgGenie: the chords are a progression walked from corpus transition
 *     statistics (pruned at build time, see build.mjs), voice-led as ProgGenie
 *     voices them, and a petal plays a tone of the chord sounding at its beat:
 *     inner petals low, outer petals high.
 *   - MIDIcurator: density thins the notes by keeping the strongest
 *     (metrically, then by a fixed per-event roll), so every lower density is a
 *     subset of the higher ones: a variant, not a reshuffle. Notes held on the
 *     input replace the progression, named as a chord.
 *
 * Time is derived, never counted (the rule rhythm_pattern_explorer learned the
 * hard way): every event's beat is solved from the petal's phase, so a window
 * of beats [b0, b1) always gives the same events, ticks can be any length, and
 * a jump in the transport cannot drift anything.
 *
 * No imports and no exports at run time: build.mjs strips `export` and
 * concatenates this file into one MNodes Script, which has no modules.
 * Kept to plain modern JavaScript (no optional chaining, no nullish operator) for the Script engine.
 */

// ---------------------------------------------------------------- numbers

/** A fixed hash of up to four integers, as a number in [0, 1). The same event always rolls the same. */
function hash01(a, b, c, d) {
  let h = 2166136261 >>> 0;
  const words = [a | 0, b | 0, c | 0, d | 0];
  for (let i = 0; i < 4; i++) {
    h ^= words[i];
    h = Math.imul(h, 16777619) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995) >>> 0;
    h ^= h >>> 15;
  }
  return (h >>> 0) / 4294967296;
}

/** mulberry32: a small seeded random number generator (as @enkerli/proggen uses). */
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mod12 = (n) => ((n % 12) + 12) % 12;

// ---------------------------------------------------------------- the defaults

/** Everything a Rosette is, in one object (the Script keeps it in `state`). */
function defaultConfig() {
  return {
    petals: 7,          // how many notes turn (2..16)
    base: 3,            // turns per cycle of the innermost petal
    spread: 1,          // more turns per cycle for each petal outward (negative: fewer)
    stagger: 0,         // 0..1: the petals' starting angles fanned round the circle
    cycleBeats: 16,     // the cycle: every petal is back where it started after this many beats
    gates: [            // the lines notes fire on: two ends (in units of the outer ring's radius, from the
                        // centre, y down), an octave, a chance. These two: from the centre up, and down.
      { x1: 0, y1: 0, x2: 0, y2: -1.07, octave: 0, chance: 1, channel: 1 },
      { x1: 0, y1: 0, x2: 0, y2: 1.07, octave: 1, chance: 0.6, channel: 1 },
    ],
    density: 0.8,       // 0..1: how many of the possible notes play (the strongest first)
    loop: true,         // the same rolls every cycle (a loop to keep), or new ones each time
    seed: 1,            // the progression and the rolls
    low: 48,            // the petals' range: from this MIDI note ...
    range: 24,          // ... up this many semitones
    length: 0.5,        // a note's length, in beats
    tonic: 0,           // the key: 0 = C ... 11 = B
    mode: "major",      // "major" or "minor"
    chords: 8,          // chords in the progression
    beatsPerChord: 4,
    padLow: 52,         // the chord pads' centre (ProgGenie voicing)
  };
}

// ---------------------------------------------------------------- harmony (ProgGenie)

/**
 * A progression of `length` labels, walked through the pruned transition table
 * H[mode].next ({ label: [[next, weight], ...] }) from the tonic, with a soft
 * cadence: the last chord is chosen among those that lead back to the first.
 */
function generateProgression(H, mode, length, seed) {
  const T = H[mode];
  const rng = makeRng(seed * 2654435761 + 1);
  const first = T.start;
  const labels = [first];
  const pick = (row) => {
    let total = 0;
    for (let i = 0; i < row.length; i++) total += row[i][1];
    let r = rng() * total;
    for (let i = 0; i < row.length; i++) {
      r -= row[i][1];
      if (r <= 0) return row[i][0];
    }
    return row[row.length - 1][0];
  };
  while (labels.length < length) {
    const prev = labels[labels.length - 1];
    let row = T.next[prev] || T.next[first];
    if (labels.length === length - 1) {   // the cadence: prefer a chord that goes back to the start
      const back = row.filter(([l]) => (T.next[l] || []).some(([n]) => n === first));
      if (back.length) row = back;
    }
    labels.push(pick(row));
  }
  return labels;
}

/** A label in a key: its root and pitch classes (H[mode].pcs holds them in C, built from @enkerli/theory). */
function realize(H, mode, label, tonic) {
  const r = H[mode].pcs[label];
  if (!r) return { label, rootPc: mod12(tonic), pcs: [mod12(tonic)] };
  return { label, rootPc: mod12(r[0] + tonic), pcs: r[1].map((pc) => mod12(pc + tonic)) };
}

/** The chord symbol of a label in a key: the root spelled with the key's sharps or flats, then the suffix. */
function symbolOf(H, mode, label, tonic) {
  const r = H[mode].pcs[label];
  if (!r) return label;
  const flats = [1, 3, 5, 8, 10].indexOf(mod12(tonic)) >= 0 || tonic === 5;
  const SH = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const FL = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
  return (flats ? FL : SH)[mod12(r[0] + tonic)] + r[2];
}

/**
 * Voice pitch classes near the previous voicing, as ProgGenie leads voices:
 * each tone goes to the octave nearest a voice of the chord before (each voice
 * taken once), so the pads move as little as they can. With no chord before, a
 * close voicing from `centre`.
 */
function voiceLead(prev, pcs, centre) {
  const tones = [];
  for (const pc of pcs) if (tones.indexOf(mod12(pc)) < 0) tones.push(mod12(pc));
  const near = (pc, around) => around + ((((pc - around) % 12) + 18) % 12) - 6;
  const out = [];
  if (!prev || !prev.length) {
    let cursor = centre - 1;
    for (const pc of tones) {
      let n = near(pc, cursor + 6);
      while (n <= cursor) n += 12;
      out.push(n);
      cursor = n;
    }
    return out.sort((a, b) => a - b);
  }
  // The closest (tone, voice) pairs first, across all of them: each voice and each tone taken once.
  const pairs = [];
  for (let t = 0; t < tones.length; t++)
    for (let v = 0; v < prev.length; v++) {
      const n = near(tones[t], prev[v]);
      pairs.push([Math.abs(n - prev[v]), t, v, n]);
    }
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const toneDone = [], voiceDone = [];
  for (const [, t, v, n] of pairs) {
    if (toneDone[t] || voiceDone[v] || out.indexOf(n) >= 0) continue;
    toneDone[t] = voiceDone[v] = true;
    out.push(n);
  }
  for (let t = 0; t < tones.length; t++) {   // more tones than voices: near the middle of the rest
    if (toneDone[t]) continue;
    const mid = Math.round(out.reduce((a, b) => a + b, 0) / Math.max(1, out.length)) || centre;
    let n = near(tones[t], mid);
    while (out.indexOf(n) >= 0) n += 12;
    out.push(n);
  }
  return out.sort((a, b) => a - b);
}

/**
 * The name of a set of held notes (MIDIcurator's chord detection, in small): the
 * commonest quality of the suite's dictionary that some root of the notes
 * matches exactly (QUALITIES: [[12-bit interval mask, suffix], ...], common
 * first, built from @enkerli/theory), with the bass after a slash when it is
 * not the root: E G C is C/E, not Em#5. Null when nothing matches.
 */
function nameChord(QUALITIES, notes) {
  if (!notes.length) return null;
  const sorted = notes.slice().sort((a, b) => a - b);
  const pcs = [];
  for (const n of sorted) if (pcs.indexOf(mod12(n)) < 0) pcs.push(mod12(n));
  const SH = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const masks = pcs.map((root) => {
    let mask = 0;
    for (const pc of pcs) mask |= 1 << mod12(pc - root);
    return mask;
  });
  for (const q of QUALITIES)
    for (let r = 0; r < pcs.length; r++)
      if (q[0] === masks[r]) return SH[pcs[r]] + q[1] + (r !== 0 ? "/" + SH[pcs[0]] : "");
  return null;
}

// ---------------------------------------------------------------- the rosette (Harmony Bloom's picture, solved)

/** Petal i's turns per cycle: base + i x spread (0 or fewer: it rests). */
const petalTurns = (cfg, i) => cfg.base + i * cfg.spread;

/** The innermost ring's radius, as a share of the outermost's. */
const INNER = 0.2;

/** Petal i's ring: its radius, in units of the outer ring's (inner petals on the small rings). */
const ringRadius = (cfg, i) => INNER + ((1 - INNER) * (i + 0.5)) / cfg.petals;

/** An angle round the circle, 0..1 clockwise from the top, as a point (y down, as the Scene draws). */
const pointAt = (angle, r) => [r * Math.sin(angle * 2 * Math.PI), -r * Math.cos(angle * 2 * Math.PI)];

/** A gate as a line: one written with an `angle` (as Rosette v0 kept them) is the line from the centre that way. */
function gateLine(g) {
  if (typeof g.angle === "number" && typeof g.x2 !== "number") {
    const [x, y] = pointAt(g.angle, 1.07);
    return { x1: 0, y1: 0, x2: x, y2: y, octave: g.octave || 0, chance: g.chance === undefined ? 1 : g.chance, channel: g.channel || 1 };
  }
  return g;
}

/**
 * Where a line crosses a ring of radius r: the angles (0..1) of the points where
 * the segment meets the circle, none, one or two. A line from the centre meets
 * each ring it reaches once; a chord across the rosette meets a ring twice.
 * A line that only touches a ring does not count.
 */
function lineHits(g, r) {
  const dx = g.x2 - g.x1, dy = g.y2 - g.y1;
  const a = dx * dx + dy * dy;
  if (a < 1e-12) return [];
  const b = 2 * (g.x1 * dx + g.y1 * dy), c = g.x1 * g.x1 + g.y1 * g.y1 - r * r;
  const disc = b * b - 4 * a * c;
  if (disc <= 1e-12) return [];
  const out = [], s = Math.sqrt(disc);
  for (const t of [(-b - s) / (2 * a), (-b + s) / (2 * a)]) {
    if (t < 0 || t >= 1) continue;
    const x = g.x1 + t * dx, y = g.y1 + t * dy;
    const ang = Math.atan2(x, -y) / (2 * Math.PI);
    out.push(ang - Math.floor(ang));
  }
  return out;
}

/** Petal i's angle (0..1) at a beat: where it started plus its turns so far. */
function petalAngle(cfg, i, beat) {
  const turns = petalTurns(cfg, i);
  const a = (cfg.stagger * i) / cfg.petals + (turns * beat) / cfg.cycleBeats;
  return a - Math.floor(a);
}

/**
 * Every petal-crosses-line event with its beat in [b0, b1), sorted by beat.
 * Solved, not stepped: a line meets petal i's ring at angles g (lineHits), and
 * the petal is at angle g on beats (g - phase + m) x cycle / turns for whole m.
 * Each event carries m (which pass it is) and which of the line's crossings of
 * that ring it is (hit), so it can roll the same dice every time it is found;
 * and its angle, which is where on the ring it plays.
 */
function crossings(cfg, b0, b1) {
  const out = [];
  if (!(b1 > b0)) return out;
  for (let i = 0; i < cfg.petals; i++) {
    const turns = petalTurns(cfg, i);
    if (turns <= 0) continue;
    const per = cfg.cycleBeats / turns;           // beats a turn
    const phase = (cfg.stagger * i) / cfg.petals;
    const r = ringRadius(cfg, i);
    for (let j = 0; j < cfg.gates.length; j++) {
      const hits = lineHits(gateLine(cfg.gates[j]), r);
      for (let k = 0; k < hits.length; k++) {
        const g = hits[k];
        const lo = Math.floor(b0 / per + phase - g) - 1, hi = Math.ceil(b1 / per + phase - g) + 1;
        for (let m = lo; m <= hi; m++) {
          const beat = (g - phase + m) * per;     // the one formula: an event is in exactly one window
          if (beat >= b0 && beat < b1) out.push({ beat, petal: i, gate: j, hit: k, angle: g, pass: m });
        }
      }
    }
  }
  out.sort((a, b) => a.beat - b.beat || a.petal - b.petal || a.gate - b.gate || a.hit - b.hit);
  return out;
}

/** How strong a beat is in a 4/4 bar (1 on the downbeat ... 0.1 off any sixteenth). */
function metricWeight(beat) {
  const on = (x) => Math.abs(x - Math.round(x)) < 1e-6;
  if (on(beat / 4)) return 1;
  if (on(beat / 2)) return 0.8;
  if (on(beat)) return 0.6;
  if (on(beat * 2)) return 0.4;
  if (on(beat * 4)) return 0.25;
  return 0.1;
}

/**
 * Whether an event plays. Its gate's chance first (a roll fixed for that event),
 * then density: a strength (the beat's weight, plus a second fixed roll
 * so equal beats are ordered) against a bar that rises as density falls. A
 * lower density keeps a subset of what a higher one kept: thinner, the same
 * pattern. With `loop`, the rolls repeat every cycle.
 */
function keeps(cfg, ev) {
  const turns = petalTurns(cfg, ev.petal);
  const pass = cfg.loop ? ((ev.pass % turns) + turns) % turns : ev.pass;
  const die = ev.gate + 64 * (ev.hit || 0);       // a line's second crossing of a ring rolls its own dice
  const chanceRoll = hash01(cfg.seed, ev.petal, die, pass * 2);
  if (chanceRoll >= cfg.gates[ev.gate].chance) return false;
  const strength = (metricWeight(ev.beat) + 0.35 * hash01(cfg.seed, ev.petal, die, pass * 2 + 1)) / 1.35;
  return strength > 1 - cfg.density;
}

/** The chord tones across the petals' range, low to high. */
function toneLadder(pcs, low, range) {
  const out = [];
  for (let n = low; n <= low + range; n++) if (pcs.indexOf(mod12(n)) >= 0) out.push(n);
  return out.length ? out : [low];
}

/** Petal i's note against a chord: inner petals low, outer high, spread over the ladder; the gate's octave on top. */
function pitchFor(cfg, ladder, ev) {
  const k = Math.min(ladder.length - 1, Math.floor((ev.petal * ladder.length) / cfg.petals));
  const n = ladder[k] + 12 * cfg.gates[ev.gate].octave;
  return Math.max(0, Math.min(127, n));
}

/** Velocity: the beat's weight, 50 to 110. */
const velocityFor = (ev) => Math.round(50 + 60 * metricWeight(ev.beat));

/** Which chord of the progression sounds at a beat (derived from the beat, like everything). */
function chordIndexAt(cfg, beat, count) {
  const k = Math.floor(beat / cfg.beatsPerChord);
  return ((k % count) + count) % count;
}

/** The beats in [b0, b1) on which a chord starts. */
function chordStarts(cfg, b0, b1) {
  const out = [];
  for (let k = Math.ceil(b0 / cfg.beatsPerChord); k * cfg.beatsPerChord < b1; k++) out.push(k * cfg.beatsPerChord);
  return out;
}

/**
 * Everything to play in [b0, b1): the notes (each with its beat, pitch,
 * velocity, length in beats, channel) and the chord pads that start there.
 * `harmonyAt(beat)` gives { pcs, pad } for the chord sounding at a beat (the
 * progression, or the held notes).
 */
function plan(cfg, b0, b1, harmonyAt) {
  const notes = [], seen = {};
  for (const ev of crossings(cfg, b0, b1)) {
    if (!keeps(cfg, ev)) continue;
    const h = harmonyAt(ev.beat);
    const pitch = pitchFor(cfg, toneLadder(h.pcs, cfg.low, cfg.range), ev);
    const key = ev.beat.toFixed(9) + "/" + pitch + "/" + cfg.gates[ev.gate].channel;
    if (seen[key]) continue;           // two petals on one note at one instant: one note
    seen[key] = true;
    notes.push({
      beat: ev.beat,
      pitch,
      velocity: velocityFor(ev),
      length: cfg.length,
      channel: cfg.gates[ev.gate].channel,
      petal: ev.petal,
      gate: ev.gate,
      angle: ev.angle,                 // where on its ring it plays (for the picture)
    });
  }
  const pads = chordStarts(cfg, b0, b1).map((beat) => ({ beat, notes: harmonyAt(beat).pad, length: cfg.beatsPerChord }));
  return { notes, pads };
}

/**
 * Rosette: the MNodes side: the Script node's callbacks, the clock, the input
 * notes and the drawing. build.mjs puts HARMONY, QUALITIES and rosette-core.js
 * above this, in one Script.
 *
 * Wiring (project.json does it):
 *   In 1  <- MIDI To Data: Note Number      (held notes: they become the chord)
 *   In 2  <- MIDI To Data: Gate
 *   Out 1 -> Scene: Objects                 (the rosette and its controls, drawn here)
 *   Out 2 -> the chord's name, as text
 *   MIDI 1 -> the petals' notes (to a Poly Module voice, and to MIDI Out for the DAW)
 *   MIDI 2 -> the chord pads, ProgGenie-voiced (channel 2)
 *
 * Time: with the DAW (or MNodes' transport) playing, the beat is the
 * transport's. Stopped, PLAY runs Rosette on its own: the beat comes from now()
 * and the tempo, from the moment PLAY was pressed. Either way each tick plans
 * the beats from where the last tick stopped to a little ahead, and every note
 * goes out with `at`, on its exact sample.
 *
 * The lines, as Harmony Bloom has them: drag on the rosette to draw one (up to
 * MAX_LINES), drag a line to move it, drag an end to turn or stretch it,
 * double-click (or right-click) a line to take it away. They are kept with the
 * project. A note that plays flashes where its petal crossed the line, at the
 * moment it sounds; a crossing that density or chance left out does not.
 */

const LOOKAHEAD = 0.25;            // beats planned past the beat now
const W = 520, H = 620, CX = 260, CY = 250, R1 = 200;   // the drawing's units; R1 the outer ring
const TOP = 8, BOTTOM = 466;       // where lines can be drawn (above the progression and the controls)
const MAX_LINES = 8, MIN_LINE = 12;
const INK = "#1d1b17", PAPER = "#f4efe4", ACCENT = "#c2410c", SOFT = "#8a8173", RING = "#d9cfbd";
const KEYS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

let cfg, harmony, held = [], lastNote = 60, until = null, freeStart = null, freeBpm = 100;
let c = null, petalDots = [], lineObjs = [], chordText = null, progText = null;
let pending = [], petalLit = [], lineLit = [], drawing = null;

// ---------------------------------------------------------------- harmony

/** The progression as chords: labels, symbols, pitch classes and the pads' voicing, led one to the next. */
function buildHarmony() {
  const labels = generateProgression(HARMONY, cfg.mode, cfg.chords, cfg.seed);
  const chords = [];
  let prev = null;
  for (const label of labels) {
    const r = realize(HARMONY, cfg.mode, label, cfg.tonic);
    const pad = voiceLead(prev, r.pcs, cfg.padLow);
    prev = pad;
    chords.push({ label, symbol: symbolOf(HARMONY, cfg.mode, label, cfg.tonic), pcs: r.pcs, pad });
  }
  return chords;
}

/** The chord at a beat: the held notes when two or more are held, else the progression's. */
function harmonyAt(beat) {
  if (held.length >= 2) {
    const pcs = [];
    for (const n of held) if (pcs.indexOf(mod12(n)) < 0) pcs.push(mod12(n));
    return { pcs, pad: held.slice().sort((a, b) => a - b), symbol: nameChord(QUALITIES, held) || "held" };
  }
  return harmony[chordIndexAt(cfg, beat, harmony.length)];
}

// ---------------------------------------------------------------- the clock

/** The beat now, and the time a beat falls at: the transport's when it plays, else our own from PLAY. */
function clock() {
  const t = transport();
  if (t.playing) return { beat: t.beat, at: (b) => atBeat(b), bpm: t.bpm, running: true };
  if (freeStart === null) return { beat: 0, at: null, bpm: freeBpm, running: false };
  const spb = 60 / freeBpm;
  return { beat: (now() - freeStart) / spb, at: (b) => freeStart + b * spb, bpm: freeBpm, running: true };
}

function onTick() {
  const k = clock();
  if (!k.running) {
    until = null;
    pending = [];
    draw(null);
    return;
  }
  // From where the last tick stopped; afresh after a stop or a jump of the transport (a loop, a locate).
  let b0 = until === null || k.beat < until - 2 * LOOKAHEAD || k.beat > until + 4 ? k.beat : until;
  const b1 = k.beat + LOOKAHEAD;
  if (b1 > b0) {
    const p = plan(cfg, b0, b1, harmonyAt);
    const spb = 60 / k.bpm;
    for (const n of p.notes) {
      const at = k.at(n.beat);
      note(1, n.pitch, n.velocity, n.length * spb, { at, channel: n.channel });
      pending.push({ at, petal: n.petal, gate: n.gate, angle: n.angle });   // its flash, when it sounds
    }
    for (const pad of p.pads)
      for (const n of pad.notes) note(2, n, 64, pad.length * spb * 0.97, { at: k.at(pad.beat), channel: 2 });
    until = b1;
  }
  flashDue();
  draw(k.beat);
}

// ---------------------------------------------------------------- the input notes

function onInput(n, value) {
  if (n === 1) {
    lastNote = Math.round(value);
  } else if (n === 2) {               // MIDI To Data sends Note Number before Gate
    const i = held.indexOf(lastNote);
    if (value > 0 && i < 0) held.push(lastNote);
    if (!(value > 0) && i >= 0) held.splice(i, 1);
  }
}

// ---------------------------------------------------------------- the drawing

const ringOf = (i) => R1 * ringRadius(cfg, i);
const polar = (angle, r) => { const p = pointAt(angle, r); return [CX + p[0], CY + p[1]]; };
const toUnits = (x, y) => [(x - CX) / R1, (y - CY) / R1];
const toCanvas = (x, y) => [CX + x * R1, CY + y * R1];
const clampX = (x) => Math.max(TOP, Math.min(W - TOP, x));
const clampY = (y) => Math.max(TOP, Math.min(BOTTOM, y));

/** Everything, made again whenever what is drawn changes in number (petals, lines, the key). */
function layout() {
  c.clear();
  c.size(W, H);
  c.background(PAPER);
  petalDots = [];
  lineObjs = [];
  petalLit = [];
  lineLit = [];
  for (let i = 0; i < cfg.petals; i++)
    c.circle({ x: CX, y: CY, r: ringOf(i), stroke: RING, strokeWidth: 1, fill: "#00000000", interactive: false });
  chordText = c.text({ x: CX, y: CY + 6, text: "", size: 22, align: "center", fill: INK, interactive: false });
  for (let j = 0; j < cfg.gates.length; j++) lineObjs.push(makeLine(j));
  for (let i = 0; i < cfg.petals; i++)          // a Scene keeps at most 8 trails: the inner petals have them
    petalDots.push(c.circle({ x: CX, y: CY - ringOf(i), r: 7, fill: INK, trail: i < 8 ? 0.3 : 0, interactive: false }));
  progText = c.text({ x: CX, y: 482, text: harmony.map((h) => h.symbol).join("  "), size: 13, align: "center",
    fill: SOFT, maxTextWidth: 490, interactive: false });
  c.text({ x: CX, y: 606, size: 10, align: "center", fill: SOFT, interactive: false, maxTextWidth: 500,
    text: "drag: draw a line  /  drag a line or an end: move it  /  double-click a line: remove it" });
  controls();
  listen();
}

/** Line j, its two ends to drag, and what the mouse does to them. */
function makeLine(j) {
  const g = cfg.gates[j];
  const [x1, y1] = toCanvas(g.x1, g.y1), [x2, y2] = toCanvas(g.x2, g.y2);
  const line = c.line({ x1, y1, x2, y2, stroke: SOFT, width: 2, cap: "round", hitPad: 7, cursor: "move",
    tooltip: "drag to move, double-click to remove" });
  const ends = [c.circle({ x: x1, y: y1, r: 4, fill: SOFT, hitPad: 6, cursor: "grab" }),
    c.circle({ x: x2, y: y2, r: 4, fill: SOFT, hitPad: 6, cursor: "grab" })];
  const o = { line, ends };
  line.on("drag", (e) => {
    const p = toCanvas(cfg.gates[j].x1, cfg.gates[j].y1), q = toCanvas(cfg.gates[j].x2, cfg.gates[j].y2);
    const dx = Math.max(TOP - Math.min(p[0], q[0]), Math.min(W - TOP - Math.max(p[0], q[0]), e.dx));
    const dy = Math.max(TOP - Math.min(p[1], q[1]), Math.min(BOTTOM - Math.max(p[1], q[1]), e.dy));
    moveEnd(j, 0, p[0] + dx, p[1] + dy);
    moveEnd(j, 1, q[0] + dx, q[1] + dy);
    if (e.stop) e.stop();
  });
  const remove = (e) => {
    if (e && e.stop) e.stop();
    cfg.gates.splice(j, 1);
    layout();
  };
  line.on("doubleclick", remove);
  line.on("rightclick", remove);
  for (let k = 0; k < 2; k++) {
    ends[k].on("drag", (e) => { moveEnd(j, k, clampX(e.x), clampY(e.y)); if (e.stop) e.stop(); });
    ends[k].on("dragstart", (e) => { if (e.stop) e.stop(); });
  }
  line.on("dragstart", (e) => { if (e.stop) e.stop(); });
  return o;
}

/** One end of line j to a point of the Scene: the line, its handle and the kept line follow. */
function moveEnd(j, k, x, y) {
  const g = cfg.gates[j], o = lineObjs[j];
  const [ux, uy] = toUnits(x, y);
  if (k === 0) { g.x1 = ux; g.y1 = uy; o.line.set({ x1: x, y1: y }); }
  else { g.x2 = ux; g.y2 = uy; o.line.set({ x2: x, y2: y }); }
  o.ends[k].set({ x, y });
}

/**
 * Drawing a new line: from where the drag starts on the rosette, to where it
 * ends. Heard on the Scene, after its objects: a drag on a line or a control
 * never gets here. Made again with the drawing (in case clear() lets them go),
 * the ones before taken off first.
 */
let heard = null;
function listen() {
  if (heard) for (const name in heard) c.off(name, heard[name]);
  heard = {};
  heard.dragstart = (e) => {
    const x = e.x - (e.totalX || 0), y = e.y - (e.totalY || 0);
    if (y > BOTTOM || cfg.gates.length >= MAX_LINES) return;
    const [ux, uy] = toUnits(x, y);
    cfg.gates.push({ x1: ux, y1: uy, x2: ux, y2: uy, octave: 0, chance: 1, channel: 1 });
    drawing = cfg.gates.length - 1;
    lineObjs.push(makeLine(drawing));
    moveEnd(drawing, 1, clampX(e.x), clampY(e.y));
  };
  heard.drag = (e) => { if (drawing !== null) moveEnd(drawing, 1, clampX(e.x), clampY(e.y)); };
  heard.dragend = () => {
    if (drawing === null) return;
    const g = cfg.gates[drawing];
    drawing = null;
    if (Math.hypot(g.x2 - g.x1, g.y2 - g.y1) * R1 < MIN_LINE) cfg.gates.pop();
    layout();                         // the new line's handlers, numbered with the rest
  };
  for (const name in heard) c.on(name, heard[name]);
}

/** The notes whose time has come: a ring of light where each crossed its line, its petal and its line lit. */
function flashDue() {
  if (!c) return;
  const t = now(), keep = [];
  for (const f of pending) {
    if (f.at > t) { keep.push(f); continue; }
    if (f.petal >= cfg.petals) continue;
    const [x, y] = polar(f.angle, ringOf(f.petal));
    const ring = c.circle({ x, y, r: 6, fill: "#00000000", stroke: ACCENT, strokeWidth: 2.5, opacity: 0.9, interactive: false });
    ring.animate({ r: 20, opacity: 0 }, { duration: 0.45, ease: "outCubic" }, () => ring.remove());
    petalLit[f.petal] = t + 0.12;
    lineLit[f.gate] = t + 0.1;
  }
  pending = keep;
}

/** Where the petals are: from the beat, not from a counter. A petal and its line light as its note sounds. */
function draw(beat) {
  if (!c) return;
  const t = now();
  for (let i = 0; i < petalDots.length; i++) {
    const a = beat === null ? (cfg.stagger * i) / cfg.petals : petalAngle(cfg, i, beat);
    const [x, y] = polar(a, ringOf(i));
    const lit = petalLit[i] > t;
    petalDots[i].set({ x, y, fill: lit ? ACCENT : INK, r: lit ? 10 : 7 });
  }
  for (let j = 0; j < lineObjs.length; j++) {
    const lit = lineLit[j] > t;
    lineObjs[j].line.set({ stroke: lit ? ACCENT : SOFT, width: lit ? 3 : 2 });
  }
  const h = beat === null ? harmony[0] : harmonyAt(beat);
  const name = h.symbol || "";
  if (chordText && chordText.get("text") !== name) {
    chordText.set({ text: name });
    out(2, name);
  }
}

/** The controls, under the rosette. Each is kept with the project under its name; `param` puts it in the DAW. */
function controls() {
  c.theme({ accent: ACCENT, body: "#e9e1d2", edge: "#cfc4b0", track: RING, text: INK, label: SOFT, font: 11 });
  const y = 540, again = () => { harmony = buildHarmony(); layout(); };
  c.knob({ x: 40, y, size: 52, name: "density", label: "DENSITY", value: cfg.density, min: 0, max: 1, param: true,
    onChange: (v) => { cfg.density = v; } });
  c.knob({ x: 104, y, size: 52, name: "spread", label: "SPREAD", value: cfg.spread, min: -3, max: 3, step: 1, param: true,
    onChange: (v) => { cfg.spread = Math.round(v); } });
  c.knob({ x: 168, y, size: 52, name: "petals", label: "PETALS", value: cfg.petals, min: 2, max: 16, step: 1,
    onChange: (v) => { if (Math.round(v) !== cfg.petals) { cfg.petals = Math.round(v); layout(); } } });
  c.knob({ x: 232, y, size: 52, name: "stagger", label: "STAGGER", value: cfg.stagger, min: 0, max: 1, param: true,
    onChange: (v) => { cfg.stagger = v; } });
  c.knob({ x: 296, y, size: 52, name: "key", label: "KEY", value: cfg.tonic, min: 0, max: 11, step: 1,
    format: (v) => KEYS[mod12(Math.round(v))],
    onChange: (v) => { if (Math.round(v) !== cfg.tonic) { cfg.tonic = Math.round(v); again(); } } });
  // The switches, with their names beside them (a toggle's own label would run off the Scene).
  c.toggle({ x: 342, y: 513, w: 40, h: 22, name: "minor", label: "", value: cfg.mode === "minor",
    onChange: (v) => { const m = v ? "minor" : "major"; if (m !== cfg.mode) { cfg.mode = m; again(); } } });
  c.text({ x: 388, y: 524, text: "MINOR", size: 11, fill: SOFT, baseline: "middle", interactive: false });
  c.toggle({ x: 342, y: 547, w: 40, h: 22, name: "loop", label: "", value: cfg.loop,
    onChange: (v) => { cfg.loop = !!v; } });
  c.text({ x: 388, y: 558, text: "LOOP", size: 11, fill: SOFT, baseline: "middle", interactive: false });
  c.button({ x: 440, y: 504, w: 70, h: 26, name: "play", label: "PLAY",
    onPress: () => { freeStart = freeStart === null ? now() : null; until = null; pending = []; } });
  c.button({ x: 440, y: 536, w: 70, h: 26, name: "new", label: "NEW",
    onPress: () => { cfg.seed = (cfg.seed % 9973) + 1; again(); } });
  c.button({ x: 440, y: 568, w: 70, h: 26, name: "lines", label: "2 LINES",
    tooltip: "back to the two lines from the centre",
    onPress: () => { cfg.gates = defaultConfig().gates; layout(); } });
}

// ---------------------------------------------------------------- start

function onStart() {
  cfg = state.cfg || defaultConfig();
  cfg.gates = (cfg.gates || defaultConfig().gates).map(gateLine);   // lines kept by Rosette v0 as angles
  state.cfg = cfg;                      // kept with the project (the knobs keep their own values too)
  harmony = buildHarmony();
  until = null;
  pending = [];
  c = canvas(1);
  layout();
  draw(null);
}
