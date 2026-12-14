# A small local model for the MTILT Suite

December 12, 2026 · Alex Enkerli

## In short

The thing to build is not one model but a family of small learners, one per musical dimension, sharing one teaching loop: you play, it proposes, you keep or skip, and what you keep becomes a library item. Most of them run in milliseconds on a Mac, several on a Pi, and the first one needs no neural network at all.

- **What can be built:** a call-and-response harmony partner on the Diosynth first, then a teach-by-example gesture mapper, a feel learner, a small event model that plays along, and offline sound and reverb fitting.
- **What it could cover:** every dimension the suite already handles: chords and reharmonization, lines, rhythm cells and feel, breath and gesture, waveguide sound, Cushion, adaptive tuning.
- **How it would learn:** from examples you demonstrate and from your keep or skip marks, in seconds for small mappings; from your own takes and the suite library, over hours on a GPU, for event models and sound fitting.
- **What it could produce:** live MIDI (chords on channel 16, parts, breath curves), takes and style models for the library, Vane and Cushion presets, and later new plugins built around a trained model.
- **Realtime:** yes for symbolic models (a few ms per note event) and for gesture mappings; yes for small audio models on a Mac; offline for training and for fitting sounds and rooms. Large audio models such as Magenta RealTime 3 (2.3 billion parameters) run only on Apple Silicon Macs, and only produce audio.
- **Against scripting and quantized pseudorandom:** a model learns the shape of the randomness from your playing, instead of you writing it. Keep the seeds: the model gives a distribution, and the suite still samples it with a seed, so smidgen stays reproducible and explainable.

The supervision is the playflow, and the teaching value sits there too: a musicker who tells the machine "more like that" is also naming, to themselves, what "that" was.

## What the suite already learns

The suite already sits at stages 0 to 2 of the GloriArp brief's learning ladder (transforms, counted distributions, variable-order models), and that brief asks for exactly this order: a transparent symbolic baseline first, then a model compared against it on the same seeds. Every piece below is a place a model would plug in, not a thing to replace.

| Piece | Dimension | How it learns today | What a model could add |
| --- | --- | --- | --- |
| GloriArp (`@enkerli/learner`) | comping, bass, melody, drums | bars become cells (hits, microtiming, velocity, length, tones as chord functions); a weighted walk over what followed what, with Wander and Changes over | context across bars, smoother blends between cells, a learned answer to what you just played |
| GloriArp engine (`@enkerli/accompaniment`) | a part over chords | style models: one bar of per-slot statistics over one chord | the same format, learned from far more playing |
| ProgGenie (`proggen`) | progressions | variable-order Markov on corpus counts | online choice that follows a live line |
| Chords for a melody (`@enkerli/harmonize`) | harmonization, reharm | Viterbi over weighted costs; picking a version teaches a taste file | the taste learned live, in the playflow |
| Adaptive intonation (`@enkerli/theory`) | tuning | rules: each chord a slice of one harmonic series, common tones held | weights learned from what you keep |
| Serpe (UPI) | rhythm notation | none: you write the pattern | a feel layer learned from your playing, applied to any UPI pattern |
| Flue and the Breath Router | breath, bite | hand-shaped curves | mappings taught by example |
| Vane and WindCore | waveguide sound | matched by ear and by long-tone profiles; CMA-ES fitting planned (PhysMod round 2) | fitting automated, then an inverse model for live morphing |
| Cushion | reverb | measured and tuned by hand | parameters fitted to a room or a target, and a learned morph between presets |

Two facts shape every option. Corpora stay local and only derived data ships (INTENT D7), and GloriArp models are already saved `localOnly`, since they hold the gestures of whoever played into them. And GloriArp's learning engine runs in the plugin's page, so learning with the window closed (QuickJS) is still an open item.

## What exists out there

Small symbolic models already answer a player within a few milliseconds on a laptop CPU; the newest large audio partner, released four days ago, needs an Apple Silicon Mac and gives back audio only. Figures are what each source states, read on the pages linked.

| Work | Kind | Size and speed | Runs on | What it shows for the suite |
| --- | --- | --- | --- | --- |
| [Notochord](https://arxiv.org/html/2403.12000v1) ([code](https://github.com/Intelligent-Instruments-Lab/notochord), MIT) | MIDI event model (GRU) | about 6 ms to feed an event, 3 ms to sample one, on a 2017 laptop i7 | laptop CPU, Python, OSC or MIDI ports | any part of an event (pitch, time, velocity, instrument) can be fixed and the rest filled in; harmonizer and improviser voices that yield to a player |
| [ReaLchords and ReaLJam](https://arxiv.org/html/2502.21267v1) | melody to chords, live (Transformer tuned with reinforcement learning) | most replies within 100 ms, on a server | server | plans chords a few beats ahead and commits the first 4 beats, so late replies never stop the music; players wanted it as a MIDI plugin |
| [Anticipatory Music Transformer](https://crfm.stanford.edu/2023/06/16/anticipatory-music-transformer.html) (Apache 2.0) | MIDI infilling and accompaniment | 128M to 360M parameters | GPU for comfort | accompaniment as a proposal you accept, reject or revise |
| [Somax2](https://reach.ircam.fr/index.php/2024/01/27/somax2/) (IRCAM) | co-improvisation from a corpus | not stated | Max and Python | listens to audio or MIDI and recombines a corpus in reply; a musicker can steer it or play it |
| [GrooVAE](https://magenta.tensorflow.org/groovae) | drum groove: score plus velocity and microtiming | trained on 13.6 hours of drumming | Python | humanize, tap to drums, groove transfer from one performance to another score |
| [BRAVE](https://fcaspe.github.io/brave) | audio timbre transfer | 4.9M parameters, under 10 ms latency | proof-of-concept plugin | a small causal audio model can respond within a gesture |
| [RAVE](https://github.com/acids-ircam/RAVE) | audio autoencoder | a `raspberry` configuration for realtime on a Pi 4 | nn\~ in Max and Pd, beta VST | timbre transfer on embedded boards, at reduced quality |
| [Magenta RealTime 3](https://ai-tldr.dev/releases/google-magenta-realtime-3/index.md) (weights CC BY 4.0) | live audio partner | 2.3B parameters, predicts 320 ms ahead | Apple Silicon Mac app | a benchmark for "play along with me"; audio out, not MIDI, so nothing to edit or keep as material |
| [Differentiable FDN](https://arxiv.org/html/2404.00082v4) | reverb fitted to a room | about 40 parameters; hours of GPU training per room | offline | a feedback delay network matched to a measured room's decay and echo density |
| [Differentiable physical modeling](https://ismir-physical-modeling.github.io/slides/lee_slides/slides.html) | physical model parameters from a recording | gradient descent through the simulation | offline | works for excitation parameters; several answers can fit, so a starting point matters |
| [Wekinator-style interactive learning](https://learn.hoou.de/mod/book/tool/print/index.php?id=4849) | gesture to sound mapping by example | trains in seconds; fewer than 10 examples for a simple mapping | anywhere | demonstrate, train, play, refine: the training set is the instrument's design |
| [Co-Explorer](https://ar5iv.labs.arxiv.org/html/1907.00824) | exploring a synth's parameters with feedback | small | laptop | thumbs up or down and "change zone"; sound designers felt it was surprising yet understandable |
| [FluCoMa](https://ccrma.stanford.edu/workshops/flucoma) | descriptors, slicing, small networks | small | Max, SuperCollider, Pure Data | audio descriptors as the input side of a learned mapping |
| [RTNeural](https://ccrma.stanford.edu/~jatin/rtneural) and [anira](https://anira-project.github.io/anira/about.html) | running trained networks inside plugins | dense, convolution and LSTM layers; inference off the audio thread | C++ anywhere; anira also in the browser | how a trained model ships inside a DPF plugin without glitches |

## Dimension by dimension

Harmony, feel and gesture are where a small model pays off soonest; sound and reverb are offline fitting jobs whose results are presets you play live.

| Dimension | What a model could learn | What it could produce | Live? | Where it lives |
| --- | --- | --- | --- | --- |
| Harmony and reharm | which chord follows a phrase you just played, in your taste; how far from the obvious answer you like to go | the next chord or two, committed a few beats ahead, on channel 16; ranked alternatives for a Surprise knob | yes | GloriArp listening, harmonize's search, ProgGenie's counts |
| Lines (bass, comping, melody) | what you play after what, as chord functions over time | takes in your manner over any chords; a counterline that answers yours | yes | GloriArp cells and style models |
| Rhythm as notation | which UPI patterns and transformations you keep after which | a next Serpe scene, a rotation or a fill proposed at a phrase end | yes | Serpe, the `upi` package |
| Feel and microrhythm | push and pull per slot, velocity contour, length, swing, relative to a grid | "your feel" applied to any Serpe pattern or GloriArp take; groove transfer between players | yes | GloriArp cells already keep microtiming; a feel layer between Serpe and the instrument |
| Breath and gesture | your breath, bite and controller shapes paired with the sounds or presets you want them to reach | one gesture moving many parameters at once; breath phrase ends as cues for the band | yes, sub-millisecond | Flue, DrawnQurve, Twirl |
| Waveguide sound | Vane or WindCore character controls that match a sample, a set of descriptors, or a way of responding to breath | presets fitted to a reference; later an inverse model from audio descriptors to controls for live morphing | fitting offline, presets live | Vane `WindCore/tools`, the PhysMod round 2 plan |
| Audio effects | Cushion parameters that match a room or a described target; how its settings should follow your playing | fitted presets; a morph driven by what you play (loudness, density, register) | fitting offline, morph live | Cushion |
| Adaptive tuning | how strongly you want held notes kept, sevenths at 7/4, drift allowed, from what you keep | the same engine with learned weights, per style | yes | `intonation.ts`, its tuning taste |
| Audio to notes | your own singing or Diosynth tone as notes, cents and onsets | lines to learn from, sung into GloriArp | near live | the pitch-tracking options in PLAN\_2026-12 (pYIN, CREPE, basic-pitch) |

Sound and voice input reach GloriArp through notes first: the Diosynth sends MIDI and USB audio at once, so harmony can follow its MIDI today and its audio later.

## Realtime or offline, by device

Training happens offline almost everywhere; what runs on stage is small inference, and the Pi should get only the smallest kinds. "Likely" marks my reading of the sources, not a measurement.

| Kind of model | Mac (Bitwig, DPF) | iPad (AUv3) | Pi 5 stage rig | Linux desktop | Browser |
| --- | --- | --- | --- | --- | --- |
| Counted statistics, search with a taste (today's suite) | live | live | live | live | live |
| Gesture mapping (small regression, a few hundred weights) | live, trains in seconds | live | live | live | live |
| Small event model (GRU, Notochord-sized or smaller) | live, a few ms per event | likely live, if small and compiled (RTNeural, Core ML) | likely live for a pruned model; untested | live | likely live through anira's web build |
| Small causal audio model (BRAVE-sized, 4.9M) | live, under 10 ms | uncertain: AUv3 memory and CPU limits | reduced quality at best (RAVE's Pi 4 configuration) | live | not a target |
| Large audio partner (MRT3, 2.3B) | live, in its own Mac app only | no | no | no | no |
| Sound and room fitting (CMA-ES, differentiable FDN, physical model gradients) | offline; minutes to hours per reference | no | no | offline, faster with a GPU | no |
| Training an event model on your takes | offline; slow without a GPU | no | no | offline, GPU recommended | no |

The usual rule for live answers holds: a model that thinks ahead and commits early (ReaLJam's lookahead, MRT3's 320 ms) never makes the music wait, and the suite's bar-and-phrase rhythm gives plenty of room to do that.

## Against scripting and quantized pseudorandom

Quantized pseudorandom is already a probability distribution, shaped by hand; a model learns that shape from playing and lets it change with what you just did. The best version keeps both: the model proposes the distribution, the suite's seeded sampler draws from it.

|  | Scripting and quantized pseudorandom | Small learned model |
| --- | --- | --- |
| Where the musical knowledge comes from | rules and tables you write | examples you play, keep or skip |
| Reacting to context | only what the script looks at | conditioned on the last bars, the chord, the breath, all at once |
| Continuous many-to-many mappings (one breath shape to ten parameters) | hard to write, brittle | what small regressions do well |
| Surprise | uniform within the quantization grid | surprise within a style: a temperature knob that leaves the likely path by degrees |
| Fitting to a person | edit the script | add examples; the training set is the design |
| Reproducible | yes, by seed | yes, if sampling stays seeded (keep the GloriArp brief's "no unseeded randomness") |
| "Why did it do that?" (INTENT B5) | readable | harder; answered by showing the alternatives it weighed and the bars it drew on |
| Cost | tiny, no data | needs your takes, sometimes a GPU, and a comparison against the baseline |

So the honest advantage is not quality but responsiveness and teachability: the model changes when you show it something, without code. Where a rule says it better (Euclidean rhythm, the harmonic-series tuning model), the rule stays and the model only learns its weights.

## Options ranked

The two to start with are both in the top right: GloriArp answering your Diosynth with chords, and breath mappings taught by example. Both build on code that exists and both make the supervision part of playing.

![Nine options, playful against feasible](assets/small-local-model/options-ranked.png)

Positions are my judgment from the sections above, not measurements.

1. **GloriArp answers:** you noodle on the Diosynth; GloriArp hears each phrase, picks the next chord with harmonize's search and your taste, commits it a few beats ahead, and plays it in style. A Surprise knob reaches for reharmonizations. No neural network needed for the first version.
2. **Breath by example:** in Flue, play a breath and bite gesture, pick the Vane sound it should reach, repeat a few times, and a small regression learns the mapping in seconds. Runs anywhere, the Pi included.
3. **Your feel:** a feel layer learned from your playing (push and pull per slot, velocity, length) that any Serpe pattern or GloriArp take can wear; GrooVAE's groove transfer is the model to imitate.
4. **Tuning taste:** the intonation engine's switches and weights learned from the takes you keep, the way harmonize already learns a taste. Small and useful, quieter to play with.
5. **Plays along:** a Notochord-sized event model fine-tuned on your takes and the suite library, as one more GloriArp source, with chord function and register fixed by the suite and the rest sampled by seed. Needs GPU training and a comparison against the cell walk.
6. **Vane sound fitting:** the CMA-ES search already planned in PhysMod round 2, scored against reference phrases, then a small inverse model from audio descriptors to WindCore controls so a played sound can steer Vane live.
7. **Cushion fits and follows:** fit Cushion to a measured room (the differentiable FDN approach), then let loudness, density and register morph between fitted presets while you play.
8. **Diosynth timbre transfer:** a BRAVE-sized model trained on recordings of a sound you love, fed the Diosynth's USB audio. The most magical and the furthest away: it needs an hour or more of clean audio and GPU training.
9. **MRT3 benchmark:** play the Diosynth into Magenta RealTime 3 on the Mac for one session, as a reference for what "plays along" feels like. Nothing to build, but it gives back audio you cannot edit or keep as material, so it is a yardstick, not a suite piece.

## First prototype: GloriArp answers

The first prototype is a new GloriArp source, Answer: you noodle on the Diosynth with no set progression, and at each phrase end GloriArp picks the next chord and plays it in your style. It reuses harmonize, the learner engine, the chord channel and the library, so it needs glue and a listening rule, not a new model.

![GloriArp answers: one listening loop, one teaching loop](assets/small-local-model/gloriarp-answers.png)

The chord picker is the one new part; everything else exists. Breath is the cue because it is continuous and needs no guessing, as WIND\_JAM already argued.

1. **Offline first:** run recorded Diosynth takes (.mid with CC2) through an online version of harmonize: slots up to the phrase end only, the next chord chosen from the last few slots, two or three versions ranked. Listen to the chord tracks against the takes, no plugin yet.
2. **Commit ahead:** the picker commits the next chord one to two beats before the bar where it lands (ReaLJam's lesson), so GloriArp never waits on the search.
3. **Answer source in GloriArp:** the chosen chords go out on the chord channel and into GloriArp's player, which plays the current model or a library style over them. A Surprise knob moves the pick down the ranked versions; Hold keeps the current chord while you keep noodling.
4. **Keep or skip in the playflow:** one control (a pad, a footswitch, or the Diosynth's bite if it is free) marks the last answer. Keeps update harmonize's taste file; the whole session is saved to the library as a take with your line, the chords and the marks.
5. **Show why:** the page shows the chord, the melody notes it fit, and the runner-up, so the answer can be read as well as heard (INTENT B5).
6. **Then a learned picker:** once there are a few dozen kept sessions, train a small next-chord model on them plus ProgGenie's counts, and compare it with the search-plus-taste baseline on the same takes and seeds, as the GloriArp brief requires.

Why this one first: it is the "backup band from noodling" you described, it has a teaching loop built in, it runs on the Mac you already build GloriArp on, and every session it records is the training data the later options need. The known limit is the one GloriArp has now: its learning runs in the plugin page, so the window must stay open until headless QuickJS lands.

## Your notes, December 12

After hearing eight replayed chord answers to the Dio Smoothie take, some parts sound fine but none is satisfying. The model should learn by playing with you, from your choices, and keep learning as your context and mood change.

### What you heard in the first replay

- Chord choices vary a lot. You like Bbmaj7#11, and Fm11, which takes much of the same space, "but they end up nowhere interesting."
- In Stabs on your accents, the stabs on Bbmaj7#11 "sound like a bit of comping which goes well with my line… then Gm11 is unrelated."
- In Busier changes, the early part (Dm11 to Gm11) works and the rest is meh. Bbmaj7#11 satisfies you less there than in Stabs or Every breath.
- The harmonic rhythm is "partly ok, partly jarring."
- Voicing probably matters. You tend to enjoy smooth voice leading and wide voicings.

### What the model should be

- **Trained by choosing:** you pick some options over others, and each option is a bundle: "this chord with that rhythm and those voicing options."
- **Improvising as conversation:** learning by improvising with another player, a form of communication where each player proposes ideas.
- **Conventions and freedom:** you want to learn the conventions of classic jazz improvisation (chord progressions, chord and scale relationships, habits in melodic development) and also create a freer approach.
- **Continual learning:** learning that keeps going, alongside RL, LoRA and similar methods. RLVR (reinforcement learning from verifiable rewards) may be less useful here than something more interactive and fluid.
- **Context decides:** what you enjoy in one context wouldn't work in another. Part of that comes from the musical events just before, such as the tonal context of the previous phrase. Part comes from your mood, "because musical perception is the very definition of subjective experience."

## What the chooser taught, and where the plan goes next

On December 12 you spent four sessions on a page that let you mark a stretch of your Dio Smoothie take and keep a chord, a rhythm or a voicing there. This section says what that showed and how the plan changes because of it.

### What four sessions showed

- **What held across sessions:** you left the opening with no chord each time the option was there, and the time after your last note too. You kept open voicings with a bass note. Your rhythm choices moved from held chords toward answering in the gaps you leave.
- **What swung:** the chord preferences changed every session. Moves by step won first, then moves by a fifth, then moves by a third were steered away from. One take with many factors can't settle a taste, and one set of weights averages contradicting sessions away.
- **The workflow:** marking and picking was slow, and the rhythm options were too few. It also repeats Consort's own loop, where each step offers versions and your picks teach it. That is why it felt like another suite piece rather than the model.
- **What is worth keeping:** the record each keep left behind. Where it was, which dimension, what was there, what you heard and what you kept. That record, not the page, is what the model learns from.

### How the dimensions relate

| Dimension | What it decides | Already in the suite | Depends on |
|---|---|---|---|
| Chord | What sounds | harmonize and proggen propose; harmonize's named costs and arrange's preference model learn | Your melody, the chord before, the key |
| Rhythm and feel | How it moves | GloriArp (the learner package) keeps rhythm, push, velocity, length and strum apart from the notes | Your phrasing: notes, gaps and breaths |
| Voicing and register | Where the notes sit | theory's voicings; the learner stores tones as roles in the chord | The chord, and where you are playing |
| Harmonic rhythm | When chords change | Nothing yet: the chooser placed changes by hand | Your phrasing and your breath |
| Space | Whether to play at all | Nothing yet: no chord was a choice only on the chooser | Where you are in the phrase |

The dimensions share one context: where you are in the phrase, your register, how busy you are and when you breathe. So each learner can stay small, but all of them read the same context and leave the same kind of record.

### Tap-to-play, the next thing to try

1. **An idea is a handful of chords:** up to eight, proposed by harmonize and proggen for the key of your phrase, or taken from chords you kept. PCS Pads already has the shape: eight favourite slots, and changes that are cued and land on a beat or a bar.
2. **You tap while you play:** each tap, or each pad, sounds the next chord or the chosen one. GloriArp's learned rhythm fills in how it moves between taps.
3. **Playing is the teaching:** a chord you hold through a phrase counts as a keep, a quick skip to another counts as a no, and coming back to a chord counts double. Nothing to mark or fill in.
4. **Several takes on one idea:** you play the same idea a few times. What stays put across takes becomes the profile for that idea, and what varies becomes the room the model is free to play in.

### Steering, so learning can be guided over time

- **Sliders set the weights directly:** for instance home to away for chords, held to busy for rhythm, close to wide for voicing, and a switch to leave the low range free. GloriArp's morph, variation and wander already work this way.
- **A slider's pull fades:** as keeps and skips build up, the learned weights take over, unless you pin a slider where it is.
- **Profiles rather than one taste:** each idea or mood keeps its own weights, so a stepwise session and a falling-fifths session don't cancel out.

### Where to build it

- **Not a new page.** The proposal is tap-to-play as a mode of GloriArp, which already follows a chord channel and loops a learned rhythm, with a chord memory shaped like PCS Pads' favourites. Consort keeps the slower loop of versions to pick from.
- **One choice record for the whole suite:** when, which dimension, the context, what was offered, what was kept, and how strong the signal was (a pick, a hold, a skip or a slider). Consort, GloriArp, ProgGenie and any later piece write the same record, and the small local model learns from all of it.

A first draft of that record is in [`packages/learner/src/choice.ts`](../packages/learner/src/choice.ts): adapters for ProgGenie likes and cuts, Consort version picks, tap-to-play holds, skips and returns, steering sliders and saved library items; `profile()` weighs each past choice by how close its context is to the one at hand, so the model adapts instead of averaging one taste; `stability()` says what stays put across takes of one idea. Saved library items count least, since a library also holds things kept without being enjoyed. Choice logs are library items of kind `choice-log`, kept local.

### Your notes after the chooser

- **Adapting, not one taste:** the goal isn't to learn a single taste. The model should adapt to the idea, the take and the mood at hand. The choice record does this by keeping context with every choice and weighing past choices by how close their context is.
- **The suite library as a feed:** the information architecture work makes the suite library a way to feed the model. But the library also holds many things you keep without enjoying them much, so a saved item counts as the weakest signal, and its tags and facets act as context rather than as a vote.
- **ProgGenie and Consort are part of it:** ProgGenie's likes, cuts and ratings and Consort's version picks write the same choice record as tap-to-play. (They do now: ProgGenie's ▲/▼ and 👍/👎, Consort's chord, melody and arrangement picks, and `msuite chords --choose`, which adds each pick to a `.choices.json` beside the taste file. Each keeps picks on the device until the musicker keeps them as a `choice-log` item.)
- **A backdrop for Vane takes:** the Coral Flower approach in mvane-yard is interesting in itself, and there are saved takes. Coral Flower chords with GloriArp playing and some expression could make a backdrop for Vane takes through a wind controller, with a good sound (some of the firmware sounds work for you). Each Vane take over it is another take on one idea, which is what the model needs to tell what stays put from what is free.
- **Takes in Consort:** takes from Vane soloing and from mvane-yard chording could come into Consort. A take holds more than its MIDI notes. With takes in the suite library and Consort reading the library, Consort could also reach abc tunes, SynthV projects, MusicXML scores and the like.
- **Taste in context:** the library can keep taste in context. You might like stabs at the end of one phrase and held voices through another passage. The sound used for a lead line changes how you like the line itself. Much of a groove depends on context. The choice record now keeps the passage and the sound with each choice.

### A chord painter, still taking shape

Your idea from Dec 12, not yet a plan: paint lines over a chord structure or a scale, as a few DAWs and plugins let you, and take it further with progressions.

- **Painting lines:** a stroke becomes notes that fit the chord under it, with an easy way to add non-chord tones (passing, neighbour, approach, suspension) at the right points.
- **Painting progressions too:** the stroke could also shape the chords: patterns of tension and release, movement in fourths, substitutions, smooth voice leading, spices.
- **With a stylus or Pencil:** pressure, speed and tilt are more to read than a mouse gives.
- **What the suite already has for it:** Twirl draws strokes into sound with a finger or a Pencil; `@enkerli/theory` places a note over a chord (`degreeOf`, `nearestPitch`), finds a chord's scale (`chordScaleFor`) and applies substitutions; harmonize, proggen and the voicing code cover the progression side.
- **How it feeds the model:** each stroke kept or erased, and each tone nudged, is a choice in the same record as tap-to-play, with the chord and the place in the phrase as context.

### Playflows: where chords are chosen

Your question from Dec 12, answered from the suite map: ProgGenie says what the harmony is, GloriArp says how a part moves through it, Consort arranges the whole tune, and MIDIcurator keeps and finds. GloriArp doesn't choose chords, so the chord side of tap to play, suggestions and painting fits ProgGenie, which already takes chords played in by MIDI, offers voice-led suggestions and substitutions, and keeps a taste profile you rate.

1. **Tap a progression:** ProgGenie fills eight pads with suggestions for the next chord. You tap through them, each tap goes out on the chord channel, and GloriArp plays its groove over it. Your taps become choices in ProgGenie's taste profile and in the choice record.
2. **Paint over the chords:** in ProgGenie, you draw a line with a Pencil over the progression. It lands on chord tones at strong beats and offers passing or neighbour tones between them. Painting a progression could work the same way, with tension and release, fourths or substitutions as the choices.
3. **Choose between versions:** the chooser fits ProgGenie for chords, since its harmonizer already offers chord versions and learns from your pick. Consort gets the same chooser for whole takes and arrangements, and MIDIcurator keeps what you keep.

One trade-off: GloriArp's tap mode switches at once, because all eight loops sit in one clip. Chords sent on the chord channel take effect at the next bar today, so GloriArp would need to follow a chord change mid-bar before taps from ProgGenie feel live. Until then, GloriArp's tap mode stays as a shortcut.

### Next steps

1. Define the choice record, in the learner package or the protocol package. (Drafted, see above; it now also keeps the passage and the sound with each choice.)
2. Prototype tap-to-play: up to eight chords on pads or keys, sounded with GloriArp's rhythm, with holds and skips written as choice records. (Built in GloriArp as Tap to play, see [GLORIARP.md](GLORIARP.md); not yet tried in a DAW.)
3. Play three takes on the Dio Smoothie idea and compare the profiles they leave.
4. Let Consort read takes and other material (abc, SynthV, MusicXML) from the suite library.

## Decisions, December 13

You settled the plan's eight open questions on December 13. The first two set how Answer feels in the hands; the rest set where sessions, training and sound go.

1. **Keep or skip while you play:** playing is the vote. Holds, skips and returns in Tap to play count as keeps and skips, and one footswitch marks a strong "keep that".
2. **When GloriArp answers:** at phrase ends found from breath, landing on the next beat. Bar lines are the fallback when there is no breath input.
3. **Answer sessions as training material:** yes, on your computer only, under the `localOnly` rule. Learned numbers may leave; takes and sessions don't.
4. **Where training runs:** on the Mac for now. The first learners need no GPU, so the question comes back only when an event or sound model needs one.
5. **Audio generation:** none in the suite, which stays with material a musicker can edit and keep. Timbre models trained on your own sounds (RAVE or BRAVE) are a later track.
6. **Pi and Mac:** the Pi plays and answers; the Mac learns and copies the models over. Before that, the answering engine has to run without its page.
7. **A teaching view for MTILT:** shown on request, worded as what the musicker kept, never as a grade.
8. **After Answer:** three takes on one idea first (next step 3), before choosing between breath taught by example and your feel.

## The model above the learners, December 14

The plan for MTILT the model itself (a small symbolic model taught by a larger open one, with personal layers per profile, and how takes become training data) is in [MTILT_MODEL_PLAN.md](MTILT_MODEL_PLAN.md).

## Sources

All pages were opened on 2026-12-12 for this doc. Suite facts come from the `enkerli/music-suite` repository (main at 19988df, and the `suite-map` branch): INTENT, GLORIARP\_BRIEF, GLORIARP, SUITE\_MAP, HARMONIZE, INTONATION, WIND\_JAM, PLAN\_2026-12, TRAINING\_PLAN.

- [Notochord paper](https://arxiv.org/html/2403.12000v1) and [code](https://github.com/Intelligent-Instruments-Lab/notochord)
- [ReaLJam](https://arxiv.org/html/2502.21267v1)
- [Anticipatory Music Transformer](https://crfm.stanford.edu/2023/06/16/anticipatory-music-transformer.html)
- [Somax2](https://reach.ircam.fr/index.php/2024/01/27/somax2/)
- [GrooVAE](https://magenta.tensorflow.org/groovae)
- [BRAVE](https://fcaspe.github.io/brave)
- [RAVE](https://github.com/acids-ircam/RAVE)
- [Magenta RealTime](https://magenta.tensorflow.org/magenta-realtime) and [Magenta RealTime 3 release notes](https://ai-tldr.dev/releases/google-magenta-realtime-3/index.md) (secondary source; the release date and Mac-only runtime come from it)
- [Differentiable FDN for room acoustics](https://arxiv.org/html/2404.00082v4)
- [Differentiable physical modeling for parameter estimation](https://ismir-physical-modeling.github.io/slides/lee_slides/slides.html)
- [Interactive machine learning for music (Wekinator workflow)](https://learn.hoou.de/mod/book/tool/print/index.php?id=4849)
- [Co-Explorer](https://ar5iv.labs.arxiv.org/html/1907.00824)
- [FluCoMa workshop page](https://ccrma.stanford.edu/workshops/flucoma)
- [RTNeural](https://ccrma.stanford.edu/~jatin/rtneural) and [anira](https://anira-project.github.io/anira/about.html)
