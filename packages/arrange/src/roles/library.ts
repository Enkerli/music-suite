/**
 * The shipped roles, as data (docs/ROLES.md). Each one is a plain object that
 * validateRole accepts, so a role can just as well come from a file.
 */
import type { RoleSpec } from "./schema.js";

const role = (r: Omit<RoleSpec, "schemaVersion">): RoleSpec => ({ schemaVersion: 1, ...r });

export const ROLE_LIBRARY = [
  role({
    id: "voiced", name: "voiced (with the melody)",
    about: "As the voicing gives it: a note with every melody note, the homophony.",
    rhythm: { kind: "voiced" }, duration: { kind: "untilNext" }, pitch: { kind: "voiced" },
  }),
  role({
    id: "held", name: "held",
    about: "One note for each run of one pitch, held: a pad, a drone.",
    rhythm: { kind: "changes" }, duration: { kind: "hold" }, pitch: { kind: "voiced" },
  }),
  role({
    id: "pulse", name: "pulse (dm-dm)",
    about: "The barbershop bass's swung dm-dm, filling the beats where the lead holds.",
    source: "Barbershop practice",
    rhythm: { kind: "answer" }, duration: { kind: "gate", fraction: 0.75 }, pitch: { kind: "voiced" },
  }),
  role({
    id: "root-fifth", name: "root and fifth pulse",
    about: "The same pulse, root and fifth taking turns.",
    source: "Barbershop practice",
    rhythm: { kind: "answer" }, duration: { kind: "gate", fraction: 0.75 }, pitch: { kind: "degrees", cycle: ["R", "5"] },
  }),
  role({
    id: "steady", name: "steady beat",
    about: "The same pitch on every beat, whatever the lead does.",
    rhythm: { kind: "beats" }, duration: { kind: "gate", fraction: 0.75 }, pitch: { kind: "voiced" },
  }),
  role({
    id: "walking", name: "walking bass",
    about: "A note on every beat: the root on the change, chord tones, then a half step into the next root.",
    source: "Jazz walking bass",
    rhythm: { kind: "beats" }, duration: { kind: "untilNext" }, pitch: { kind: "walk", approach: "chromatic" },
  }),
  role({
    id: "funky", name: "funky bass",
    about: "A syncopated two-beat figure on root, root, flat seven and octave.",
    source: "Funk and soul bass lines",
    rhythm: { kind: "pattern", upi: "10010110", cycleBeats: 2 }, duration: { kind: "gate", fraction: 0.5 },
    pitch: { kind: "degrees", cycle: ["R", "R", "♭7", "8"] }, register: "range",
  }),
  role({
    id: "comping", name: "comping (guide tones)",
    about: "Short chords' thirds and sevenths on the offbeats, under the line.",
    source: "Jazz comping",
    rhythm: { kind: "pattern", upi: "0101", cycleBeats: 2 }, duration: { kind: "gate", fraction: 0.4 },
    pitch: { kind: "degrees", cycle: ["3", "7"] },
  }),
  role({
    id: "tamdilam", name: "tamdilam thirds",
    about: "With the lead, a third below in the key: parallel thirds, little motion of its own.",
    source: "Québécois néo-trad singing",
    rhythm: { kind: "lead" }, duration: { kind: "untilNext" }, pitch: { kind: "parallel", interval: -3, scale: "diatonic" },
    feel: "turlutte",
  }),
  role({
    id: "tamdilam-above", name: "tamdilam thirds above",
    about: "With the lead, a third above in the key or mode: the upper voice of parallel thirds.",
    source: "Québécois néo-trad singing (Les Charbonniers de l'Enfer, La comète)",
    rhythm: { kind: "lead" }, duration: { kind: "untilNext" }, pitch: { kind: "parallel", interval: 3, scale: "diatonic" },
    feel: "turlutte",
  }),
  role({
    id: "unison", name: "unison (with the lead)",
    about: "The lead's notes, sung with it (an octave away when the part sits lower or higher): a turlutte's unison, or a break.",
    source: "Acadian and Québécois turlutte (Sirens, Turlutte acadienne montréalaise; the breaks in La comète)",
    rhythm: { kind: "lead" }, duration: { kind: "untilNext" }, pitch: { kind: "parallel", interval: 0, scale: "chromatic" },
    feel: "turlutte",
  }),
  role({
    id: "ethiopiques", name: "Éthiopiques horns",
    about: "The lead doubled an octave below, as the horns of 1970s Addis Ababa bands play the line.",
    source: "Éthiopiques recordings (Mulatu Astatke, Mahmoud Ahmed)",
    rhythm: { kind: "lead" }, duration: { kind: "untilNext" }, pitch: { kind: "parallel", interval: -12, scale: "chromatic" },
    register: "range",
  }),
] as const satisfies readonly RoleSpec[];

export type Role = (typeof ROLE_LIBRARY)[number]["id"];
