<!-- =====================================================================
     THE SITE, IN ONE FILE.

     This is the single source of all text on the MTILT site (the mtilt-suite repo's Pages). Edit the
     prose freely. Then run:  npm run build-site
     …which repopulates docs/index.html and docs/content/*.md from this file.

     The only rule: keep the `<!-- kind ... -->` marker lines intact — they
     tell the generator where each block starts. Everything between markers is
     plain Markdown you can rewrite however you like. (Re-ordering app cards is
     fine; just move a whole `card` block. A card belongs to the `thread` above it.)
     ===================================================================== -->

<!-- meta -->
title: MTILT — Music Tech: Inclusive Learning & Teaching
description: Public Domain tools for playing with music: breath and wind controllers, chords to a full section, rhythm and gesture, and a workspace where they meet. Webapps, plugins for macOS, iPadOS and Linux, and a firmware for a small synth.

<!-- nav -->
brand: MTILT
link: Tools -> #wind
link: Start here -> doc.html?p=suite-guide
link: The story -> doc.html?p=the-story
link: Big bets -> doc.html?p=big-bets
link: Excerpts -> excerpts/
link: GitHub -> https://github.com/Enkerli/mtilt-suite

<!-- hero -->
eyebrow: MTILT · Music Tech: Inclusive Learning & Teaching
heading: Play **with** music using Public Domain tools. Explore breath, chords, rhythms, tunings, and expressive sounds
cta: [Read the story →](doc.html?p=the-story) primary
cta: [Browse the tools](#wind)
cta: [The big bets](doc.html?p=big-bets)

Playing *with* music is a unique experience. It’s about trying things, listening in new ways, noticing what you can’t really describe.
MTILT starts from what you hear and do, and explains after. It doesn’t take staff notation as the shape of music, or the piano keyboard as the shape of pitch.
The tools below work together in threads, and since all of them are in the Public Domain, you’re free to do **whatever you want** with them.

<!-- thread listen embed=excerpts/dio-smoothie-2026-11-29/ height=620 -->
Listen
Short recordings made with these tools: the notes and the breath that were played, against what came out, on one time line.
flow: play a take in **Vane** → one command makes it a page → embed it anywhere (an iframe, or an MP4 for newsletters)

<!-- card excerpts link=excerpts/ kind=page docs=https://github.com/Enkerli/mtilt-suite/tree/main/tools/player-kit -->
Excerpts
Every excerpt so far, each linked to the tool that made it, with the snippet to embed it. Or load your own MIDI, audio, screen capture or voice into the same player.

<!-- thread wind -->
Breath and wind
Play a wind controller and hear it as an instrument, on a computer or on a small synth.
flow: a breath controller → **Manifold** (what it actually sends) → the **Breath Router** or **Flue** (cleaned up and shaped) → **Vane** on a computer, or **mvane yard** on the FM-1 → **Cushion** (the room around it)

<!-- card vane link=apps/vane/ repo=https://github.com/Enkerli/Vane -->
Vane
An expressive wavetable synth with support for breath, pressure, and slide. WindCore, its reed and cone model, is the same one the FM-1 plays.

<!-- card mvane-yard link=https://enkerli.github.io/mvane-yard/ kind=page docs=https://github.com/Enkerli/mvane-yard/blob/main/docs/MANUAL.md repo=https://github.com/Enkerli/mvane-yard -->
mvane yard (FM-1)
A firmware for the M-VAVE FM-1: chords from any of the 4096 pitch-class sets, UPI rhythms for its arpeggiator, WindCore, a recorder that is always on, and the suite's arranger. Its page brings the takes to a computer as MIDI.

<!-- card breath-router link=apps/breath-router/ docs=https://github.com/Enkerli/mtilt-suite/blob/main/examples/breath-router/README.md repo=https://github.com/Enkerli/Flue -->
Breath Router and Flue
Between a breath controller and a synth: filters the glitches, reshapes the breath, smooths 7-bit steps into a 14-bit curve, holds back fingering flubs. The page needs Chrome or Edge (Demo input works with no controller); Flue is the same thing as a plugin.

<!-- card manifold link=https://github.com/Enkerli/manifold kind=repo -->
Manifold
What expressive controllers actually send, not their marketing copy: every parameter classified, measured with a probe, marked by how well it has been checked.

<!-- card cushion link=https://github.com/Enkerli/Vane/blob/main/Cushion/README.md kind=plugin docs=big-bets -->
Cushion
A warm room reverb for wind and voice sections: carpet, fabric and wood, not metallic, not dry. A plugin for now (VST3 and LV2 on Linux), with displays that show the room its knobs make. On the FM-1, a smaller room is an idea to try.

<!-- thread chords -->
Chords to a section
Start from chords, find a melody, hear it as a section, and keep what you like. Each step offers versions, and your picks teach it your taste.
flow: **ProgGenie** (the chords) → a melody over them (**Consort**’s own, or **MelGen** on iPad and Mac, now parked) → **Consort** (saxes, a quartet, a choir, tuned chord by chord; also on the FM-1) → **MIDIcurator** (keep, curate, vary)

<!-- card proggenie link=apps/proggenie/ docs=proggenie-story -->
ProgGenie (aka “Progression Studio”)
Generate jazz chord progressions, edit them on a leadsheet, play (with) them, understand some harmony.

<!-- card arranger link=apps/arranger/ docs=big-bets -->
Consort
Chords, then a melody, then five saxes, a barbershop quartet, a choir, or lines against it. Pick the version you like at each step, and your picks teach it your taste. Each voicing says why it sounds the way it does. Every version saves as MIDI as soon as it’s made; also a plugin (formerly the Arranger) that plays it with your DAW.

<!-- card melgen link=https://github.com/Enkerli/MelGen kind=repo -->
MelGen
A melody plugin for iPad and Mac (AUv3): type a leadsheet, and Apple’s on-device model writes a line over it, looped as MIDI. No network, no account. Takes are judged in passes, the way MIDIcurator judges clips. Parked since December 2026, with the rest of the Swift line.

<!-- card midicurator link=apps/midicurator/ -->
MIDIcurator
Collect MIDI clips and generate some variations.

<!-- thread rhythm -->
Rhythm and gesture
Patterns you can type, gestures you can draw, curves you can play.
flow: **Serpe** types rhythms in UPI (the notation the FM-1’s arpeggiator reads) · **Twirl** turns a gesture into loops with a life of their own · **DrawnQurve** draws curves that drive a synth (**Vane** included)

<!-- card serpe link=apps/serpe/ -->
Serpe
Explore rhythmic patterns and morph them.

<!-- card twirl link=apps/twirl/ docs=twirl-guide -->
Twirl
Draw a gesture and hear it. It keeps looping, drifting and spinning; loops touch, trade, have children and change over time. Works with a finger or a pencil on iPad, too.

<!-- card drawnqurve link=apps/drawnqurve/ -->
DrawnQurve
Draw a “qurve” for notes, pitch, or modulation. You can quantize those by scale or rhythm.

<!-- thread meet -->
Where they meet
One page where the pieces connect: modules talk over a shared bus, and keys, MIDI and the command line can drive any of them.
flow: Vane Synth · Pattern (UPI) · Progression · GloriArp · PCS Pads · Drum Kit · Recorder · Library · Bindings · RND Companion … 22 modules in all

<!-- card workspace link=apps/workspace/ docs=control-plane -->
Workspace
Put the modules you want on one page and wire them: a progression into GloriArp into Vane, a UPI pattern into the drum kit, your MIDI controller onto any control. Also a plugin, so the same page works inside a DAW.

<!-- sides -->
Side quests and supporting work
Smaller tools, references and research that the threads lean on, or that grew beside them.

<!-- side pickpcs link=apps/pickpcs/ -->
PickPCS
Explore sets of notes on an interactive ring, including chords and scales.

<!-- side chord-dictionary link=apps/chord-dictionary/ -->
Chord Dictionary
Look up chords and display them in a circle or on a grid (square or hex).

<!-- side exquisite-fingerings link=apps/exquisite/ -->
Exquisite Fingerings
Chords and scales on pad grids: square (Launchpad, Push) or hex (Exquis).

<!-- side pitchfold link=apps/pitchfold/ -->
PitchFold
A scale and pitch quantizer: build sets of pitches on the ring, snap incoming notes to them.

<!-- side style-gallery link=apps/style-gallery/ -->
Style Gallery
The "paper & ink" design system, live: the colours, type, and components every app is built from.

<!-- side rnd-companion link=https://github.com/Enkerli/rnd-companion -->
RND Companion
Capture, send and curate patch seeds on a Cymaforma RND Synth, over SysEx (a plugin, and a Workspace module).

<!-- side pitch-ontology link=https://enkerli.github.io/pitch-ontology/ repo=https://github.com/Enkerli/pitch-ontology -->
Pitch Ontology
Preliminary work toward a situated ontology of pitch and rhythm, with no tradition as the unmarked default.

<!-- side patch-panel link=https://enkerli.github.io/patch-panel/ repo=https://github.com/Enkerli/patch-panel -->
Patch Panel
A cabinet of software modular systems for sound and image, every claim tagged with its evidence.

<!-- side mtiltprep link=https://github.com/Enkerli/MTILTprep -->
MTILTprep
The research notes behind MTILT: workshop scenarios, a cabinet of representations, the landscape, what the repositories already know.

<!-- docs -->
Documentation
Start with the suite story; the deeper docs cover ProgGenie, Twirl, and the big bets (arranging, tuning, a room reverb).

<!-- doclink suite-guide page=suite-guide -->
Start Here — A Guide to the Suite
Doors into every tool: hear something now, explore rhythm, plug in a keyboard. No theory needed, no fixed order.

<!-- doclink the-story page=the-story -->
The Suite
A plain-language tour of the whole family — what it is and how the apps fit together.

<!-- doclink proggenie-story page=proggenie-story -->
ProgGenie — Story
What’s behind these chord progressions, anyway?

<!-- doclink user-guide page=user-guide -->
ProgGenie User Guide
How to use the ProgGenie chord progression generator, step by step.

<!-- doclink control-plane page=control-plane -->
Connecting & Automating the Tools
The command line, tool-to-tool messages, keyboard & MIDI shortcuts, and the workspace.

<!-- doclink architecture page=architecture -->
Architecture
The code: data model, theory modules, the three runtimes.

<!-- doclink twirl-guide page=twirl-guide -->
Twirl — Guide
Draw, hear, and play with loops that have a life of their own: every gesture, setting and key.

<!-- doclink big-bets page=big-bets -->
The Big Bets: Arranging, Tuning, a Warm Room
One line in, a section out; each chord tuned as one harmonic series; a reverb for wind and voice. How they work, what to tweak, and how to play with them.

<!-- doclink arranging-examples page=arranging-examples -->
Arrangements from Lead Sheets
Four public-domain tunes arranged for saxes, a barbershop quartet and a choir, as scores, with a comparison against Bach.

<!-- doclink harmonize page=harmonize -->
Chords for a Melody
A melody in, chords suggested under it in versions, contemporary (colour, Lydian) or functional, each chord with its reasons; the one you pick goes to the arranger.

<!-- doclink small-local-model page=small-local-model -->
A Small Local Model for the Suite
Research and a plan for small learners that answer your playing: one per musical dimension, taught by keeping or skipping what they propose, running on a Mac, an iPad or a Pi.

<!-- doclink history page=history -->
History & Roadmap
How it got here, and where it's going.

<!-- note -->
**Where things run.** Cards marked “Open app” are live builds served from this site (`docs/apps/<slug>/`), built from source in the [mtilt-suite repo](https://github.com/Enkerli/mtilt-suite) on every change, including the web UIs that PitchFold, DrawnQurve, Vane, Serpe and the Workspace also run inside their plugins. Some browsers don’t support the technology behind them: most don’t work in a browser on iPad (Twirl does), and the MIDI ones need Chrome or Edge. There are plugin and standalone versions of most of them for Mac and iPad, and some for Linux. mvane yard, Pitch Ontology and Patch Panel have pages of their own; MelGen, Manifold, Cushion and RND Companion open on their repositories.

<!-- footer -->
MTILT · All these tools are Public Domain. ProgGenie uses transition statistics derived from the Impro-Visor imaginary-book corpus (GPL) without publishing the leadsheets. · [github.com/Enkerli/mtilt-suite](https://github.com/Enkerli/mtilt-suite)

<!-- page the-story -->

# The MTILT Suite — the story

*A plain-language tour of the whole set of tools, no music theory or coding required.*

## Several tools to play **with** music

This suite lets you explore different dimensions of music. You can use these tools to **play with** musical ideas. There are aspects you can see or read. Mostly, though, you should be able to listen to things in a different way.

You can learn about harmony by exploring chords and chord progressions. You can learn about rhythm by exploring patterns. You can also draw music and change it in unusual ways.

Each of these tools is the result of a separate [vibecoding](https://en.wikipedia.org/wiki/Vibe_coding) process. Each time, I started with an idea and interacted with Generative AI tools like Claude Code to make that idea into a usable tool. In other words, designing and developing these tools, like using them, is a form of open exploration.

At the same time, I’m making these tools look and feel similar to one another. Plus there’s some interaction between them. For instance, a chord progression from ProgGenie can be used in MIDIcurator and you can create an expressive “qurve” in DrawnQurve and play with it in the Vane synth.
 
## The shared foundation

Underneath every app sits a single **music-theory core** — a  library for knowledge about notes, chords, scales, rhythms, and how they relate. Every app draws on the same brain, so a chord named in one place means exactly the same thing everywhere. (That core is also the *reference*: its answers match regardless of version. In this way, the suite can grow without drifting.)

Most of these apps also share a look and feel: a calm **"paper & ink"** style, using the same colours and typography throughout. At some point, moving between tools should feel like staying in the same room.

## The apps

- **ProgGenie** *(aka Progression Studio)* — a front door to harmony. It writes jazz chord progressions
  drawn from the habits of 2,611 Jazz standards, lets you edit them on a leadsheet, plays them back, and quietly explains what's going on. It runs in a
  browser, as its own app, and as a plug-in inside studio software.
- **MIDIcurator** — a tool for musical pattern. Drop in MIDI clips, display them, play (with) them, and have their chords named for you. You can tag, rate, and search patterns in your library. You can also create variants of any pattern.
- **PickPCS** — a playground for **sets of notes**. Build a chord or scale on
  concentric rings laid out by the circle of fifths, and see how the bigger
  scale families and the smaller chords nested inside them relate.
- **Chord Dictionary** — the shared reference the others lean on: look up any
  chord by name or by its notes, with its spelling, its fingerprint, and its
  aliases. Plain, fast, and authoritative.
- **Exquisite Fingerings** — chords and scales laid out on **isomorphic pad
  grids** (square, like a Launchpad; hex, like the Exquis controller) — the way
  you actually reach for them. Highlight a scale, work out a fingering, save the
  shape.
- **Style Gallery** — the "paper & ink" design system itself, on a page: the
  colours, type, and building blocks every app is made of. If something looks
  wrong across the suite, this is where you'd see it first.

## How they fit together

I’m working a playflow for several of these tools. At this point, you can bring material from one tool to the other and play with it. In most cases, the transfer is about MIDI, an old protocol to get musical instruments and tools to communicate with one another. What’s brought over is musical information, not sound. Except in the case of the Vane expressive synth which produces sound.

Here’s a possible playflow:

> **harmony → curation → rhythm → expression → sound**

Write a progression in **ProgGenie**, send it to **MIDIcurator** to play with it and generate some variants, explore **rhythm** with **Serpe**, shape its **expression** with **DrawnQurve**, and give it a **sound** with **Vane**. 

There are plugin versions for most of these tools, for use in a plugin host or Digital Audio Workstation (DAW). These work on both Mac and iPad. Some even work on the Raspberry Pi.

## A standing promise

ProgGenie uses information derived from the leadsheets of 2,611 Jazz standards. It only
ever keeps the “habits” from these chord progressions: which chords tend to follow which. It doesn’t keep the songs
themselves. The original charts never left the machine and will never get published. The suggestions carry the collective data from thousands of tunes without copying any single one.

## Where they run

In a web browser, on a Mac, on an iPad, or inside studio software. They’re the same tools in different environments.

---

Want to go deeper on chord progressions? Read **[ProgGenie's own
story](doc.html?p=proggenie-story)**, its **[user guide](doc.html?p=user-guide)**,
the **[architecture](doc.html?p=architecture)**, or the
**[history & roadmap](doc.html?p=history)**.

<!-- page proggenie-story -->

# ProgGenie — the story

*A plain-language tour, for anyone — no music theory or coding required.*

## What it is

Many pieces of music are built around chords, sets of notes played together. Moving from one chord to another is an important part of musical structure in many genres. In Jazz, for instance, chords are the basis of improvisation as players will choose notes which fit a chord context.
The order of moves between chords is the “chord progression”.  ProgGenie (aka *Progression Studio*) is
a tool for generating, modifying, and understanding those progressions. It can serve as a chord progression sketchpad with some smarts built in.

## Where its ideas come from

Using a database of 2,611 Jazz standards, we’ve extracted the transitions between chords. What are the most likely options after a given chord? These transitions are set in a simple table that ProgGenie uses to generate chord progressions.
So its suggestions draw on
data from thousands of tunes.

## What you can do with it

- **Ask for an idea.** One button writes a fresh progression, any key, any
  length. Simple dials make it safer or more adventurous.
- **Make it yours.** Tap a chord to change it, move chords around, type a
  progression in by hand, or play chords on a music keyboard and have them
  written down for you.
- **Teach it your taste.** Give the moves you like a thumbs-up (and the ones you
  don't a thumbs-down); it remembers and leans your way next time. Your taste
  becomes a little profile you can save and reuse.
- **Hear it.** Play back the progression using an electronic instrument (such as a synth or sampler). While the progression plays, a *now-playing* card follows along, showing the
  current chord and what's coming next.
- **Pass it on.** Hand the result to the other tools in the family, or save it
  as a standard music file.

## It reads the music back to you

Beyond creating chord progressions, ProgGenie helps you understand them. It names each chord, shows
which notes are likely to work well over that chord and which to handle with care. The tool also points out
some important moments, such as a key change or a "coming-home" pattern. One tap flips
between chord names and a shorthand based on chords’ relationship to a key.

## The story so far

It began as a small experiment that could spit out plausible chord sequences. It grew into a more elaborate tool that we’re integrating into one member of a suite of music tools, some of which pass information to other tools. Along the way it was redesigned around a single
clear idea:

> The leadsheet is always the centre of the screen, and everything else is there to help it.

The generator proposes chords into the leadsheet, your playing writes into it, your taste colours it, the library remembers it.

From there it got a few more features around harmony, the relationships between chords, scales, and notes. The simple idea of holding things together in a leadsheet keeps the tool focused.

## Where it runs

The same program runs three ways: as a webapp, as a standalone app, and as a plugin inside music software. The webapp can be used on a variety of platforms, though not all browsers support it. The standalone and plugin work on both iPadOS and macOS.

<!-- page user-guide -->

# ProgGenie — User Guide

ProgGenie is built around a “leadsheet” as a series of chord names split across bars. By default, the tool generates a leadsheet. You can also type or paste a text version. Or add chords by playing them through MIDI. You can also rate a whole leadsheet or some parts of it. You can play it back using an electronic instrument. You can also send this leadsheet to another tool.

This guide walks through each of these possibilities.

---

## 1. Starting a progression — the four front doors

The **document strip** at the top names the current progression (title,
composer, a source badge) and offers four ways to begin:

- **New** — blank the sheet and start from scratch.
- **Generate** — *New take* re-rolls the generator (see §2). The sheet also
  updates live as you change generator settings.
- **Open…** — recall a progression from your **library** (the ones you've
  saved; the corpus itself is never browsable).
- **Type / paste a leadsheet…** (under *Import…*) — paste **bar notation** on
  one or more lines: bars split on `|`, a held bar repeats with `%`, chords
  within a bar are space-separated. Example: `Dm7 G7 | Cmaj7 | A7 | Dm7`. You
  can also **open a `.mid` file** (it reads the embedded progression).

A **blank sheet** shows a prompt with these options, so the text-entry path is
visible exactly when you'd reach for it.

> **Tip — chord names vs degrees.** When you paste chord names (`Cmaj7 Am7 …`)
> the editor switches to showing **chord names**. Flip any time with the
> **`I ⇄ Cmaj7`** button by the sheet (see §4).

---

## 2. Generating

The generator settings sit in labelled groups; the sheet regenerates live, and
**New take** re-rolls the random walk.

| Group | Control | What it does |
| --- | --- | --- |
| **Key** | Key, Mode | The home key (major/minor). |
| **Length & pacing** | Bars, Harmonic rhythm | How many bars, and the default chord length (1 beat … 4 bars, or *varied*). |
| **Source** | Engine, Start from | Corpus walk / corpus walk + cadence / circle of fifths; and an optional seed chord. |
| **Adventurousness** | Surprise, Freshness | *Surprise* reaches further down each transition's probability list; *Freshness* (faithful / fresh / bold) avoids clichés (repeats, quick returns, rote V→I). |
| **Voice** | Voicing, Voice-leading, Channels | Chord voicing shape; voice-leading mode (none / loose / strict); MIDI channel split (channels divide the output *by voice*). |
| **Depth** *(advanced ▸)* | Context, Reharm, Modulation | Generation depth — see below. |

**Depth** controls (occasionally set):

- **Context** — *variable-order Markov*. "2 chords" leans on what the corpus
  knows tends to follow a **two-chord** context (longer-range phrasing);
  "1 chord" is the plain first-order walk.
- **Reharm** — probabilistic **substitutions**: tritone (♭II7 for V7) and
  backdoor (♭VII7) dominants, *subtle* or *bold*.
- **Modulation** — **mechanical** key changes: a new corpus-common related key
  (dominant / subdominant / relative / up-a-step) every N bars, shown as real
  **sections** with a bold seam divider. (For *harmony-driven* key reading, use
  **implied keys** in §4.)

Everything is **seeded and deterministic**: the same settings give the same
progression. Save a whole settings set as a **Patch** (the *patch · Save…/Load…*
buttons) to recall a generator configuration later.

---

## 3. Editing the leadsheet

The leadsheet is a grid of bars; tap a tool, then work directly.

- **✏️ Edit** (default):
  - **Insert** — tap a **caret** (the `+` between cells, or the trailing `+`)
    to type a chord or pick a voice-led suggestion.
  - **Open a chord** — tap the cell to open the **inspector** (retype,
    consonance, duration, voicing lock/unlock, rate, why, the chord-scale grid,
    move, delete).
  - **Move a chord** — **press and hold** the cell to lift it (on desktop the
    cell shows a grab cursor; the `⠿` grip is the hint), then **tap a caret**
    to drop it. (Tap-the-grip → tap-a-caret also works, and is the
    keyboard-/precision-friendly path.)
  - **Duration** — in the inspector, a sole-in-bar chord can be held 1–4 bars
    (`%` repeat bars); a chord sharing a bar can be split to its own whole bar.
- **👍 / 👎** — *rating tools*: tap chords to reinforce or weaken the move
  *into* each one. This is **curation** (see §6); the cell tints to show it.

The **write cursor** is the blinking caret marking where the next inserted or
**played** chord lands; tap any caret to re-aim it (see §5).

---

## 4. Reading the harmony — display toggles (by the sheet)

These change how the sheet *reads*; none of them change the chords, the sound,
or the export.

- **`I ⇄ Cmaj7`** — show every chord as a **Roman degree** (composer view) or a
  **chord name** (reading/entering a known tune). Pasting chord names selects
  the name view automatically.
- **◇ implied keys** — **read the harmony** for local key areas: secondary
  dominants and ii–V–Is that tonicize a non-home chord (e.g. `A7 Dm7` → a brief
  D-minor area) are **re-spelled in their own key** with a **quiet tag** on the
  span (no divider, can start mid-bar). Works on generated, edited, **and
  pasted/imported** progressions — it's a re-reading, the chords don't move.
- **Motion** (off / notable / all) — the **transition-character overlay**: a
  **↝ arrow** marks root motion by a fifth (cadences: V→I, ii→V, secondary
  dominants), a **quiet underline** marks a step. *notable* hides ordinary
  diatonic steps so a busy tune isn't painted solid.

### The chord-scale (the inspector's hero)

Tap a chord to open its inspector and see its **chord-scale** on an
**isomorphic pad grid**:

- Geometry toggle — **▦ square** (chromatic rows in fourths; 5×5 ≈ two octaves)
  or **⬡ hex** (Exquis: major-3rd NE, minor-3rd NW).
- Roles read by **shape + glyph, never colour alone**: chord tone = solid pad,
  scale tone = outline, **tension** = dotted edge + `•`, **avoid** = dashed
  edge + `⊘`.
- A line names the scale and calls out avoid notes — **preferring the
  avoid-note-free scale** when one exists (e.g. Cmaj7 → *Lydian · or Ionian
  (avoid F)*).

---

## 5. Playing chords in by MIDI (plugin / standalone)

Route a MIDI keyboard into the plugin and play a chord. It's **identified and
held** (so you can release both hands), then shown as a **ghost cell at the
write cursor** inside the sheet:

- **✓** writes it, locking the **voicing as played**, and advances the cursor.
- **▸** opens *completions* ("one tone shy of a common chord") and *alternate
  voicings* (smoothest from the last chord), each one-tap.
- **✕** dismisses the held chord.
- Tap a caret to **re-aim** the cursor and write mid-progression.

The status line below the sheet shows MIDI routing and what's currently held.

---

## 6. Curation — shaping the generator's taste

Rating transitions builds a **profile** that biases what the generator
proposes (and what the MIDI picker suggests). Rate from three places — they all
feed **one functional, key-independent ledger**:

- per-chord **👍 / 👎** in the sheet (the move *into* a chord),
- **More like this / Bit meh** on a whole progression,
- the corpus stats view.

The curation panel shows **Your profile** as a *shape* — the strongest few
boosts and suppressions, with a count. The full ledger is one disclosure away
(**All weights**), with a **filter** (`from … into …` degree) — handy as the
list grows: "everything into V7". Because weights are functional, a V→I you
favoured in a C verse applies in a G bridge too. The inspector's **"why this
chord"** line closes the loop ("you favour V7→I").

Profiles **save/load** as JSON (Replace or Merge an incoming one).

---

## 7. Hearing it & the now-playing card

In the **web app and the JUCE standalone**, a **Play** button (with Tempo)
auditions the progression through WebAudio. In the **AUv3 plugin**, the **host
transport** drives playback (use your DAW's play button).

During playback a **now-playing card** follows the playhead: the **sounding
chord** big, its **chord-scale pad grid lit** (the tones pulse), and a **next
up** preview. The leadsheet's chord-follow highlight tracks the same playhead.

---

## 8. Sending it on — export & MIDIcurator

The progression travels as a **Standard MIDI File** that **embeds the canonical
progression** (so the suite can read it back):

- **Send to MIDIcurator** — the named destination; saves a leadsheet-bearing
  `.mid` you open in MIDIcurator.
- **Export MIDI file** — the same SMF as a plain file.
- **Copy chords** — the chord symbols to the clipboard.

Both routes write the same bytes through the native save/share path (no blob
downloads in the plugin's WebView). The filename uses the document title.

---

## 9. Library

**Save to library** snapshots the current progression (title · composer · key ·
bars · source) into local storage — the canonical Progression object, so locked
voicings and durations survive. **Open…** recalls one. The library holds **only
your own** progressions; the corpus is never browsable or exported.

---

## Keyboard & accessibility notes

- The leadsheet is operable by tap/click and keyboard; the move gesture has a
  no-drag fallback (tap to pick up → tap a caret to drop).
- Motion / role cues use **shape + glyph**, legible in greyscale and for
  colour-blind readers; colour only reinforces.
- Animations (cursor blink, the now-playing pulse) respect
  `prefers-reduced-motion`.
- Light "paper" theme is the default; **● Dark** is one tap away.

<!-- page suite-guide -->

# A Guide to the Suite

This is a set of small music tools that work together. They run in your
web browser, free, with nothing to install and no account to make. Some
also exist as plugins — versions that live inside music-making programs —
and as command-line tools, but the browser is the easiest way in, and
nothing here assumes you know music theory. If a musical word shows up,
it's explained right where it appears (and collected in the
[glossary](https://github.com/Enkerli/mtilt-suite/blob/main/docs/GLOSSARY.md)).

Two things worth knowing before you start:

- **Your stuff stays yours, on your device.** These tools don't have
  accounts, don't upload anything, and save your work in your own
  browser. Anything you export is a file on your computer, in an open
  format.
- **There is no right order.** The doors below are starting points, not
  steps. Start wherever your curiosity points; every tool links to the
  others.

*One technical note, once: a few features send or receive **MIDI** — the
common language musical devices use to say "play this note now" (it
carries instructions, not sound). Browsers based on Chrome (Chrome, Edge,
Brave) can talk MIDI to your hardware; Safari and Firefox can't — in
those, everything still works except talking to external gear, and the
tools say so with a "No Web MIDI" label rather than failing silently.*

---

## Door 1 · "I want to hear something now"

Open **ProgGenie**: <https://enkerli.github.io/mtilt-suite/apps/proggenie/>

Press **Play**. That's it — you're hearing a **chord progression**: a
sequence of chords (groups of notes played together), the harmonic
skeleton that most songs hang on. ProgGenie makes new ones by walking
through statistics gathered from thousands of jazz lead sheets — not by
copying any tune, but by learning which chord tends to follow which.

![ProgGenie: generator controls on top, the progression laid out as tappable chord cells below](assets/guide/proggenie.png)

Things to try, in any order:

- **New take** — a different progression from the same settings. The
  **Surprise** slider decides how adventurous the walk is.
- **Tap any chord** to open it: what's in it, which scale fits over it,
  and a pad-grid picture of it. The 👍/👎 tools teach the generator your
  taste — future takes lean toward what you liked.
- **Key** and **Bars** do what they say. "Harmonic rhythm" is how often
  the chord changes — every beat, every bar, and so on.
- **Save to library** keeps a progression in your browser;
  **Export MIDI file** writes it as a `.mid` file — a small standard
  file of playing instructions that any music program can open.

If you'd rather hear a **groove** — a bassline or a comping pattern with
rhythm to it — walk through Door 6 to the Workspace and add its
**GloriArp** module, or see MIDIcurator's groove panel (Door 4).

Or, if you'd rather make the sound with your hands, open **Twirl**:
<https://enkerli.github.io/mtilt-suite/apps/twirl/>

Draw anything on the sheet. You hear it as you draw it, and when you
let go it keeps going round as a **loop**. Higher on
the sheet is higher in pitch; the direction you move picks the sound
(right plucks, up rings a bell, down drums); a fast scribble is a shaker.
It works with a finger or a pencil on an iPad, too.

![Twirl: wind chimes, a dropped line, a shaker and a three-petalled rose on a lined sheet, each with its playhead and coloured note shapes](assets/guide/twirl.png)

Things to try: drag a loop somewhere else and hear it change; hold one to
see its settings (speed, rhythm, chords, how it moves); open the
**Toybox** for ready-made shapes (wind chimes, roses, a drum beat); at the
**More** level, **Mutate** gives a loop a child, a close variation that
answers it, and **Life** lets a loop bloom, swell, fade, or come and go. With a keyboard, **H** lists every key. The [Twirl guide](doc.html?p=twirl-guide) has the rest.

---

## Door 2 · "I like rhythm"

Open **Serpe**: <https://enkerli.github.io/mtilt-suite/apps/serpe/>

Serpe is a rhythm laboratory. A rhythm here is a **pattern**: a circle of
steps, some of which sound (onsets) and some of which are silent. You can
type patterns in a compact notation — `E(3,8)` means "spread 3 hits as
evenly as possible across 8 steps," which happens to be a rhythm heard in
music all over the world.

![Serpe: a pattern typed in notation, shown as a step lane and a circle, with transforms and analysis alongside](assets/guide/serpe.png)

Things to try:

- Type `E(3,8)`, then `E(5,8)`, then `E(5,13)` into the input and press
  play. Tap steps on the lane or the circle to edit them directly.
- The **generators** (Euclidean, polygon, random, and friends) invent
  patterns; the **transforms** (rotate, reverse, mutate…) reshape the
  one you have.
- **Analysis** tells you *about* your pattern — how even it is, how
  syncopated (how much it plays against the expected beat).
- With a MIDI-capable browser, Serpe can drive real hardware or other
  apps from the MIDI section.

### Counting in longs and shorts (additive / aksak meters)

Plenty of music counts a bar as a mix of **long and short beats** rather than
equal ones. The Balkan 9/8 is *short–short–short–long*: 2+2+2+3.

Two ways to write that:

```
A(2,2,2,3)        the beat groups, outright
D:2,3 ...-        dots and dashes, saying a short is 2 and a long is 3
```

`A(...)` is usually the clearer one, and it handles meters that aren't just
two lengths — `A(2,2,3)` is a 7/8, `A(2,3,2,2,2)` an 11/8. Rotations are
different rhythms and you write them as such: `A(2,2,3,2)`, `A(3,2,2,2)`.

*(Without the `D:` part, a dot is one step and a dash is two — so plain
`...-` is a short five-step figure, not a 9/8. `D:` is what sets the sizes.)*

### Playing ahead of or behind the beat (push/pull)

Human players don't land exactly on the grid — they lean ahead of the beat or
sit back behind it, and the leaning comes and goes in phrases. Charles Keil
called these *participatory discrepancies*, and they're a lot of what makes a
groove feel alive rather than typed in.

```
A(2,2,2,3) PD(20%)      a light lean
A(2,2,2,3) PD(60%)      a strong one
```

Or use the **Push / pull** slider under *Feel*. Either way it changes **when
the notes actually play** — you'll hear it.

Three things it deliberately isn't:

- **not swing**, which is a fixed long-short subdivision, identical every bar;
  push/pull wanders and differs each time round;
- **not random jitter**, which just sounds like sloppy playing — this
  accumulates and resolves, so the rhythm leans and then settles;
- **not a tempo change** — the downbeat stays put and each cycle lasts exactly
  as long as it should, so you can play along with it. It leans; it never
  drifts.

### Making notes longer or shorter

**Durations (long/short)** reads the *gaps* between your onsets. A tresillo
(`E(3,8)`) has gaps of 3, 3, 2 — two long, one short — so Serpe shows it as
`--.` (dash = long, dot = short) and names the shape *antibacchic*. Even
rhythms like `E(4,8)` have no contrast to read, and the panel says so.

This is about **how long each note lasts** — its length, not its placement.
(For placement, see push/pull above.) Write it with `LS(...)`:

```
E(3,8) LS(3)                the classic: a long lasts 3× a short, steady
E(3,8) LS(1.4..1.8)         a RANGE — the contrast breathes within it
E(3,8) LS(1.4..1.8, 70%)    …and how strongly it moves
```

Type that in Serpe's pattern field and the Durations controls follow it. It
works the same at the command line — `msuite pattern "E(3,8) LS(1.4..1.8,
70%)"` — and alongside everything else the notation does, so
`{101}E(5,8) LS(1.5..2)` accents *and* breathes.

Or set the same thing with the two controls:

- **Ratio** — how much longer a long is than a short. One number holds it
  steady. Set the **second number higher than the first** and you have a
  *range* — the room the rhythm is allowed to move in.
- **Push / pull** — how much it actually moves inside that range. At 0 the
  rhythm is metronomic. Raise it and the long notes lean and relax as they
  go, hardest away from the strong beats and pulled back into line on them.

**A range with no push/pull, or push/pull with no range, does nothing** —
one is the room, the other is the reason to move. Writing `LS(1.4..1.8)`
without a depth assumes you meant it and uses the whole range; the panel
tells you when a setting is inert.

The movement is not random jitter. It accumulates and resolves, the way a
player leans into a phrase and settles at the downbeat — the same "pocket"
idea GloriArp uses for its timing, applied here to duration. And it is
repeatable: the same settings give the same performance.

### Naming rhythms

Rhythms travel under names. Under **Patterns**, *import named…* takes one
line or a whole pasted list:

```
Fume-Fume: [0,2,4,7,9]/12     positions that sound, out of 12 steps
Bembé: 0x5BA:12               hex, if that's how you have them written
Tresillo: 10010010            1 = a hit, 0 = a rest
Gahu: E(7,12)                 or any Serpe notation
```

They join your library under their names, tagged with what Serpe worked out
about them — so the bembé bell arrives labelled `E(7,12,7)`: a *rotation* of
the same even 7-in-12 that gives Gahu. A bad line tells you which line it
was, and the rest still import.

No rhythms ship built in. Which timeline counts as "the" bembé depends on
who you learned it from, and putting one spelling in the app would quietly
turn a choice into a fact. The vocabulary is yours to bring.

The same pattern language runs everywhere in the suite — the Workspace's
Pattern module, the command line (`msuite upi "E(3,8)"`), and the Serpe
plugin are all the same engine.

---

## Door 3 · "I have a MIDI keyboard (or pads)"

Plug it in and open one of these in Chrome/Edge/Brave:

- **ProgGenie** (Door 1) hears the chord you're holding, names it, and
  offers to add it to your progression — a nice way to build harmony by
  ear.
- **PitchFold**: <https://enkerli.github.io/mtilt-suite/apps/pitchfold/>
  — choose a scale (a set of notes that sound good together), and
  PitchFold *folds* everything you play into it. Wrong notes stop being
  possible; mash the keyboard and it still comes out musical. Pick your
  keyboard under the MIDI chip (top right), pick a scale, play.

  ![PitchFold: a scale chosen on the note ring, snap direction and output range beside it](assets/guide/pitchfold.png)

- **Exquisite Fingerings**:
  <https://enkerli.github.io/mtilt-suite/apps/exquisite/> — for grid
  controllers (Exquis, Launchpad and similar), where notes are laid out
  in a honeycomb or square. It shows where chords and scales fall under
  your fingers, with the same colors the hardware uses.

  ![Exquisite Fingerings: a hex grid with a scale lit up, key and scale selectors above](assets/guide/exquisite.png)

No controller? Everything above also works with the mouse — you just
lose the "play it in" part.

---

## Door 4 · "I have MIDI files / I want to collect material"

Open **MIDIcurator**: <https://enkerli.github.io/mtilt-suite/apps/midicurator/>

MIDIcurator is a library for short musical ideas — **clips**. Drop MIDI
files onto it (or generate clips right there) and it analyzes each one:
what chords it implies, how it moves, what's inside. You can tag, filter,
search, audition, and export.

![MIDIcurator: the clip library on the left, a selected clip's piano-roll and analysis on the right](assets/guide/midicurator.png)

Things to try:

- **+ Generate progression** or **+ GloriArp groove** if you have no
  files handy — the library fills itself.
- **GloriArp** is the suite's accompaniment maker: it learns a *style*
  from a clip you like ("☆ learn clip as style") and can then play that
  style over any chord progression — a walking bass, a comping pattern —
  with knobs for how busy, how loose, how surprising. Styles travel as
  small `.json` files you can share between the webapp, the plugin, and
  the command line.
- **Variants** makes controlled variations of a clip — same idea,
  different density or feel.
- Deleting is safe: things delete immediately with an **Undo** offer,
  and only "Clear All" asks first.

ProgGenie's **Send to MIDIcurator** button writes a MIDI file that
carries the whole progression inside it — MIDIcurator reads it back with
the chords intact, not just the notes.

---

## Door 5 · "I want to understand what I'm hearing"

Three reference tools, best kept open in a tab while you work:

- **Chord Dictionary**:
  <https://enkerli.github.io/mtilt-suite/apps/chord-dictionary/> —
  167 chord types, each shown as notes, as a ring, and on a pad grid.
  The spelling is careful on purpose: the suite always names notes by
  their role (from G♯, the third is B♯ — not C), because the *function*
  of a note matters, not just its sound.

  ![Chord Dictionary: a chord spelled out with its ring and pad-grid pictures](assets/guide/chord-dictionary.png)

- **PickPCS**: <https://enkerli.github.io/mtilt-suite/apps/pickpcs/> —
  a playground for **note sets**: pick any combination of the twelve
  notes and see what shape it makes, what it's called, and what it's
  close to. PickPCS can *push* a set you like straight into PitchFold
  as a scale — the two are designed as a pair.

  ![PickPCS: the twelve-note ring with a set selected and named collections suggested](assets/guide/pickpcs.png)

- **DrawnQurve**: <https://enkerli.github.io/mtilt-suite/apps/drawnqurve/>
  — less about notes than about *motion*: draw a curve with your finger
  or mouse and it becomes a control movement — a filter opening, a
  vibrato deepening — sent as MIDI. Runs on macOS, iPad, and Linux as a
  plugin too.

  ![DrawnQurve: hand-drawn curves in colored lanes over a timeline](assets/guide/drawnqurve.png)

---

## Door 6 · "I want several tools at once"

Open the **Workspace**: <https://enkerli.github.io/mtilt-suite/apps/workspace/>

The Workspace is a bulletin board of small modules — a pattern box, a
chord namer, a groove maker, a recorder, a synthesizer — that all listen
to one shared **bus** (a message channel: when one module makes a chord
or a pattern, the others hear it and can react).

![Workspace: several modules arranged in a grid — control surface, pattern, bindings, bus monitor](assets/guide/workspace.png)

Things to try:

- **+ add module** → **GloriArp**, generate a groove, and **+ add
  module** → **Vane Synth** — the groove plays out loud through a real
  synthesizer voice, right in the browser.
- **Recorder** captures what crossed the bus; **Library** keeps things
  you save; **Bindings** maps your computer keyboard (or MIDI knobs) to
  module controls; **Bus Monitor** shows the messages flying by, which
  is the honest way to learn how the suite talks to itself.
- The **Bridge (CLI)** module connects the page to command-line tools
  running on your computer (Door 7) — a terminal pipeline can play into
  your browser tab.

---

## Door 7 · "I prefer the command line"

Everything above also runs headless — no window, no browser — via the
`msuite` command. From a copy of the
[mtilt-suite repository](https://github.com/Enkerli/mtilt-suite):

```bash
npm install                      # one-time setup; builds everything
npm run msuite -- chord 60 64 67 # "what chord is C·E·G?"
```

(`npm run msuite --` is the no-setup launcher; `npm link -w @enkerli/cli`
gives you a bare `msuite` if you prefer.) The fourteen commands, one
line each:

| Command | What it does |
|---|---|
| `chord 60 64 67` | names the chord those MIDI notes make |
| `pattern "E(3,8)"` | rhythm codecs — binary, hex, onsets, all views of one pattern |
| `upi "P(3,0)+P(5,0)"` | the full Serpe pattern language, with analysis |
| `describe vane` | list a tool's controllable parameters |
| `generate --mode major --length 8 --seed 42` | a progression from the corpus statistics (same seed = same result) |
| `smf "Dm7 G7 \| Cmaj7" -o out.mid` | chord names → a MIDI file other suite tools can read back |
| `accompany --progression "Dm7 \| G7" --seed 42 -o bass.mid` | GloriArp: a bassline over your chords, with a trace explaining every note |
| `style learn in.mid --chord Dm7 --id mine -o model.json` | learn an accompaniment style from MIDI files |
| `render 60 64 67 -o out.wav --breath 0.9` | actual audio through Vane's real synthesizer voice |
| `… --play \| play --midi-out <port>` | sends a pipeline's notes to a real MIDI port (Linux-first; `play --list` shows ports) |
| `send --to serpe --param density=0.7` | a control message, printed as one line of JSON |
| `recv` | read/validate those messages from a pipe |
| `bind stage.json --cc 74=40` | resolve a hardware knob through a control map |
| `bridge` | serve a pipeline to the browser (the Workspace's Bridge module) |

The commands pipe into each other Unix-style — `msuite accompany
--progression "Dm7 | G7" --play --loop | msuite bridge` runs a groove in
your terminal and hands it to a browser tab. The full matrix of what
runs where: [HEADLESS.md](https://github.com/Enkerli/mtilt-suite/blob/main/docs/HEADLESS.md).

---

## Door 8 · "I make music in a DAW"

A **DAW** (digital audio workstation — GarageBand, Logic, Ableton Live,
Reaper, AUM on iPad…) can host suite tools as **plugins**: the same
interfaces you've seen above, docked inside your project, synced to its
tempo and transport. Seven exist:

| Plugin | The same tool as… | Notes |
|---|---|---|
| ProgGenie | Door 1 | progressions follow the DAW's tempo; hears your MIDI keyboard |
| MIDIcurator | Door 4 | clip auditioning rides the DAW's play button |
| Serpe | Door 2 | the pattern engine drives your instruments |
| PitchFold | Door 3 | folds any track's notes into a scale |
| Suite Workspace | Door 6 | grooves leave as real MIDI; your hardware plays in |
| Vane | — | the suite's own instrument: a breath-first synthesizer, happiest with a wind controller or any source of expressive, continuous control |
| DrawnQurve | Door 5 | curves become automation for anything |

They're free, like everything here. Formats: AU, VST3, and standalone
apps on macOS; AUv3 on iPad; VST3/LV2 on Linux (plus CLAP for Vane and
the Workspace). Building them from source is spelled out, per platform,
in [BUILD.md](https://github.com/Enkerli/mtilt-suite/blob/main/BUILD.md) — and on iPad, run a plugin's standalone app
once so the DAW notices it.

---

## How the pieces talk to each other

No magic, four mechanisms, all inspectable:

1. **MIDI files** (`.mid`) — the paper mail. ProgGenie exports one,
   MIDIcurator imports it; the suite tucks the full chord information
   inside the file, so meaning survives the trip.
2. **The bus** — the Workspace's shared message channel. Modules (and
   suite web apps in other tabs) publish chords, patterns, and scales as
   small readable messages; the Bus Monitor module shows them raw.
3. **MIDI itself** — live note and control messages, to and from
   hardware (Chromium browsers) and inside a DAW (plugins).
4. **The bridge** — a tiny local server (`msuite bridge`) that lets a
   command-line pipeline feed a browser tab on the same machine.
   Chrome is the reliable browser for this one; the details and rough
   edges are honestly listed in [BUILD.md](https://github.com/Enkerli/mtilt-suite/blob/main/BUILD.md#3-connecting-the-deployed-workspace-to-your-local-machine-the-bridge).

## Where your things live

Saved progressions, styles, patterns, and settings stay in your
browser's local storage, on your machine — clearing the browser's site
data clears them, and exporting (MIDI or JSON files) is the durable copy.
The **Library** button in each app browses what you've saved. In plugins,
your work saves with the DAW project. The chord statistics ProgGenie
draws on are *derived numbers* (which chord follows which, how often) —
the underlying songbooks are not included, browsable, or reproducible
from them.

## Comfort

Every app shares the same top-right controls: **theme** (light/dark —
your choice sticks across all suite apps), **MIDI** status, and
**density** ("Cozy" spreads things out; compact fits more on screen).
Controls are keyboard-reachable, color never carries a meaning by
itself, and touch targets are sized for fingers. If something here falls
short for you, that's a bug worth reporting, not a fact of life.

---

*Words this guide introduced — chord, chord progression, MIDI, MIDI
file, DAW, plugin, standalone, bus, groove, pattern/onset, scale — live
in the [glossary](https://github.com/Enkerli/mtilt-suite/blob/main/docs/GLOSSARY.md) with the suite's more technical
vocabulary. Everything in the suite is Public Domain: use it, change it,
share it, no permission needed.*

<!-- page control-plane -->

# Connecting & automating the tools

Every tool in the suite works on its own — you never need any of this to play
with chords, rhythms, or sound. But the tools can also **talk to each other,
run without a window, and be driven from a keyboard or a MIDI controller.**
This guide covers those features: the command line, tool-to-tool messages,
shortcuts, and the single-page workspace. Reach for them when you want to
automate a step, wire two tools together, or build a hands-free setup.

> **Two conventions worth knowing.** Rhythm and pitch-class numbers read
> **leftmost = smallest** (the first step is the *ones* place), so the tresillo
> over 8 steps is `0x94` / `73`. Chord progressions are written as **bar
> notation** — bars split on `|`, chords space-separated (`Dm7 G7 | Cmaj7`) —
> the same notation ProgGenie uses.

---

## 1. The command line — running tools without a window

The suite ships a small command, **`msuite`**, that runs the tools' engines
with no GUI, no DAW, and no plugin host. After `npm install`, run it from the
project folder — the root script works without any global install:

```
npm run msuite -- <command> …
```

(Prefer a bare `msuite`? `npm link -w @enkerli/cli` puts it on your PATH. The
examples below write just `msuite <command>` for brevity.)

The commands fall into three groups.

**Ask about music** — analysis, printed to the screen:

| Command | What it does | Example |
| --- | --- | --- |
| `chord` | name a chord from notes or pitch classes | `msuite chord 60 64 67 71` → `Cmaj7` |
| `pattern` | show a rhythm in every notation | `msuite pattern "E(3,8)"` → onsets `[0 3 6]`, `0x94`, `d73` |
| `upi` | the full Serpe pattern language | `msuite upi "P(3,0)+P(5,0)"` → a 15-step polygon pattern |

**Make something** — writes a file or audio:

| Command | What it does | Example |
| --- | --- | --- |
| `generate` | a chord progression from the corpus statistics | `msuite generate --mode major --length 8 --seed 42` |
| `smf` | bar notation → a Standard MIDI File | `msuite smf "Dm7 G7 \| Cmaj7" -o out.mid` |
| `accompany` | walk a bassline through a progression (GloriArp) — pick a style (`--source funk-ghost`, `bossa`, `two-feel`) or put the notes on any Serpe rhythm (`--rhythm "E(3,8)"`) | `msuite accompany --progression "Dm7 \| G7 \| Cmaj7" --rhythm "E(3,8)" -o bass.mid` |
| `render` | notes → audio through Vane's real sound engine | `msuite render 60 64 67 -o out.wav --breath 0.9` |

**Connect tools** — the messaging commands (`send`, `recv`, `describe`,
`bind`) get their own sections below.

> **Reproducible by seed.** `generate` takes a `--seed`; the same seed always
> gives the same progression, so you can re-find one you liked. Add `--tonic C`
> to see the chords spelled out (`Cmaj7 | Dm7 | G7 …`), or `-o out.mid` to write
> it straight to a MIDI file.

---

## 2. Piping one tool into another

Because each command reads and writes plain text, you can **pipe** one into the
next with the ordinary `|` your shell already has — one tool's output becomes
the next one's input:

```
# generate a progression, then hear it through Vane
msuite generate --length 4 --seed 3 --tonic C -o take.mid

# generate a progression and walk a bassline through it (GloriArp)
msuite generate --mode minor --length 8 --seed 7 | msuite accompany --seed 9 --tonic A --mode minor -o bass.mid

# perform that bassline as a live message stream…
msuite accompany --progression "Dm7 | G7 | Cmaj7 | A7" --play | msuite recv

# …or straight into the browser, looping as a continuous groove
msuite accompany --progression "Dm7 | G7 | Cmaj7 | A7" --play --loop | msuite bridge

# full duplex: the SAME command also lets the browser talk back — a knob
# turned in the Workspace tab lands on this shell's stdout
msuite accompany --play --loop | msuite bridge | msuite recv

# drive Vane's sound from a control message (see §5)
msuite bind stage.json --cc 74=40 | msuite render 69 -o knob.wav --stream
```

The middle lines are new: one tool *composes* the harmony, another *plays*
through it — and `--play` streams the result as real-time messages any suite
tool can listen to. The last line is the whole idea in miniature: a message
goes in one end and sound comes out the other, with no app open.

---

## 3. Sending messages between tools

The tools share a small common "note" they can pass around — a **scale**, a
**chord**, a **progression**, a **rhythm pattern**, a **parameter** change, a
**command**, or a **note to play**. Each message is addressed *from* one tool
*to* another (or broadcast to all).

- `msuite send --to serpe --param density=0.7` — set a parameter on a tool.
- `msuite send --to serpe --command mutate --arg amount=0.3` — tell a tool to
  do something.
- `msuite send --to vane --note 60,64,67 --duration 500` — play a chord on a
  voice: this is what lets ProgGenie, DrawnQurve, or MIDIcurator actually
  *sound* through Vane.
- `msuite recv` — read messages coming in and print them in plain language.

Put together, `msuite send … | msuite recv` shows a message making the trip.
Inside an app or plugin the same messages ride ordinary MIDI, so a web tool and
a plugin can talk the same way.

---

## 4. Seeing what a tool can be told — `describe`

Before you automate a tool, you can ask what it exposes:

```
msuite describe vane      # Vane's 36 sound parameters, with ranges and units
msuite describe serpe     # Serpe's steps/tempo/swing + its commands
```

Each **parameter** has a name, a range, and a unit (Hz, ms, cents, a 0–1 ratio…);
each **command** is a named action. This list is what shortcuts and the
workspace read, so anything `describe` shows, you can drive.

---

## 5. Keyboard & MIDI shortcuts — control-maps

A **control-map** connects an input — a keystroke, a MIDI knob (CC), or a pad
(note) — to a parameter or command on a tool. It's a small text file:

```json
{ "id": "cm-stage-01", "kind": "control-map", "label": "Stage layout",
  "bindings": [
    { "trigger": { "kind": "midi-cc", "cc": 74 }, "action": { "app": "vane", "param": "filter-cutoff" } },
    { "trigger": { "kind": "key", "combo": "mod+shift+m" }, "action": { "app": "serpe", "command": "mutate", "args": { "amount": 0.3 } } },
    { "trigger": { "kind": "midi-note", "note": 36 }, "action": { "app": "serpe", "command": "next-pattern" } }
  ] }
```

- **Check it** against the tools' parameters: `msuite bind stage.json --validate`.
  It tells you if a binding points at something that doesn't exist.
- **Try one**: `msuite bind stage.json --cc 74=127` turns knob 74 to full and
  prints the resulting message; pipe it onward to hear or log it.

A knob's position is mapped into the parameter's own range for you, following
how that parameter naturally moves — so a knob on Vane's filter, which sweeps
by ear rather than evenly, feels right end to end without any extra setup. A
saved control-map is yours to keep, recall, and share — a performer's layout,
including a keyboard- or switch-only layout, is a first-class thing you save,
not settings buried in one app.

---

## 6. The Workspace — several tools on one page

The **Suite Workspace** puts tools side by side as **modules in a bento
grid** — aligned tiles, no overlap: **◀ ▶** reorder a module, **⤢** cycles
its size (1×1, wide, tall, large), and the grid packs itself. All modules
share one message bus:

- a **Control Surface** — sliders and buttons built automatically from a tool's
  parameter list (Vane or Serpe), sending changes onto the bus;
- a **Pattern** module — type Serpe notation (`E(3,8)`) to draw a rhythm and put
  it on the bus; it also shows any pattern another module sends;
- a **Pattern Player** — makes whatever pattern is on the bus *audible*: a
  looping voice at your bpm and MIDI note. Send `E(3,8)` from the Pattern
  module, press play, and the tresillo ticks through the Vane tab;
- **Rhythm Analysis** — the same pattern, read instead of played: onsets,
  evenness, balance, syncopation, and every notation, updated live as
  patterns cross the bus;
- a **Progression** module — type changes in bar notation or generate them
  from the corpus statistics (same seed, same changes), then put them on
  the bus — where GloriArp picks them up. The compose-then-accompany loop,
  closed inside one page;
- a **GloriArp** module — the accompaniment engine itself, in the page: pick
  a style and a progression, shape the feel (rhythm, gate, dynamics, rests,
  push, variety, pocket, morph), press play — the bassline sounds through
  the Vane tab, and **⬇ .mid** downloads the identical take. One engine,
  everywhere;
- a **Keys** module — a tappable octave (with velocity, length, and octave
  controls) that plays notes onto the bus: audition Vane, feed the Chord
  Namer, or just noodle;
- a **Chord Namer** — names whatever chord flows by, using the suite's
  167-quality dictionary. Tap C-E-G-B on the Keys module and it says `C∆`;
- a **Recorder** — a message looper: record everything that crosses the bus
  (notes, knob rides, whole scenes) with its timing, then replay or loop it;
- a **Bindings** module — the control-map editor: a key (or, in the plugin,
  a hardware MIDI knob or pad) drives any module's parameters and commands;
- a **Bus Monitor** — the live stream of messages, so you can watch the tools
  talk;
- a **Bridge (CLI)** module — connects the page to a local `msuite bridge`, so
  a terminal pipeline (say, a GloriArp bassline played with `--play`) streams
  straight onto the page's bus — and out loud through the Vane tab. It's a
  two-way door: this tab's own knob turns and clicks travel back through the
  same bridge, so a terminal on the other end of the pipe can see them too.

Add or remove modules from the top bar; your arrangement is remembered. Open the
workspace in two browser windows and they share the same bus, so one window can
drive another.

---

## 7. Going deeper

This guide is the friendly tour. The technical reference — every command, the
message format, and the design behind it — lives in the project's
`docs/HEADLESS.md` (what runs without a GUI) and `docs/CONTROL_PLANE.md` (the
messaging and shortcut system). Those are written for people working on the
code; you don't need them to use anything above.

<!-- page architecture -->

# Progression Studio — Architecture

How the code is organized and why. ProgGenie is one React app
(`apps/progression-studio`) that leans on shared, framework-agnostic suite
packages (`@enkerli/theory`, `@enkerli/ui`, `@enkerli/midi`) and runs unchanged
in three environments (web, JUCE standalone, AUv3 plugin).

```
mtilt-suite/                      (monorepo; npm workspaces)
├── apps/progression-studio/      ← this app (React + Vite)
│   └── src/
│       ├── App.jsx               the whole UI + the generation/analysis pipeline
│       ├── generate.js           Markov walk, voicing, rhythm, variable-order blend
│       ├── curation.js           the taste layer (transition multipliers, profiles)
│       ├── exportMidi.js         SMF export (embeds the canonical Progression)
│       ├── chordInput.js         held-note tracker → detected chord (MIDI in)
│       ├── library.js            localStorage progression library
│       ├── juceBridge.js         browser ⇄ JUCE bridge shim (copied from foundation)
│       └── data/
│           ├── transitions.json  first-order corpus table (derived stats)
│           └── trigrams.json     second-order corpus table (derived stats)
├── packages/theory/              ← @enkerli/theory (pure, TypeScript, vectored)
├── packages/ui/                  ← @enkerli/ui (framework-agnostic create*(el,opts))
└── packages/midi/                ← @enkerli/midi (SMF core + leadsheet round-trip)
```

The JUCE plugin is a **separate repo** (`progression-studio-plugin`) that
embeds this app's built bundle in a WebView — see [The three runtimes](#the-three-runtimes).

---

## The data contract: `Leadsheet` / `Progression`

The keystone type lives in `@enkerli/theory` (`leadsheet.ts`). Everything — the
generator, the editor, MIDI import/export — is an instance of it.

```ts
interface Progression { key: KeyContext; meta?: {…}; sections: Section[]; }
interface Section     { label?: string; key?: KeyContext; bars: Bar[]; }   // key → modulation
interface Bar         { chords: ProgChord[]; repeat?: boolean; }           // repeat = "%" held bar
interface ProgChord   { source: "degree"|"absolute"; degree?: RomanDegree;
                        symbol?: {root,suffix,bass}; voicing?: number[]; inputText?: string; }
```

Key points:

- A chord holds a **degree** (key-relative Roman) and/or an **absolute** symbol;
  `realizeChord(chord, key)` fills the other from the key. Degree chords
  re-realize per key; absolute chords are key-invariant.
- A **Section** carries an optional `key` — that's how **modulation** works:
  `realizeLeadsheet` realizes each section against `section.key ?? prog.key`.
- **Durations aren't stored.** A bar's chords divide its beats by the leadsheet
  convention (`divideBar`: 3 → ½+¼+¼); a chord held past a bar becomes a
  whole-bar chord + `%` repeat bars. Inserting/removing re-divides — no
  overflow.

`parseLeadsheet(text, key)` and `formatLeadsheet(prog)` round-trip bar notation.

---

## The corpus and its statistics

The source is Carey Bunks's Jazz-Chord-Progressions corpus, derived from
Impro-Visor's imaginary-book lead sheets (GPL). **The lead sheets are never
published** — only **derived statistics** ship:

- `packages/proggen/src/data/transitions.json` — first-order **pair** counts per degree transition
  (`"IIm7": {"V7": …}`), per mode.
- `packages/proggen/src/data/trigrams.json` — second-order **context** counts (`"prev2 → prev1":
  {next: …}`), pruned to count ≥ 3 and ≥2-option contexts.

Both are regenerated by `@enkerli/corpus-tools` (`regenerate-transitions
<corpusDir> <outPrefix> --respell`) over the local corpus; the CLI never copies
the corpus, only the counts. `--respell` matches the canonical published table.

---

## The generation → display pipeline (App.jsx)

A single `useMemo` chain turns settings into the displayed progression. Each
stage is pure and seeded:

```
rhythm   = rhythmPlan(bars, harmonicRhythm, seed)           // a per-bar plan
labels   = generateSections(table[mode], mode, { …, trigrams, smart })
           → a seeded Markov walk of degree labels (IIm7 V7 Imaj7 …)
           · variable-order: blendTrigram folds the second-order distribution in
           · curation multipliers + gesture triples + variety re-weight the walk
reharmed = applySubstitutions(labels, { tritone, backdoor })   // count-preserving
baseProg = modulate==="off" ? buildProgression(reharmed, rhythm, key)
                            : buildProgressionSectioned(…, keyForBar)  // mechanical
effectiveProg = (edited && edited.genId === genId) ? edited.prog : baseProg
chords   = chordsFromProgression(effectiveProg, key)   // realized per section key
voicings = voiceProgression(chords, { voiceLeadMode, voicingShape })
```

### `genId` — generated vs edited

`genId` is a string of every **generation** parameter (key, seed, bars, rhythm,
surprise, freshness, engine, start, reharm, modulate, context, opCount). An
**edit** is stamped with the `genId` it was made under; while that matches,
`effectiveProg` is the edit, otherwise it falls back to the fresh generation.
This makes "generate vs hand-edit" a synchronous, single-source decision — no
post-render reconciliation. The React editor is **remounted** (via `key={genId}`)
on a generation op so internal edits aren't clobbered.

### Display analyses (don't touch the chords)

- **Implied modulation** (`showImplied`) — `analyzeKeyAreas` over the displayed
  chords' home-key functional degrees → flat-index `keyAreas` spans, passed to
  the editor, which **re-spells per chord** (via the real root, so a degree
  chord re-spells without transposing) and shows a quiet tag. Curation reads the
  area key too (functional ledger stays correct).
- **Motion overlay** (`showMotion`) — `transitionMotion(fromPc, toPc, key)` →
  `motionOf(i)` → the editor draws ↝ / underline in the gap before each chord.
- **Chord-scale grid** — `scaleGridOf(i)` builds a per-pc role map from
  `chordScaleFor`; the editor (inspector) and the now-playing card render it via
  the shared `pitch-grid`.

---

## `@enkerli/theory` modules (pure, vectored)

| Module | Responsibility |
| --- | --- |
| `leadsheet.ts` | The `Progression` type, `parseLeadsheet`/`formatLeadsheet`, `realizeChord`/`realizeLeadsheet`. |
| `analysis.ts` | `assertDegree` (note → Roman degree in a key), `resolveDegree` (Roman → spelled note), degree frames. |
| `chords.ts` · `chordSymbol.ts` · `chordDetect.ts` | Chord quality dictionary, symbol parsing, pcs-based detection. |
| `spelling.ts` · `pitch.ts` · `pcs.ts` | Structural note spelling, pitch helpers, PCS codecs (LSB-first). |
| `voiceLeading.ts` | Taxicab (L1) voice leading — the suite's reference implementation. |
| `chordScale.ts` | Chord → scale (structural classifier) + tensions + **avoid notes**, **preferring the avoid-note-free scale**; returns alternates with their own avoid notes. |
| `substitutions.ts` | Reharmonization over a label stream: tritone / backdoor / passing-dim, mode-aware, seeded. |
| `modulation.ts` | Corpus-common related keys + `planModulation` (mechanical, every-N-bars). |
| `keyAreas.ts` | **Implied modulation** detection — ii–V–I / secondary-dominant tonicizations → local key areas. |
| `motion.ts` | **Transition character** — root-interval classification (fifth / step / …) + `notable`. |
| `rhythm.ts` | Bar-plan / harmonic-rhythm primitives. |

All ship with pinned **vectors** (`*.test.ts`); the Lua/C++ ports of the codecs
must match the same vectors.

---

## The shared editor (`@enkerli/ui/leadsheet-editor.js`)

`createLeadsheetEditor(el, opts) → handle`. Framework-agnostic (plain DOM),
driven by the `Progression` type. The same editor serves ProgGenie
(degree-authored) and MIDIcurator (absolute).

It owns its `Progression` after mount and emits `onChange(prog)`; the React
wrapper (`LeadsheetEdit` in App.jsx) reads callbacks through refs so the picker,
ratings, and analyses always see current app state. Key opts/callbacks:

- structure: `suggest(ctx)`, `onChange`, `tool` (edit / rate-up / rate-down).
- analyses: `ratingOf` / `onRate`, `rationaleOf` (why), `scaleOf` (text),
  `scaleGridOf` (the pad-grid roles), `motionOf` (motion overlay), `keyAreas`
  (implied modulation spans, flat-indexed).
- input: `ghost` (the held live-MIDI chord → an inline cell at the **cursor**;
  the editor does the insertion via `writeAtCursor`).
- display: `display` (functional/absolute), `gridLayout` (square/hex, shared).

Addressing is `(si, bi, ci)` — section, bar, chord — with a flat chord index for
chord-follow and ratings. Structural editing is **direct manipulation** (carets,
press-and-hold move, the inspector) — no modes except the two rating tools.

Other `@enkerli/ui` pieces used here: `pitch-grid` (isomorphic pad grid with the
chord-scale role overlay + `now` playback pulse), `piano-roll` (the Progression
shape), the design tokens (`tokens.css` / `components.css`, "paper & ink").

---

## The three runtimes

`juceBridge.js` exposes `bridge.kind` (`"juce"` in plugin/standalone, else
browser) → `IN_PLUGIN`. The same bundle adapts:

| | Web | JUCE standalone | AUv3 plugin (in a DAW) |
| --- | --- | --- | --- |
| Playback | WebAudio **Play** button | WebAudio **Play** button | **host transport** drives it |
| Detection | `!IN_PLUGIN` | `IN_PLUGIN` + `runtime.wrapper ~ "Standalone"` | `IN_PLUGIN`, host-driven |
| MIDI in | — | bridge `midiNotes` | bridge `midiNotes` |
| File I/O | `<input>`/anchor | native picker via bridge | native picker via bridge |
| Chord-follow | local playhead | local playhead | host beat → chord |

WebView constraints shape the I/O: **no** `window.confirm/prompt/alert`, **no**
blob/data downloads (they kill the page), files go through
`bridge.saveFile(name, bytes)` / `bridge.openFile(patterns)` → `fileOpened`.

The plugin embeds the app as a **single-file bundle** (`WebUI/index.html`,
regenerated by `node WebUI/build.mjs` after app changes).

---

## Building, testing, and the validation ladder

Web: `vite build`. Tests: `vitest` (838 specs across the suite — theory vectors,
generation, curation, the editor, the components).

The plugin runs a **validation ladder** on every change (from the plugin repo):

1. `node WebUI/build.mjs` — rebuild + embed the bundle; WKWebView smoke.
2. `cmake --build build` — macOS AU/VST3/Standalone.
3. `auval -v aumi Prst Enke` — expect "AU VALIDATION SUCCEEDED".
4. `pluginval --strictness-level 8 --validate "…/Progression Studio.component"`.
5. signed iOS (`xcodebuild … -allowProvisioningUpdates`).

> The iOS rung periodically fails at **provisioning** ("No Accounts…") when the
> Xcode signing account lapses — not a code regression. Fix it by re-adding the
> Apple developer account in Xcode → Accounts.

<!-- page big-bets src=BIG_BETS.md -->
(This page's body is docs/BIG_BETS.md, read by build-site: edit that file, not this block.)

<!-- page arranging-examples src=ARRANGING_EXAMPLES.md -->
(This page's body is docs/ARRANGING_EXAMPLES.md, read by build-site: edit that file, not this block.)

<!-- page harmonize src=HARMONIZE.md -->
(This page's body is docs/HARMONIZE.md, read by build-site: edit that file, not this block.)

<!-- page small-local-model src=SMALL_LOCAL_MODEL.md -->
(This page's body is docs/SMALL_LOCAL_MODEL.md, read by build-site: edit that file, not this block.)

<!-- page history -->

# Progression Studio — History & Roadmap

The story of how ProgGenie became what it is, and where it's headed. The
suite-wide plan of record is `SUITE_AUDIT_AND_PLAN.md` (a local-only repo); this
is the narrative.

---

## 1. A generator looking for a home

ProgGenie began as a **seeded Markov generator**: walk the transition statistics
of 2,611 imaginary-book jazz lead sheets, realize the resulting degree labels in
any of 17 keys with proper structural spelling, voice them with taxicab voice
leading, and play them back. Early additions made it musical rather than
mechanical — a **temperature** knob (how far down each transition's probability
list to reach), **channel-split** voices, **chord-follow** highlighting, and
**SMF export**. The hard rule from day one: the corpus lead sheets are never
published — only the derived statistics.

Then came **ear-driven curation**: per-transition weight multipliers over the
immutable corpus counts. You could say "this change sounds good" or "this whole
progression's a bit meh," and the generator would lean accordingly —
deterministic per (seed, profile), exportable as a JSON profile. Curation
quickly became the strongest, and messiest, use case.

## 2. Joining the suite

ProgGenie stopped being a standalone toy and became one app in a **monorepo**
("music-suite", renamed mtilt-suite in December 2026) with a shared **"paper & ink"** design system and shared,
framework-agnostic packages. The keystone was a single **`Leadsheet` /
`Progression` type** in `@enkerli/theory` — suddenly the generator's output,
MIDIcurator's clips, and MIDI files were all the same object. A **shared
leadsheet editor** followed, plus a **ChordID** MIDI-input path (play a chord,
it's identified and added) and **voice-led voicing suggestions**. The app also
became a real **AUv3 MIDI processor** and **standalone**, the same web bundle in
a JUCE WebView, validated through auval / pluginval / signed iOS.

## 3. The leadsheet-first redesign (UX critique, steps 01–06)

A Claude Design critique reframed everything around one diagnosis: ProgGenie
flattened **three different objects** — the progression (the artifact), the
generator (a patch), and the profile (curated taste) — into one toolbar, so the
most important thing had no home. The fix, built as a six-step sequence:

1. **Editing coherence** — between-chord insertion carets, a chord inspector,
   direct-manipulation move/delete; tool-modes survive only for rating.
2. **Generator grouped** — the flat row became labelled groups; "Generate" →
   *New take*; **Patches** save/recall a settings set.
3. **Library & import** — the progression became a **document** with four front
   doors (New · Generate · Open · Import), backed by a localStorage library.
4. **MIDI input unified** — live MIDI writes into the document; the two-place
   flow collapsed to one.
5. **Curation summarized** — the profile shown as a *shape*, not a ledger, tied
   into the inspector's "why this chord."
6. **Send to MIDIcurator** — name the destination, not the file format.

## 4. Track C — generation depth

In parallel, the generator grew **theory-led depth**, each piece a pure,
vectored module:

- **Chord-scale relationships & avoid notes** — a structural classifier mapping
  each chord to its scale (maj7→Lydian, 7→Mixolydian, m7♭5→Locrian, …), with
  **avoid notes** computed structurally, **preferring the avoid-note-free
  scale**.
- **Substitution engine** — probabilistic tritone, backdoor, and passing-dim
  reharmonization over the label stream.
- **Key changes** — modulate to corpus-common related keys.
- **"Smart" generation** — a real **second-order (variable-order) Markov** model
  built from corpus **trigrams**, with back-off to the first-order table.

## 5. The design decisions (Q1–Q6) and beyond

A second design pass answered six open questions, and the build that followed
went well past them through tight iteration:

- **Q2 — multi-section keys.** Modulation became *real sections*, each
  re-anchoring `resolveDegree` to its own key, with a quiet seam divider.
- **Q3 — generator taxonomy.** Five groups by intent; "Sound" → **Voice**;
  depth knobs behind *advanced*.
- **Q5 — chord-scale pad grid.** The inspector's hero: an isomorphic pad grid
  (square = fourths, hex = Exquis) with roles by **shape + glyph, not colour**.
- **Q6 — filter-by-degree curation**, surfacing one functional ledger.
- **Q4 — transition-character overlay** (↝ fifths / underline steps, *notable*).
- **Q1 — the write cursor + inline MIDI ghost + press-and-hold move gesture.**

Then the most interesting thread: **implied modulation**. Rather than chopping
mechanically every N bars, *read the harmony* — detect ii–V–I / secondary-
dominant tonicizations and **re-spell** those spans in their own key, quietly,
inline, **mid-bar capable**, on generated **and pasted/imported** tunes alike.
Finally, **live playback**: a **now-playing card** follows the playhead, the
current chord's scale grid lighting in real time, with a "next up" preview — and
the standalone got its **Play button** back (it has no host transport).

The through-line never changed: **one document, everything else assists it.**

---

## Roadmap

Near-term, mostly captured in `SUITE_AUDIT_AND_PLAN.md` and
`DESIGN_QUESTIONS.md`:

- **MIDIcurator App Group inbox** — the *live* ProgGenie → MIDIcurator handoff
  (today it's a leadsheet-bearing `.mid` you open there). Needs a shared App
  Group container, entitlement wiring, an inbox dir, and a MIDIcurator ingest
  path. Gated on the Apple developer account; also fixes the standalone↔AUv3
  library split.
- **Implied modulation on imported tunes, surfaced.** Detection now runs on any
  displayed progression; the natural next step is a clearer entry point ("find
  the keys in this tune") and tuning the density on busy charts.
- **Passing-dim substitution in ProgGenie.** The engine supports it; inserting a
  chord changes the slot count, so the rhythm plan must re-derive.
- **Design round-2 UX bits** (`DESIGN_QUESTIONS.md`): first-class text entry,
  the functional/absolute toggle's placement/default, the now-playing card's
  always-on vs playback-gated behaviour and its position.

Longer-term, the suite's signature workflow — Progression Studio (harmony) →
MIDIcurator (curation) → Serpe (rhythm) → DrawnQurve (expression) → Vane (sound),
connected by MIDI in a host — plus the chord-scale grid paying forward into
PitchFold and exquisite-fingerings, and variable-order generation maturing off
the accumulating gesture-curation data.

<!-- page twirl-guide -->

# Twirl — Guide

*[Lire ce guide en français](doc.html?p=twirl-guide-fr) (ébauche).*

Twirl is a toy for drawing music. Draw a stroke and you hear it as you draw
it. Let go and it keeps going round, as a **loop**. Draw another and the two
play together. Loops can be moved, turned, stretched and muted; they drift
and spin, touch each other, and can change over time.

**Play it:** <https://enkerli.github.io/mtilt-suite/apps/twirl/>, with a
finger, a pencil or a mouse, in any current browser, iPad Safari included.
Nothing to install, no account; your work stays in your browser.

## The first minute

Tap anywhere to start the sound (browsers wait for a touch). Three loops
are already there: wind chimes, a dropped line and a shaker, in a key and a
tempo of their own. Draw something. Then drag a loop somewhere else and
listen to what changes.

That is all Twirl asks. Everything below is there when you want it: the
controls (☰) open at **Simple** (Play, volume, sounds, sheets and toys);
**Everything** adds labelled sections below (Drawing, Time, Pitch, Loops
together, Harmony, Sound and room, Ground, View), each one folding, and nothing from
Simple moves. **Start over**, in the controls,
brings back this first visit (two taps; for ten seconds the same button
brings back what you had).

## How a drawing becomes music

- **Higher is higher in pitch.** The horizontal lines are the notes of the
  scale (pentatonic, to begin with); the labelled ones are octaves. Low down
  the notes are further apart (the lowest octave plays the home chord), as
  close notes sound muddy in the bass; up high every note of the scale has a
  row. **Spacing: even** (Everything) gives every note its own row.
- **Distance along the path is time.** The sheet's width is one bar of four
  beats. **Beats** (Everything → View) shows where they fall: ticks across each loop,
  and lines down the sheet (those are always there with **Lock**, where
  they're what plays).
- **Direction picks the sound.** Right plucks, up rings a bell, left blips,
  down drums; a quick scribble is a shaker. Each sound has its own colour
  *and* shape (● ○ ▲ ■ ◆), and the line takes the colour of its notes, so a
  loop that changes sound changes colour along the way.
- **Lines settle when you lift.** A new stroke smooths into a curve (a
  scribble stays a scribble); **Smooth** (Everything → Drawing) turns that off.
- **Size is speed.** Bigger plays slower, smaller faster, snapping to
  musical ratios (½ … 2), so loops of different sizes still line up.
- **Faster (or firmer, with a pencil) is louder.** Bigger dots are louder.
- **Where the notes land:** each time the line has gone a set distance, and
  wherever it turns sharply. **Notes: few / some / many** sets the distance
  (few to begin with); each loop can change its own later.

A blue dot, the **playhead**, travels each loop; a note sounds when it gets
there.

## Handling loops

| Gesture | What it does |
|---|---|
| Drag | Move it (its pitches and timing change with where it is) |
| Flick off the edge | Throw it away |
| Two fingers | Turn it and resize it (resize = speed) |
| Tap · double-tap | Mute · change how it moves (still, drift, spin, jitter) |
| Hold | Its settings |

Every gesture has a button or a key too. Each loop has a numbered **chip**
along the bottom: tap it for that loop's settings, the easy way to reach a
small or busy loop.

## A loop's settings

Hold a loop, tap its chip, or press its number then Enter. At Simple: how it
**moves** on its own, where it **lives** (high, middle, low), **Place**
(move, turn), **volume**, **Mute** and **Erase**. At **Everything**:

- **Notes** (few, some, many, ↻ again) · **Voice** and **Sounds** (by
  direction or one voice; the sheet's sound pack or another one) · **Speed**
  · **Rhythm** (as drawn, even, Euclidean) · **Direction** (forward,
  reverse, ping-pong) · **Plays**, **Waits**, **Starts** · **Chord** (fifths,
  triads, sevenths, sus, in the scale) · **Timing** (follow Lock, as drawn,
  on the grid);
- **Meets**, **Life** and **Influence**, below;
- **Copy**: give this loop's life, influence, way of meeting, sound, part in
  Walk or timing to its **family**, **all loops**, or **loops you choose**
  (tap *to loops I choose…*, tap their chips, then **Apply**);
- **Edit notes**: tap a path to add a note, tap a note to remove it,
  double-tap a note to change its sound, drag a square to bend the path,
  hold to smooth it;
- **Mutate**: a child, a close variation that starts half a cycle behind and
  answers its parent. Children can have children (`g1`, `g2` on the chips).

At **Everything**: its part in **Walk**, and its **Snap**, **Feel** and
**Clock** (all below). **◀ ▶** at the top go to the previous or next loop.

## When loops touch

Loops touch in three ways, and a small ring flashes where they do: a
**playhead crosses another loop's line** (all the time), two **lines come
into contact** as loops move (the moment they touch), and two **playheads
meet** (rarer: aim for it by moving loops). Each loop answers in its own way
(**Meets**):

- **sound** (most loops): a note where it touches, so a meeting is an
  interval;
- **bump**: and it pushes the other loop out of its way;
- **trade**: and, on contact or a meeting, it borrows one thing from the
  other loop (its voice, chords, rhythm or direction, in turn);
- **breed**: and, when playheads meet, it has a child with the other loop;
  **infect** has one at any contact. Breeding is your choice: Surprise never
  gives it, it waits sixteen bars between children, and a child inherits it
  only from a parent that fades or comes and goes (so a population of them
  keeps itself in check, as the Tadpoles do). On a full sheet (14 loops) a
  child takes the oldest loop's place (⌘Z brings it back);
- **merge**: when its line touches another, or playheads meet, the two become
  one loop, its path and then the other's, notes and all (up to 16 beats);
  the other goes where undo keeps loops. Breeding adds loops, merging takes
  them away;
- **no**: it stays out of it.

**Meet** (Everything → Loops together) turns all contact off.

## Loops that change over time

Twirl's loops don't have to repeat the same way for good.

**Life** (a loop's settings): **steady** (as drawn); **bloom** (more notes
come in beyond yours, then leave, again and again); **swell** (louder, then
softer); **fade** (a little quieter each pass, then gone); **brief** (fills
in, fades, gone). Its length: 8 to 64 **passes** of the loop, or 1 to 32
**bars** (so loops of different sizes can fade over the same time). A loop
only ages while it plays; one whose life ends goes where undo puts loops
(⌘Z brings it back, steady). Its own notes never change: **steady** gives it
back exactly.

**Influence**: a loop can **feed** the loops it touches (louder, denser; a
fading one is kept young) or **drain** them (quieter, sparser; a fading one
runs out sooner). Strength settles back each pass, so it lasts as long as
the touching does: put a fading loop where a feeder keeps crossing it and it
stays.

You can see it all: a filling or fed line is thicker, a fading or drained
one paler, resting notes are faint, and the settings say where a loop is
("fading · pass 5 of 16"). **Evolve** (Everything → Loops together) holds every life where it is.
To fade several loops together, give one a fade, **Copy** its life to the
others (they all start together), then change each one's length.

**Surprise** (Everything → Drawing, on at first) gives new loops a little variety: a
different direction, rhythm or way of meeting now and then; and, once the
sheet is busy (four loops or more), sometimes a life (brief, or a fade of
16 or 32 passes) or an influence. The usual stays the most likely, a
message says what a loop got, and a first stroke on a quiet sheet is always
plain.

## Harmony and time

- **Lock** reads every loop on the beat grid instead of as drawn: a steady
  pulse, pitches snapped to the lines.
- **Morph** lets loops move on their own (off if your device asks for
  reduced motion).
- **Air** gives a busy sheet room: the notes that matter least to the bar
  rest. **Arc** shapes 4 or 8 bars as home, away, pull and home again.
- **Accents** (Everything → Time) let a note's place in its loop shape it:
  the strong places a little louder, brighter and longer, the weak ones
  softer. Gentle on a new sheet; 0 plays every note as drawn. Each loop
  chooses where its accents fall, in its settings: on **its cycle**
  (Barlow's weights over its own length, the default, so a 3-beat loop
  leans on its own downbeat against the bar), on **the bar**, as **a
  pattern** over its notes (*every other note*, *3 in 8*…, or any UPI, as in
  Serpe: `{10010}`, `E(5,16)`), or **none**. A pattern that doesn't fit the
  loop's notes moves along a note each pass.
- **Walk** (Everything) moves the harmony every few bars: *a progression*,
  *sway*, *by fifths*, *climb* or *wander*, every 1, 2, 4 or 8 bars (**W**
  cycles through them), and shows the chord it's on at the top of the sheet
  ("chord: Am/C", or the scale step on a microtonal grid). The **Drone**
  follows it; it starts soft (a little under one loop) and its Level goes up from there. Each loop has a part:
  **fits** (new loops: it stays where it is and lands each note on the
  nearest tone of the new chord, so lines move by small steps, voice
  leading), **moves** (every note shifts by the same number of scale steps:
  parallel motion, a melody keeping its shape, chords following the scale),
  or **stays** (ignores Walk: a pedal, a riff).
- **Scales and tunings** (Everything → Pitch): the grid and its root; at Everything,
  tunings for 12-note scales (just, Pythagorean, meantone, Werckmeister III)
  and microtonal scales (5-, 7-, 19-, 24-EDO, slendro, pelog, maqam Rast,
  harmonics, Bohlen–Pierce).
- **Timing, more freely** (a loop's settings, Everything): **Snap** to the
  division, to 1/64, or not at all; **Feel**, up to 40 ms ahead of the beat
  or behind it; **Clock** in step, or drifting 1 % ahead or behind so it
  phases against the others. The sheet's division goes from 1/4 to 1/64, or
  **Free**. A new loop is always in step, snapped and on the beat.

## Sounds

Nine **packs** (paper, mallets, felt, steel, kalimba, chip, chimes, music
box, Foley) give the five voices different instruments; a loop can bring its
own pack, whatever the sheet's. **Music box** is a comb's steel tines.
**Foley** is the kitchen as a kit: drums by height (a pot lid up top, a
wooden spoon on a board, a rubber mallet low down), and, pitched, a struck
tube, a glass tapped with a spoon and a rubber duck. A loop's **shaker**
(its settings, Everything) is an egg (to begin with), a maraca, a cabasa, a
tambourine or a rain stick. **Vary** (Everything → Sound and room, on at first) makes no two notes quite alike, a
little louder or softer, earlier or later, brighter or duller, as a sampler
plays a different take of the same note.

**Warmth** (Everything) is the room the playground is in: a breath of hiss,
the odd vinyl crackle, a hint of tape wobble, meant to be felt more than
heard (0 turns it off). The **Drone** can sit still, drift (to begin with),
go **binaural** (left and right a few hertz apart, so headphones hear a slow
beat) or **rotate** like a Leslie speaker.

A **ground** (Everything → Ground; none on a fresh sheet) lies under the
sheet, dark here and light there, and each note reads it where it sounds:
muffled, softer and shorter over dark ground (down to half as long), open
and ringing longer over light (up to twice as long), in every pack; the
MIDI it sends is softer over dark. Never another pitch or
another moment.
Choose its kind (**dunes**, broad and gentle; **patches**, islands;
**gradient**, dark to light across the sheet), **New ground** for another of
the same kind, and **Ground** for how much it's heard (0: it shows, faintly,
but does nothing). Loops that move are what make it heard: Morph, drifting
chimes, tadpoles. `?template=ground` opens a sheet made for listening to
one. The ground also takes **marks**: **Paint dark**, **Paint light** and
**Erase** (Everything → Ground) make touches on the sheet paint instead of
draw (press the same button again to draw), and **Clear marks** wipes them.
A loop's **Traces** (its settings: darken or lighten) mark the ground where
its playhead passes, fading over a minute or two: the sheet's recent
history, heard by every loop that crosses it. It's saved with the sheet, in
scenes, codes, takes and files (takes keep the paint; the traces come back
from their loops), and sounds the same in the plugin. Everything → View → **Layers** shows or hides
the **readouts** (the chord, Arc, numbers, beat ticks), the paper's **lines**
and the **ground**; hiding one never changes what you hear.

## Toys, scenes, takes, files and codes

- **Toybox**: ready-made shapes (spiral, ring, rose, Lissajous, a drum beat,
  a shaker, wind chimes, a music box, a spinner, dice). A **Shaker** brings
  a shaker of its own and a figure (sixteenths, triplets, eighths; a rain
  stick turns over every two beats). A **Music box** plays a tune on its
  tines (*Au clair de la lune*, *Frère Jacques*, *Twinkle, twinkle*, *Ode to
  joy*), every note alike: no Vary, no accents, as a mechanism plays.
  **Chimes** look like chimes (the
  longer the tube, the lower the note) and ring in gusts, off the beat, in
  their own sound. A **Spinner** is a beat-long arpeggio that folds, opens
  and flips as it spins. **Tadpoles** are three small figures, close together, with one note
  each and a long rest: they drift, have a child or two when they touch, and
  fade away. For a sea that lasts, open Twirl with `?template=tadpoles`:
  two schools and a long steady current across them to run into (your own
  sheet is kept aside, under Scenes).
- **My toys**: keep any loop as a toy, to drop again anywhere.
- **Groups** (Everything): hold a loop → **Group** puts it in A, B, C or D;
  Loops together has each group's level and mute (pressed is muted), to
  bring some loops forward and others back. Breed's children and Merge keep
  their parent's group. In the plugin, a host knob can move them.
- **Scenes**: six slots for whole sheets; your last sheet comes back by
  itself. In the plugin, they're files every Twirl plugin shares
  (`~/.local/share/twirl/scenes`); a scene file's text pastes into Scenes →
  Paste a code, in the plugin or a browser.
- **Named scenes** (under the slots): as many as you like. Name the sheet
  and Save; tap one to recall it; Rename, Replace (with this sheet) or
  Delete (two taps). Saving under a name that's taken replaces that scene.
  A Find field appears past eight. In the plugin (and a folder), each is a
  file in `presets/`.
- **Takes**: **● Rec**, play, **● Rec** again. A take keeps what you did and
  replays it on the sheet, each loop appearing as it was drawn (the timer
  shrinks to a dot, out of the picture for a screen recording). **Save
  sound** gives a WAV file.
- **Download everything** (Scenes): a readable JSON file of your sheet,
  scenes, toys and takes; **Open a file** brings it back.
- **Codes**: a sheet, a toy, a take or everything, as a line of text
  (`twirl:s1.…`) to send any way you like and paste into Scenes → Paste a
  code. Nothing is uploaded: the music is inside the code.

## Messages

Twirl keeps quiet about what it does: when something happens, a dot in the
footer lights up; tap it for **What just happened**. **Show messages** (in
the controls, or **I**) shows every message on the sheet as it happens.
Quiet makes a clean screen recording, shown explains one. A problem that
needs you always shows; screen readers hear every message either way.
Whatever the sheet did on its own (a child born, a loop swallowed, a trade, a
life ending, a loop thrown away) has an **Undo** beside it in the log, for as
long as it's listed, not only the latest.

## Keyboard

The sheet answers every touch by drawing, so the keyboard steers without
leaving marks. **H** lists every key in Twirl.

| Keys | What they do |
|---|---|
| Space · ⇧ Space | Play / pause, wherever the focus is · record. Inside an open panel, Space presses the focused button instead |
| 1–9 · 1 then 0–4 · Tab | Pick a loop (two digits quickly for 10–14; Tab steps through them) |
| Enter | Its settings; there, PageDown / PageUp (fn ↓ / fn ↑) or Tab past the end go to the next loop |
| Arrows · `,` `.` · `<` `>` | Move · turn · slower / faster |
| X · D · ⌘Z · ⇧⌘Z | Mute · duplicate · remove the newest loop · bring it back |
| ⇧1 … ⇧6 | Pen: by direction, drums, pluck, bell, blip, shaker |
| T · Y · S · C | Toybox · My toys · Scenes · controls |
| L · M · E · W | Lock · Morph · Edit notes · Walk (⇧W back) |
| F · I · Q | Full screen · messages · diagnostics (⇧Q copies a report) |
| Esc, `` ` ``, ⌘ . | Close whatever is open |

In any open panel, Tab moves through its controls and wraps around, never
out to the address bar. **On an iPad with a keyboard**, tap the page once
after it loads so it hears the keys; the Magic Keyboard has no Esc, so use
`` ` `` or ⌘ . (or make Caps Lock an Escape key in Settings → General →
Keyboard → Hardware Keyboard → Modifier Keys).

## Full screen, iPad and performance

**F** (or Full screen in the controls) gives a bigger sheet and a clean
frame for recordings; if drawing downward knocks the page out of it, it
comes back when you lift your finger. If the system interrupts the sound,
Twirl says so and the next touch brings it back. On a busy sheet Twirl
schedules further ahead so notes don't drop, and may draw a little less
sharply until things calm down; **Q** shows how it's keeping up.

## MIDI out

Where the browser has Web MIDI (Chrome, Edge and other Chromium browsers,
Linux included), an **Out** picker appears at Everything: Twirl's notes to a
synth, a DAW or hardware, with or without its own sound (plucks on channel
1, bells 2, blips 3, drums and shaker 10, and the Drone on 4: its notes held
while it plays, changing as Walk moves them). Safari has no Web MIDI; a plugin
is on the [roadmap](https://github.com/Enkerli/mtilt-suite/blob/main/apps/twirl/ROADMAP.md).

## MIDI in

With MIDI inputs, an **In** picker joins Out (none to begin with, every
input, or one). Once an input is chosen, Twirl in a browser does what its
plugin does:
- **Notes** play in the sheet's sounds when Out includes sound: channel 1
  plucks, 2 bells, 3 blips, 10 drums and shaker, any other a pluck, and
  channel 4 a Drone of the notes held there. One Twirl's MIDI into another
  plays in the second's sounds.
- **Incoming MIDI only** keeps the sheet silent: Twirl as an instrument.
- **Follow MIDI clock** takes the tempo, Start, Stop and Song Position
  coming in, as the plugin follows its host.
- **MIDI learn**: touch a control, then move a knob or fader; Delete forgets
  it. The controls: the twelve a host automates in the plugin, and those its
  knobs can reach.

**In the plugin**, the host automates twelve of Twirl's controls: Volume,
Tempo, Swing, Warmth, Air, Accents, Ground, the Drone (its level; 0 is off),
Walk (off, or its way), Sounds, Scale and Root. Then come eight **knobs**:
in Everything → Sound and room, point each at any other control (Lock,
Vary, the Drone's voicing, a group's level or mute…), and the host moves
it across its range. They're saved with the project, like Follow host
transport and Incoming MIDI only (settings, not parameters).

Scenes, My toys and settings can live in a **folder** too (Scenes → Use a
folder, in Chrome and Edge): the plugin's files. Pick `~/.local/share/twirl`
and a browser and the plugin share them. **Open a file** takes any of them,
several at once.

## Behind it

Twirl is Public Domain (CC0), one HTML file you can read, copy and change:
[source](https://github.com/Enkerli/mtilt-suite/tree/main/apps/twirl), with
a [README](https://github.com/Enkerli/mtilt-suite/blob/main/apps/twirl/README.md)
on how it works inside, a
[roadmap](https://github.com/Enkerli/mtilt-suite/blob/main/apps/twirl/ROADMAP.md),
a [playtesting plan](https://github.com/Enkerli/mtilt-suite/blob/main/apps/twirl/PLAYTESTING.md)
and an [accessibility record](https://github.com/Enkerli/mtilt-suite/blob/main/apps/twirl/A11Y.md).

<!-- page twirl-guide-fr lang=fr -->
# Twirl — Guide

*[Read this guide in English](doc.html?p=twirl-guide). Cette version
française est une ébauche, en cours de révision.*

Twirl est un jouet pour dessiner de la musique. Tracez un trait et vous
l’entendez pendant que vous le dessinez. Levez le doigt et il continue de
tourner, en **boucle**. Tracez-en un autre et les deux jouent ensemble. On
peut déplacer les boucles, les faire tourner, les étirer, les mettre en
sourdine; elles dérivent et tournent, se touchent, et peuvent changer avec
le temps.

**Pour jouer :** <https://enkerli.github.io/mtilt-suite/apps/twirl/?lang=fr>,
avec un doigt, un crayon ou une souris, dans n’importe quel navigateur
récent, Safari sur iPad compris. Rien à installer, pas de compte; votre
travail reste dans votre navigateur.

## La première minute

Touchez n’importe où pour démarrer le son (les navigateurs attendent un
contact). Trois boucles sont déjà là : des carillons, une ligne lâchée et un
hochet, dans une tonalité et un tempo bien à eux. Dessinez quelque chose.
Puis glissez une boucle ailleurs et écoutez ce qui change.

C’est tout ce que Twirl demande. Tout le reste est là quand vous le voulez :
les commandes (☰) s’ouvrent à **Simple** (Lecture, volume, sons, feuilles et
jouets); **Tout** ajoute des sections nommées en dessous (Dessin, Temps,
Hauteur, Boucles ensemble, Harmonie, Son et ambiance, Sol, Affichage), chacune
repliable, et rien de Simple ne bouge. **Recommencer**, dans les commandes,
ramène cette première visite (deux touchers; pendant dix secondes, le même
bouton ramène ce que vous aviez).

La langue se choisit dans **Tout → Affichage → Langue**, ou en ouvrant Twirl
avec `?lang=fr`.

## Comment un dessin devient de la musique

- **Plus haut, c’est plus aigu.** Les lignes horizontales sont les notes de
  la gamme (pentatonique, au départ); celles qui portent un nom sont des
  octaves. Dans le grave, les notes sont plus espacées (l’octave la plus
  grave joue l’accord de départ), car des notes rapprochées sonnent brouillé
  dans le grave; dans l’aigu, chaque note de la gamme a sa rangée.
  **Espacement : régulier** (Tout) donne à chaque note sa propre rangée.
- **La distance le long du tracé, c’est le temps.** La largeur de la
  feuille est une mesure de quatre temps. **Pulsations** (Tout → Affichage)
  montre où ils tombent : des repères sur chaque boucle, et des lignes de
  haut en bas de la feuille (toujours là avec le **Verrou**, puisque c’est
  ce qui joue).
- **La direction choisit le son.** Vers la droite, un son pincé; vers le
  haut, une cloche; vers la gauche, un bip; vers le bas, une percussion; un
  gribouillis rapide, un hochet. Chaque son a sa couleur *et* sa forme (● ○
  ▲ ■ ◆), et la ligne prend la couleur de ses notes : une boucle qui change
  de son change de couleur en chemin.
- **Les lignes se posent quand vous levez le doigt.** Un nouveau trait se
  lisse en courbe (un gribouillis reste un gribouillis); **Lissage**
  (Tout → Dessin) désactive cela.
- **La taille, c’est la vitesse.** Plus grande, la boucle joue plus
  lentement; plus petite, plus vite, aimantée à des rapports musicaux (½ … 2),
  pour que des boucles de tailles différentes restent ensemble.
- **Plus vite (ou plus fort sur le crayon), c’est plus fort.** Les points
  plus gros sont plus forts.
- **Où tombent les notes :** chaque fois que la ligne a parcouru une
  certaine distance, et partout où elle tourne brusquement. **Notes : peu /
  quelques-unes / beaucoup** règle cette distance (peu, au départ); chaque
  boucle peut changer la sienne plus tard.

Un point bleu, la **tête de lecture**, parcourt chaque boucle; une note
sonne quand il y arrive.

## Manipuler les boucles

| Geste | Ce qu’il fait |
|---|---|
| Glisser | La déplacer (ses hauteurs et son minutage changent selon l’endroit) |
| Lancer hors du bord | La jeter |
| Deux doigts | La faire tourner et la redimensionner (taille = vitesse) |
| Toucher · toucher deux fois | Sourdine · changer sa façon de bouger (immobile, dérive, tourne, frémit) |
| Maintenir | Ses réglages |

Chaque geste a aussi un bouton ou une touche. Chaque boucle a une
**pastille** numérotée en bas : touchez-la pour les réglages de cette
boucle, la façon facile d’atteindre une petite boucle ou une feuille
chargée.

## Les réglages d’une boucle

Maintenez une boucle, touchez sa pastille, ou appuyez sur son numéro puis
Entrée. À Simple : comment elle **bouge** d’elle-même, où elle **vit**
(en haut, au milieu, en bas), **Position** (déplacer, tourner), le
**volume**, **Sourdine** et **Effacer**. À **Tout** :

- **Notes** (peu, quelques-unes, beaucoup, ↻ encore) · **Voix** et **Sons**
  (selon la direction ou une seule voix; le jeu de sons de la feuille ou un
  autre) · **Vitesse** · **Rythme** (comme tracé, régulier, euclidien) ·
  **Sens** (avant, arrière, aller-retour) · **Joue**, **Attend**,
  **Commence** · **Accord** (quintes, triades, septièmes, sus, dans la
  gamme) · **Minutage** (suit le Verrou, comme tracé, sur la grille);
- **Rencontres**, **Vie** et **Influence**, plus bas;
- **Copier** : donner la vie de cette boucle, son influence, sa façon de se
  rencontrer, sa sonorité, son rôle dans la Marche ou son minutage **à sa
  famille**, **à toutes les boucles**, ou **aux boucles choisies** (touchez
  *aux boucles choisies…*, touchez leurs pastilles, puis **Appliquer**);
- **Modifier les notes** : touchez un tracé pour ajouter une note, touchez
  une note pour l’enlever, touchez deux fois une note pour changer son son,
  glissez un carré pour courber le tracé, maintenez pour le lisser;
- **Muter** : un enfant, une variation proche qui commence une demi-boucle
  plus tard et répond à son parent. Les enfants peuvent avoir des enfants
  (`g1`, `g2` sur les pastilles).

À **Tout** : son rôle dans la **Marche**, et son **Aimant**, son
**Ressenti** et son **Horloge** (tous plus bas). **◀ ▶** en haut passent à
la boucle précédente ou suivante.

## Quand les boucles se touchent

Les boucles se touchent de trois façons, et un petit anneau clignote là où
ça arrive : une **tête de lecture croise la ligne d’une autre boucle** (tout
le temps), deux **lignes entrent en contact** quand les boucles bougent (au
moment où elles se touchent), et deux **têtes de lecture se rencontrent**
(plus rare : visez-le en déplaçant les boucles). Chaque boucle répond à sa
façon (**Rencontres**) :

- **son** (la plupart des boucles) : une note là où elle touche, pour
  qu’une rencontre soit un intervalle;
- **bouscule** : et elle pousse l’autre boucle hors de son chemin;
- **troc** : et, au contact ou à une rencontre, elle emprunte une chose à
  l’autre boucle (sa voix, ses accords, son rythme ou son sens, à tour de
  rôle);
- **enfant** : et, quand les têtes de lecture se rencontrent, elle a un
  enfant avec l’autre boucle; **contagion** en a un à chaque contact. Avoir
  des enfants est votre choix : la Surprise ne le donne jamais, il faut
  seize mesures entre deux enfants, et un enfant n’en hérite que d’un parent
  qui s’estompe ou qui va et vient (une population se garde ainsi en
  équilibre, comme les Têtards). Sur une feuille pleine (14 boucles), un
  enfant prend la place de la boucle la plus ancienne (⌘Z la ramène);
- **fusion** : quand sa ligne en touche une autre, ou que des têtes de
  lecture se rencontrent, les deux deviennent une seule boucle, son tracé
  puis celui de l’autre, notes comprises (jusqu’à 16 temps); l’autre va là
  où l’annulation garde les boucles. Les enfants ajoutent des boucles, la
  fusion en enlève;
- **rien** : elle reste à l’écart.

**Rencontres** (Tout → Boucles ensemble) coupe tout contact.

## Des boucles qui changent avec le temps

Les boucles de Twirl ne sont pas obligées de se répéter pareil pour
toujours.

**Vie** (les réglages d’une boucle) : **stable** (comme tracée);
**floraison** (d’autres notes arrivent au-delà des vôtres, puis repartent,
encore et encore); **houle** (plus fort, puis plus doux); **fondu** (un peu
plus doux à chaque tour, puis parti); **éphémère** (se remplit, s’estompe,
part). Sa durée : de 8 à 64 **tours** de la boucle, ou de 1 à 32
**mesures** (pour que des boucles de tailles différentes s’estompent sur la
même durée). Une boucle ne vieillit que pendant qu’elle joue; celle dont la
vie se termine va là où l’annulation garde les boucles (⌘Z la ramène,
stable). Ses propres notes ne changent jamais : **stable** la rend
exactement.

**Influence** : une boucle peut **nourrir** les boucles qu’elle touche
(plus fortes, plus denses; une boucle qui s’estompe reste jeune) ou les
**épuiser** (plus douces, plus clairsemées; une boucle qui s’estompe
s’épuise plus vite). La force revient à la normale à chaque tour : l’effet
dure aussi longtemps que le contact. Placez une boucle qui s’estompe là où
une boucle nourricière la croise sans cesse, et elle reste.

Tout se voit : une ligne qui se remplit ou qui est nourrie est plus épaisse,
une ligne qui s’estompe ou qui est épuisée est plus pâle, les notes au repos
sont pâles, et les réglages disent où en est une boucle (« s’estompe ·
tour 5 sur 16 »). **Évolution** (Tout → Boucles ensemble) garde chaque vie
où elle en est. Pour faire s’estomper plusieurs boucles ensemble, donnez un
fondu à l’une, **Copiez** sa vie vers les autres (elles commencent toutes
ensemble), puis changez la durée de chacune.

La **Surprise** (Tout → Dessin, activée au départ) donne un peu de variété
aux nouvelles boucles : un autre sens, un autre rythme ou une autre façon
de se rencontrer de temps en temps; et, une fois la feuille chargée (quatre
boucles ou plus), parfois une vie (éphémère, ou un fondu de 16 ou 32 tours)
ou une influence. L’habituel reste le plus probable, un message dit ce
qu’une boucle a reçu, et un premier trait sur une feuille tranquille est
toujours simple.

## Harmonie et temps

- Le **Verrou** lit chaque boucle sur la grille des temps plutôt que comme
  tracée : une pulsation régulière, des hauteurs aimantées aux lignes.
- La **Métamorphose** laisse les boucles bouger d’elles-mêmes (désactivée
  si votre appareil demande moins de mouvement).
- L’**Aération** donne de l’espace à une feuille chargée : les notes qui
  comptent le moins dans la mesure se taisent. L’**Arc** façonne 4 ou 8
  mesures : maison, ailleurs, attirance, et retour à la maison.
- Les **Accents** (Tout → Temps) laissent la place d’une note dans sa boucle
  la façonner : les places fortes un peu plus fortes, plus brillantes et
  plus longues, les faibles plus douces. Discrets sur une nouvelle feuille;
  à 0, chaque note joue comme tracée. Chaque boucle choisit où tombent ses
  accents, dans ses réglages : sur **son cycle** (les poids de Barlow sur
  sa propre longueur, par défaut : une boucle de 3 temps appuie sur son
  propre premier temps, contre la mesure), sur **la mesure**, selon **un
  motif** sur ses notes (*une note sur deux*, *3 sur 8*…, ou n’importe
  quelle expression UPI, comme dans Serpe : `{10010}`, `E(5,16)`), ou
  **aucun**. Un motif qui ne correspond pas aux notes de la boucle avance
  d’une note à chaque tour.
- La **Marche** (Tout) déplace l’harmonie toutes les quelques mesures :
  *une progression*, *balancement*, *par quintes*, *montée* ou *errance*,
  toutes les 1, 2, 4 ou 8 mesures (**W** les parcourt), et montre en haut de
  la feuille l’accord où elle est (« accord : La m/Do », ou le degré de la
  gamme sur une grille microtonale). Le **Bourdon** la suit; il commence
  doucement (un peu moins qu’une boucle) et son Niveau monte à partir de là.
  Chaque boucle y a un rôle : **s’ajuste** (les nouvelles boucles : elle
  reste où elle est et pose chaque note sur la note la plus proche du
  nouvel accord, pour que les lignes bougent par petits pas, la conduite
  des voix), **suit** (chaque note se déplace du même nombre de degrés : un
  mouvement parallèle, une mélodie qui garde sa forme, des accords qui
  suivent la gamme) ou **reste** (ignore la Marche : une pédale, un riff).
- **Gammes et tempéraments** (Tout → Hauteur) : la grille et sa tonique; à
  Tout, des tempéraments pour les gammes à 12 notes (juste, pythagoricien,
  mésotonique, Werckmeister III) et des gammes microtonales (5-, 7-, 19-,
  24-EDO, slendro, pelog, maqam Rast, harmoniques, Bohlen-Pierce). En
  français, les notes s’appellent Do, Ré, Mi…
- **Un minutage plus libre** (les réglages d’une boucle, Tout) : l’**Aimant**
  à la division, au 1/64, ou pas du tout; le **Ressenti**, jusqu’à 40 ms en
  avance sur le temps ou en retard; l’**Horloge** en phase, ou qui dérive de
  1 % en avance ou en retard pour se déphaser par rapport aux autres. La
  division de la feuille va du 1/4 au 1/64, ou **libre**. Une nouvelle
  boucle est toujours en phase, aimantée et sur le temps.

## Les sons

Neuf **jeux de sons** (papier, mailloches, feutre, acier, kalimba, puce,
carillons, boîte à musique, bruitage) donnent aux cinq voix des instruments
différents; une boucle peut apporter son propre jeu, quel que soit celui de
la feuille. La **boîte à musique**, ce sont les lames d’acier d’un peigne.
Le **bruitage**, c’est la cuisine comme batterie : les percussions selon la
hauteur (un couvercle de casserole en haut, une cuillère de bois sur une
planche, un maillet de caoutchouc en bas) et, avec une hauteur, un tube
frappé, un verre tapoté d’une cuillère et un canard de caoutchouc. Le
**hochet** d’une boucle (ses réglages, Tout) est un œuf (au départ), une
maraca, un cabasa, un tambourin ou un bâton de pluie. La
**Variation** (Tout → Son et ambiance, activée au départ) fait qu’aucune
note n’est tout à fait pareille : un peu plus forte ou plus douce, plus tôt
ou plus tard, plus brillante ou plus terne, comme un échantillonneur qui
joue une autre prise de la même note.

La **Chaleur** (Tout) est la pièce où se trouve le terrain de jeu : un
souffle, un craquement de vinyle par-ci par-là, un soupçon de pleurage de
ruban, à sentir plus qu’à entendre (0 la coupe). Le **Bourdon** peut rester
immobile, dériver (au départ), être **binaural** (gauche et droite à
quelques hertz d’écart, pour qu’on entende un battement lent au casque) ou
**tourner** comme un haut-parleur Leslie.

Un **sol** (Tout → Sol; aucun sur une feuille neuve) s’étend sous la
feuille, sombre ici et clair là, et chaque note le lit là où elle sonne :
étouffée, plus douce et plus courte sur un sol sombre (jusqu’à deux fois
moins longue), ouverte et plus longue sur un sol clair (jusqu’à deux fois
plus), dans tous les ensembles de sons; le MIDI envoyé est plus doux sur le
sombre.
Jamais une autre hauteur ni un autre moment. Choisissez son type
(**dunes**, larges et douces; **îlots**; **dégradé**, du sombre au clair
d’un bord à l’autre), **Nouveau sol** pour un autre du même type, et
**Sol** pour dire combien on l’entend (0 : il s’affiche, à peine, mais ne
fait rien). Ce sont les boucles qui bougent qui le font entendre : Morph,
des carillons qui dérivent, des têtards. `?template=ground` ouvre une
feuille faite pour en écouter un. Le sol reçoit aussi des **marques** :
**Peindre sombre**, **Peindre clair** et **Effacer** (Tout → Sol) font
peindre au lieu de dessiner quand on touche la feuille (appuyez de nouveau
sur le même bouton pour dessiner), et **Effacer les marques** les retire.
Les **Traces** d’une boucle (ses réglages : assombrit ou éclaircit) marquent
le sol là où passe sa tête de lecture, et s’estompent en une minute ou deux :
l’histoire récente de la feuille, entendue par toutes les boucles qui la
traversent. Il s’enregistre avec la feuille, dans les scènes, les codes, les
prises et les fichiers (les prises gardent la peinture; les traces
reviennent de leurs boucles), et sonne pareil dans le plugiciel. Tout → Affichage → **Calques** affiche ou masque les
**indications** (l’accord, l’Arc, les numéros, les repères de pulsation),
les **lignes** du papier et le **sol**; en masquer un ne change jamais ce
qu’on entend.

## Jouets, scènes, prises, fichiers et codes

- **Coffre à jouets** : des formes toutes faites (spirale, anneau, rosace,
  Lissajous, un rythme de percussion, un hochet, des carillons, une boîte à musique, une toupie,
  des dés). Un **Hochet** apporte son propre hochet et une
  figure (doubles croches, triolets, croches; un bâton de pluie se retourne
  tous les deux temps). Une **Boîte à musique** joue un air sur ses lames
  (*Au clair de la lune*, *Frère Jacques*, *Ah! vous dirai-je, maman*,
  *Ode à la joie*), chaque note pareille : ni Variation ni accents, comme
  joue un mécanisme. Les **Carillons** ressemblent à des carillons (plus le tube est
  long, plus la note est grave) et sonnent par rafales, à contretemps, avec
  leur propre son. Une **Toupie** est un arpège d’un temps qui se replie,
  s’ouvre et se retourne en tournant. Les **Têtards** sont trois petites
  figures rapprochées, une note chacune et un long silence : ils dérivent,
  ont un enfant ou deux quand ils se touchent, et s’estompent. Pour une mer
  qui dure, ouvrez Twirl avec `?template=tadpoles` : deux bancs et un long
  courant régulier à travers eux (votre propre feuille est mise de côté,
  dans Scènes).
- **Mes jouets** : gardez n’importe quelle boucle comme jouet, à déposer de
  nouveau n’importe où.
- **Groupes** (Tout) : maintenez une boucle → **Groupe** la place dans A,
  B, C ou D; Boucles ensemble a le niveau et la sourdine de chaque groupe
  (enfoncé = en sourdine), pour mettre certaines boucles en avant et d’autres
  en retrait. Les enfants et les fusions gardent le groupe de leur parent.
  Dans le plugiciel, un bouton de l’hôte peut les bouger.
- **Scènes** : six cases pour des feuilles entières; votre dernière feuille
  revient d’elle-même. Dans le plugiciel, ce sont des fichiers que
  partagent tous les plugiciels Twirl (`~/.local/share/twirl/scenes`); le
  texte d’un fichier de scène se colle dans Scènes → Coller un code, dans le
  plugiciel ou un navigateur.
- **Scènes nommées** (sous les cases) : autant que vous voulez. Nommez la
  feuille et Enregistrez; touchez-en une pour la rappeler; Renommer,
  Remplacer (par cette feuille) ou Supprimer (deux touches). Enregistrer
  sous un nom déjà pris remplace cette scène. Un champ Chercher apparaît
  au-delà de huit. Dans le plugiciel (et un dossier), chacune est un
  fichier dans `presets/`.
- **Prises** : **● Enr.**, jouez, **● Enr.** de nouveau. Une prise garde ce
  que vous avez fait et le rejoue sur la feuille, chaque boucle apparaissant
  comme elle a été tracée (le minuteur se réduit à un point, hors de l’image
  pour un enregistrement d’écran). **Enregistrer le son** donne un fichier
  WAV.
- **Tout télécharger** (Scènes) : un fichier JSON lisible de votre feuille,
  de vos scènes, jouets et prises; **Ouvrir un fichier** le ramène.
- **Codes** : une feuille, un jouet, une prise ou tout, sous forme d’une
  ligne de texte (`twirl:s1.…`) à envoyer comme vous voulez et à coller dans
  Scènes → Coller un code. Rien n’est téléversé : la musique est dans le
  code.

## Messages

Twirl reste discret sur ce qu’il fait : quand quelque chose se passe, un
point s’allume en bas de page; touchez-le pour **Ce qui vient de se
passer**. **Afficher les messages** (dans les commandes, ou **I**) montre
chaque message sur la feuille au moment où il arrive. Discret, c’est un
enregistrement d’écran net; affiché, c’en est un qui explique. Un problème
qui a besoin de vous s’affiche toujours; les lecteurs d’écran entendent
chaque message dans les deux cas. Ce que la feuille a fait d’elle-même (un
enfant né, une boucle avalée, un troc, une vie qui finit, une boucle jetée)
a un **Annuler** à côté dans la liste, tant qu’il y figure, pas seulement le
plus récent.

## Clavier

La feuille répond à chaque contact en dessinant; le clavier permet donc de
diriger sans laisser de traces. **H** liste toutes les touches dans Twirl.

| Touches | Ce qu’elles font |
|---|---|
| Espace · ⇧ Espace | Lecture / pause, où que soit le focus · enregistrer. Dans un panneau ouvert, Espace appuie plutôt sur le bouton qui a le focus |
| 1–9 · 1 puis 0–4 · Tab | Choisir une boucle (deux chiffres rapidement pour 10 à 14; Tab les parcourt) |
| Entrée | Ses réglages; là, PgSuiv / PgPréc (fn ↓ / fn ↑) ou Tab après la fin passent à la boucle suivante |
| Flèches · `,` `.` · `<` `>` | Déplacer · tourner · plus lent / plus rapide |
| X · D · ⌘Z · ⇧⌘Z | Sourdine · dupliquer · enlever la boucle la plus récente · la ramener |
| ⇧1 … ⇧6 | Crayon : selon la direction, percussions, pincé, cloche, bip, hochet |
| T · Y · S · C | Coffre à jouets · Mes jouets · Scènes · commandes |
| L · M · E · W | Verrou · Métamorphose · Modifier les notes · Marche (⇧W pour revenir) |
| F · I · Q | Plein écran · messages · diagnostic (⇧Q copie un rapport) |
| Échap, `` ` ``, ⌘ . | Fermer ce qui est ouvert |

Dans tout panneau ouvert, Tab parcourt ses commandes et revient au début,
sans jamais partir vers la barre d’adresse. **Sur un iPad avec clavier**,
touchez la page une fois après son chargement pour qu’elle entende les
touches; le Magic Keyboard n’a pas de touche Échap : utilisez `` ` `` ou
⌘ . (ou faites de Verr. Maj une touche Échap dans Réglages → Général →
Clavier → Clavier physique → Touches de modification).

## Plein écran, iPad et performance

**F** (ou Plein écran dans les commandes) donne une feuille plus grande et
un cadre net pour les enregistrements; si dessiner vers le bas fait sortir
la page du plein écran, il revient quand vous levez le doigt. Si le système
interrompt le son, Twirl le dit et le contact suivant le ramène. Sur une
feuille chargée, Twirl planifie plus loin d’avance pour ne pas perdre de
notes, et peut dessiner un peu moins finement jusqu’à ce que ça se calme;
**Q** montre comment il suit.

## Sortie MIDI

Là où le navigateur a Web MIDI (Chrome, Edge et les autres navigateurs
Chromium, Linux compris), un choix **Sortie** apparaît à Tout : les notes de
Twirl vers un synthétiseur, un logiciel de musique ou un appareil, avec ou
sans son propre son (le pincé sur le canal 1, la cloche sur le 2, le bip
sur le 3, les percussions et le hochet sur le 10, et le Bourdon sur le 4 :
ses notes tenues pendant qu’il joue, qui changent quand la Marche les
déplace). Safari n’a pas Web MIDI; un plugiciel est à la
[feuille de route](https://github.com/Enkerli/mtilt-suite/blob/main/apps/twirl/ROADMAP.md).

## Entrée MIDI

Avec des entrées MIDI, un choix **Entrée** s’ajoute à Sortie (aucune au
départ, toutes, ou une seule). Une entrée choisie, Twirl dans un navigateur
fait ce que fait son plugiciel :
- Les **notes** jouent avec les sons de la feuille quand la Sortie comprend
  le son : le pincé sur le canal 1, la cloche sur le 2, le bip sur le 3, les
  percussions et le hochet sur le 10, tout autre canal un pincé, et le canal
  4 un Bourdon des notes qui y sont tenues. Le MIDI d’un Twirl dans un autre
  joue avec les sons du second.
- **MIDI entrant seulement** garde la feuille silencieuse : Twirl comme
  instrument.
- **Suivre l’horloge MIDI** prend le tempo, Start, Stop et la position
  reçus, comme le plugiciel suit son hôte.
- **Apprentissage MIDI** : touchez une commande, puis bougez un bouton ou
  un curseur; Supprimer l’oublie. Les commandes : les douze qu’un hôte
  automatise dans le plugiciel, et celles que ses boutons peuvent atteindre.

**Dans le plugiciel**, l’hôte automatise douze commandes de Twirl : Volume,
Tempo, Swing, Chaleur, Aération, Accents, Sol, le Bourdon (son niveau; 0 l’éteint),
la Marche (éteinte, ou sa façon), Sons, Gamme et Tonique. Viennent ensuite
huit **boutons** : dans Tout → Son et ambiance, pointez chacun vers une autre
commande (Verrou, Variation, la disposition du Bourdon, le niveau ou la
sourdine d’un groupe…), et l’hôte la bouge sur toute son étendue. Ils
s’enregistrent avec le projet, comme Suivre le transport de l’hôte et MIDI
entrant seulement (des réglages, pas des paramètres).

Les scènes, Mes jouets et les réglages peuvent aussi se trouver dans un
**dossier** (Scènes → Utiliser un dossier, dans Chrome et Edge) : les
fichiers du plugiciel. Choisissez `~/.local/share/twirl` et un navigateur
et le plugiciel les partagent. **Ouvrir un fichier** prend n’importe
lequel d’entre eux, plusieurs à la fois.

## En coulisse

Twirl est du domaine public (CC0), un seul fichier HTML que vous pouvez
lire, copier et modifier :
[le code source](https://github.com/Enkerli/mtilt-suite/tree/main/apps/twirl),
avec un [README](https://github.com/Enkerli/mtilt-suite/blob/main/apps/twirl/README.md)
sur son fonctionnement, une
[feuille de route](https://github.com/Enkerli/mtilt-suite/blob/main/apps/twirl/ROADMAP.md),
un [plan d’essais](https://github.com/Enkerli/mtilt-suite/blob/main/apps/twirl/PLAYTESTING.md)
et un [bilan d’accessibilité](https://github.com/Enkerli/mtilt-suite/blob/main/apps/twirl/A11Y.md)
(en anglais).
