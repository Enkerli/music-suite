# MTILT small local model: a plan

December 14, 2026 · Alex Enkerli · Doc: https://claude.ai/artifact/Q9bkgFDwfyyUCdSekMPTvn

## In short

MTILT the model should be a small symbolic music model, about 20 million parameters, that answers a take with a take and adapts to each idea and mood through small personal layers. It should learn from a larger open music model used as a teacher on the Mac, not from a general language model.

- **What it does:** listens to a phrase (notes, breath, gesture, chords, timing) and proposes an answer, a counterline, a reharmonization or a fill. Words are optional labels, never the main channel.
- **Where it starts:** the Anticipatory Music Transformer (Apache 2.0) fine-tuned on your takes, as MIT's jam\_bot did from 3.5 hours of one pianist's calls and responses. That teacher stays on the Mac.
- **What ships:** a student distilled from the teacher, the suite's own generators and your takes, with a vocabulary that keeps breath, microtiming, chord function and who played what. Small enough for an iPad AUv3 and a Pi, and offline everywhere.
- **How it becomes yours:** the choice record and the Take Player's ratings and tags drive small personal layers (state tuning or LoRA), one per profile, rebuilt on the Mac in minutes and shared through the library.
- **What to do first:** collect exchanges. Merge the take work, and record self-dialogues with a footswitch marking call and answer. That is useful even if no model ever beats GloriArp's current answers.
- **What is not known:** whether a model beats the suite's rule-based baseline at all; how many hours of wind playing are enough; whether Core AI is comfortable inside an AUv3. Nothing here has been built or heard yet.

## What the model is for

MTILT the model is a musical partner, not a chatbot: its input is a take (notes, breath, gesture, chords, timing) and its output is another take, or a small move inside one. Words can label and steer it, but they are never the main channel.

Three kinds of exchange cover what you described:

- **A take answers a take.** You play a phrase; it plays one back (a reply, a counterline, a reharmonization, a groove under it). This is the call and response of trading fours, and it is the core.
- **A gesture steers a take.** A breath swell, a Pencil stroke on DrawnQurve, a tap in Serpe or GloriArp, a slider pulled toward "busier": each is a request expressed in the medium, not described in words.
- **A choice teaches it.** Holding, skipping, returning, keeping, rating, tagging: the choice record the suite already writes. This is how it becomes yours.

What it should not become:

- **A general text-to-music generator.** Those exist, they are large, and they answer prompts rather than players.
- **An audio generator.** The December 13 decision stands: the suite stays with material a musicker can edit and keep. Audio comes in as context (what Vane, Frankensax or the RND sounded like), not as output.
- **One fixed taste.** The four chooser sessions showed tastes swing by idea and mood. The model adapts to the context at hand and keeps several profiles.

Specialized here means three things: a small vocabulary (musical events, not all of language), a small size (it runs on an iPad offline), and a narrow job (answer, continue, vary, fill in, within a context).

## Where we start from

Most of the groundwork for a model already exists; what is missing is the model itself and enough takes to train it on. This plan builds on [SMALL\_LOCAL\_MODEL.md](SMALL_LOCAL_MODEL.md) (December 12 and 13), which ranked nine small learners and recorded your eight decisions. It does not repeat that work: it adds the model that sits above those learners.

| Piece | State today | What it gives the model |
| --- | --- | --- |
| Take format, `mtilt-take` (LIBRARY\_SPEC §8) | Draft v1; Twirl and Serpe keep takes, Cushion answers with its sound, on branches | One shape for every stretch of playing: notes, breath, curves, gestures, chords, audio, a seed |
| Choice record (`packages/learner/src/choice.ts`) | Written by GloriArp, ProgGenie, Consort, `msuite chords --choose` | Labels: what was offered, what was kept, how strongly, in what context |
| Shared library | Folder of item envelopes; GloriArp, Vane and others write it | Tags, facets, ratings: the context and the weakest kind of vote |
| Small learners (GloriArp cells, harmonize taste, proggen counts) | Working, no neural network | The baselines a model must beat, and a source of synthetic training data |
| Take Player | Reads takes; app and plugin planned | Where takes get rated, tagged and exported: the labelling station |
| MTILTprep | Nine documents on the learning stance | The reason the model must explain itself and never grade |

From MTILTprep, three ideas shape the model more than any technical choice. Experience comes before explanation, so the model plays first and explains on request. Representational defaults (staff, piano keyboard) are bypassed, so the model should read breath, gesture and cyclic rhythm as first-class input rather than squeezing everything into piano-roll notes. And participatory discrepancies (Keil) matter: microtiming and feel are part of the music, so the model must keep timing at fine resolution instead of quantizing it away.

One tension to resolve: the December 13 decision kept takes and sessions `localOnly`, while your December 14 message wonders whether anything needs to be local-only at all. For training, the difference matters less than it looks. Training can run wherever the library lives (iCloud included), as long as takes are never sent to anyone else's server.

## Open music models worth knowing, as of December 2026

The useful models for MTILT are symbolic (they read and write notes, not sound), have open weights, and range from 35 million to 1.5 billion parameters. None of them is a ready-made partner for wind, breath or gesture: all are trained mostly on piano or general MIDI. The December 12 doc already covers Notochord, ReaLJam, Somax2, GrooVAE, RAVE, BRAVE and Magenta RealTime; this table adds what is new or newly relevant.

| Model | Size | What it does | Weights and license | What it means for MTILT |
| --- | --- | --- | --- | --- |
| [jam\_bot](https://nime.org/proceedings/2026/nime2026_73.pdf) (MIT Media Lab, NIME 2026) | 416M (also tested at 170M) | Call and response with Jordan Rudess, free tempo, velocity included | Built on the Anticipatory Music Transformer (Apache 2.0) | The closest precedent: fine-tuned on about 3.5 hours of one player's calls and responses, marked with a foot switch. 10 ms per token on an M3 Max with ggml and Metal |
| [Anticipatory Music Transformer](https://crfm.stanford.edu/2023/06/16/anticipatory-music-transformer.html) | 128M to 360M | Infilling and accompaniment, conditioned on fixed events | Apache 2.0 | The most proven base for "answer this" and "fill this gap" |
| [MIDI-RWKV](https://arxiv.org/html/2506.13001) | 35M | Fills in selected bars across tracks, with density and polyphony controls | Code and weights released | Small enough for an iPad. Personalized in 4 minutes by tuning only its starting state, which beat LoRA in a listening test. About 10 s for 16 bars on a desktop CPU: not live yet |
| [Moonbeam](https://aim-qmul.github.io/moonbeam-midi-foundation-model) (Queen Mary) | Small and medium; sizes not stated on the page | General MIDI foundation model; fine-tuned for infilling with chord controls, continuation, classification | Apache 2.0, weights on Hugging Face | A base that encodes both absolute pitch and intervals, which suits a suite that thinks in chord functions |
| [Aria](https://github.com/EleutherAI/aria) (EleutherAI) | About 1B (Llama 3.2 1B layout) | Continues expressive piano playing; separate embedding model | Apache 2.0; runs in MLX on Apple Silicon, live demo with a Disklavier | A capable teacher for distillation and a source of "how this playing feels" embeddings; piano only |
| [MIDI-LLM](https://arxiv.org/html/2511.03942v1) (NeurIPS 2025) | 1.47B (Llama 3.2 1B plus 55K MIDI tokens) | Text prompt to MIDI | Weights released; licence not stated in the paper | Shows how a general language model is given a musical vocabulary. Its job (text to music) is the one MTILT should avoid |
| [LK\_Jam](https://arxiv.org/html/2606.21018v1) (2026 report) | Small GRU; size not stated | Trading fours: answers completed phrases, with role and phrase-position flags | A JUCE plugin through RTNeural | A design sketch close to Answer; no evaluation yet |

Two surveys frame the field. [A Design Space for Live Music Agents](https://arxiv.org/html/2602.05064v1) (February 2026) found that turn-taking systems are rare (about 5%), that most agents react rather than propose, and that few handle mistakes or tempo changes. [Real-Time Language Model Jamming](https://arxiv.org/html/2606.11886v1) (June 2026) measured that responsiveness and musical quality rise and fall together, so latency is part of the music, not a technical detail.

## Which starting point: distill, fine-tune or train from scratch

The recommendation is to distill, but from a music model rather than a language model: use an open symbolic model as a teacher on the Mac, and train a small student with the suite's own vocabulary that runs anywhere, then adapts to you.

### Why not a broad language model

An open-weights language model (Llama, Qwen, Gemma and their kind) knows a lot about words about music and very little about playing it. MIDI-LLM shows what it takes to bridge that: about 3 billion tokens of continued training to teach a 1B model a note vocabulary, and the result answers text prompts. Distilling such a model would carry over its strength, language, which is the part MTILT wants to keep out of the main loop. Its size (1 to 8 billion parameters) is also the wrong scale for an AUv3 that shares an iPad with a synth.

A language model still has a modest place beside MTILT: turning a take and its choices into a plain sentence ("you kept the open voicings and skipped the busier comping") when someone asks why. Apple's on-device Foundation Models framework can do that offline, without shipping a model.

### The three routes compared

| Route | What it means | Strengths | Weaknesses |
| --- | --- | --- | --- |
| A. Fine-tune an open music model as is | Take the Anticipatory Music Transformer (170M to 416M) and fine-tune it on your takes, as jam\_bot did | Proven: jam\_bot reached natural call and response from 3.5 hours of one player | Too large for iPad and Pi in real time; piano-shaped vocabulary, no breath or gesture lanes |
| B. Distill a teacher into a small student | Run a large open model (AMT, Aria or Moonbeam) on the Mac to produce answers; train a 10M to 50M student on them plus real takes | Keeps much of the teacher's musical sense at a fraction of the size; the student's vocabulary can be the suite's own | Two models to maintain; the student inherits the teacher's piano habits unless your takes outweigh them |
| C. Train a small model from scratch | A 10M to 50M model trained on open corpora plus the suite's own generators (GloriArp, proggen, harmonize, Serpe) | Fully specialized; nothing borrowed; the vocabulary fits breath, gesture and cyclic rhythm | Needs more data to sound musical; slower start |

### The hybrid this plan proposes

1. **A teacher on the Mac, offline.** Fine-tune AMT (Apache 2.0) on your takes, as jam\_bot did, and use it to answer takes in a Mac-only test bench. It is the yardstick and the source of answers to learn from.
2. **A student with the suite's vocabulary.** A small model (start near 20M parameters) whose events include what the suite cares about and piano models drop: microtiming relative to a pulse, breath and bite curves, chord function rather than only pitch, role (who is playing: you or the model), phrase position, and the piece that produced the event.
3. **Taught three ways at once.** Real takes (the most valuable, and the scarcest), answers from the teacher (plentiful, shaped by your fine-tuning), and material from the suite's rule-based generators (cheap, varied, and already in your harmonic language). This last one is distillation from the suite itself.
4. **Adapted to you, in small layers.** The student's core stays fixed; what changes per musicker, per idea or per mood is a small layer on top. MIDI-RWKV's state tuning (about 294 thousand numbers, 4 minutes on a desktop) and LoRA adapters are the two candidates. Each profile in the choice record becomes one such layer, so a stepwise session and a falling-fifths session never average each other out.

The rule from the December 12 doc still holds: the model proposes a distribution, and the suite's seeded sampler draws from it, so answers stay reproducible and can be explained.

## Running it offline, on every platform

Train on the Mac in PyTorch, then ship one small student in three forms: Core AI for the Swift and Apple builds, ONNX or RTNeural for the DPF plugins on Mac, Linux, Windows and the Pi, and a web build for the browser apps. Everything runs offline.

| Runtime | Where it fits | What we know as of December 2026 |
| --- | --- | --- |
| [Core AI](https://developer.apple.com/core-ai/) | iPad and Mac apps and AUv3s | Apple's new bring-your-own-model framework, introduced at WWDC 2026 with iOS 27. Models are exported from PyTorch (`coreai-torch`), compressed with `coreai-optimization`, and run entirely on device. No on-device training is documented |
| Core ML | Same, older path | Still supported in iOS 27 with no announced deprecation, per a [secondary comparison](https://andrew.ooo/answers/apple-core-ai-vs-foundation-models-vs-mlx-ios-27-framework-june-2026/). A safe fallback if Core AI's AUv3 story turns out awkward |
| MLX | Training and testing on the Mac | Apple's open array framework; Aria already runs in it. Good for fine-tuning and LoRA on a Mac with no GPU server. Not an app runtime, and there is no documented export from MLX to Core AI |
| ONNX Runtime | DPF plugins, the Pi, the browser (its web build) | Used on an iPhone 16 Pro by [TinyMusician](https://arxiv.org/html/2509.00914v1) and by jam\_bot on CPU. The portable choice |
| [RTNeural](https://ccrma.stanford.edu/~jatin/rtneural) and [anira](https://anira-project.github.io/anira/about.html) | Inside C++ plugins, with inference kept off the audio thread | Fit small recurrent and convolutional models (a GRU student). LK\_Jam uses RTNeural in a JUCE plugin |
| ggml | Mac and Linux, larger models | jam\_bot's choice: 10 ms per token for a 170M model on an M3 Max with Metal, 33 ms on a desktop CPU |

Size and speed budget for the student:

- **Size:** about 20M parameters, which is roughly 20 MB at 8-bit precision. That is small enough to sit inside an AUv3 beside Vane without tripping iPad memory limits (an estimate, not yet measured).
- **Speed:** a few milliseconds per event on an iPad, so a whole bar of answer is ready within one beat. Notochord already does about 3 ms per sampled event on a 2017 laptop.
- **Threading:** the suite's rule holds. Nothing generates on the audio thread; the model decides off-thread and hands the kernel already-decided notes, committed a beat or two ahead as ReaLJam does.

One gap no runtime closes: none of the documented paths trains comfortably on an iPad. Learning runs on the Mac, and adapted layers travel to the iPad and the Pi through the shared library, which matches decision 6 of December 13 (the Pi plays, the Mac learns).

## How takes and the library become training data

The unit the model learns from is an exchange: a call, an answer, the context around them, and what you did about the answer. The take format already holds the first three; the choice record holds the fourth.

### Where exchanges come from

| Source | What it gives | Strength as a lesson |
| --- | --- | --- |
| GloriArp Answer and Tap to play sessions | Your line, the chords it chose, your holds, skips and returns | Strongest: a real exchange with your verdict attached |
| Self-dialogues, recorded on purpose | You play a call, then answer it yourself; a footswitch marks which is which | Strong. This is exactly how jam\_bot's 3.5 hours were made, and it needs no model yet |
| RND takes | The device's own phrases, which voices you muted, which seeds you kept | Good for "what you keep from a machine's proposal"; the mutes say which part you meant |
| Vane and Frankensax takes | Breath, bite and notes together, often over a backdrop | The only source of breath-shaped phrasing; private waveguide models are not needed, only the MIDI and breath lanes |
| Twirl, DrawnQurve, Serpe takes | Gestures with `you: 1` marking what you did versus what the loops did | Teaches gesture as input, and the you-or-it distinction directly |
| Take Player ratings and tags | A rating, tags, a note | Useful context, weak as a vote: the library keeps things you didn't love |
| Suite generators (GloriArp, proggen, harmonize, Serpe) | Unlimited material in your harmonic and rhythmic language | Plentiful but borrowed: it teaches the student the suite's rules, not your taste |
| Open corpora (piano, jazz solos, general MIDI) | Broad musical grounding | Background only; licences to be checked per corpus before use |

### The pipeline

1. **Index.** A library reader lists `mtilt-take` items and choice logs. It never copies take folders; it reads them where they are, which keeps the dataset small even when takes are offloaded to an external drive or iCloud.
2. **Pair.** Each take is cut into exchanges using what it already marks: role (`you: 1`, footswitch), phrase ends from breath, and the moments a choice was recorded.
3. **Translate.** Each exchange becomes events in the student's vocabulary, with the take's id attached to every example.
4. **Weigh.** Each example gets the weight of its signal: a return counts more than a hold, a library save counts least, as `choice.ts` already does.
5. **Train or adapt.** On the Mac: the core student occasionally, the personal layers often (minutes each).
6. **Publish.** Adapted layers are saved to the library as items like any other, so the iPad and the Pi pick them up.

### Consent, privacy and storage

- **Withdrawal by design.** Because every example carries its take's id, any take can be withdrawn and the layers rebuilt without it. A personal layer that takes minutes to train makes this cheap.
- **Local-only, redefined.** The line that matters is not "this device" but "no server that isn't yours". Training on takes that sit in your iCloud library is fine under that rule; sending them to a cloud training service is not.
- **Other musickers.** If anyone else plays into the suite, their takes need a consent mark before they can teach a shared model. The take format has no such field yet.
- **Size.** Symbolic training data is small: a hundred hours of MIDI and breath is well under a gigabyte. The WAV and video lanes are what grow, and the model does not need them to learn notes, so they can live on whatever drive you choose.

## Phases, and what each one has to show

Six phases, each ending on something you can play, and each with a gate that says whether to go on. Every comparison is heard by you, blind where possible, on the same takes and seeds; nothing here is judged by a metric alone.

1. **Collect exchanges (starts now, no model needed).** Merge the take work, finish the Take Player's ratings and tags, and record self-dialogues with a footswitch: call, then your own answer. Keep using GloriArp's Answer and Tap to play.
   - Gate: about three hours of exchanges (jam\_bot's order of magnitude), and a reader that turns real takes into paired exchanges.
2. **A teacher on the Mac bench.** Fine-tune the Anticipatory Music Transformer on those exchanges and let it answer takes in a Mac-only test page.
   - Gate: in blind trials, you prefer its answers to GloriArp's search-plus-taste answers often enough to justify the work. If not, the baseline is the product, and that is a fine result.
3. **A student with the suite's vocabulary.** Define the event vocabulary (microtiming, breath, chord function, role, phrase position, piece), then train a model near 20M parameters from the teacher's answers, the suite's generators and your takes.
   - Gate: a few milliseconds per event on an iPad and a Pi 5 (measured, not estimated), and answers you can't reliably tell apart from the teacher's.
4. **Personal layers.** Adapt the student per idea or mood with state tuning or LoRA, one layer per profile in the choice record, rebuilt on the Mac in minutes.
   - Gate: switching profiles changes the answers in ways you can hear and name, and withdrawing a take rebuilds without it.
5. **Into the pieces.** First as a new source in GloriArp's Answer, then as "answer this take" in the Take Player, then as a backdrop partner for Vane and Frankensax takes and for the RND.
   - Gate: you reach for it in a session without being asked to test it.
6. **Beyond notes.** Breath and gesture as steering input (a swell asks for more, a held breath asks for space), and later, if it earns its place, sound as context from Vane, Frankensax or Cushion.
   - Gate: decided when phase 5 has been lived with.

Phases 1 and 2 need no new hardware and no GPU server: the Mac you build on is enough. A rented GPU for a day becomes worth it only if training the student in phase 3 takes longer than an evening on the Mac.

## Open questions and what is not known

Nothing in this plan has been built, run or heard yet; every size and speed for the student is an estimate from the sources below.

- **Is a model better than the baseline at all?** GloriArp's search-plus-taste answers have not been compared with any trained model. Phase 2 exists to find out, and "no" is an acceptable answer.
- **How many hours are enough?** jam\_bot used about 3.5 hours for one player on piano. Breath-led wind phrasing may need more, or less; nobody has measured it.
- **Which teacher?** AMT is the proven one for call and response; Aria is stronger on expressive piano and already runs in MLX; Moonbeam encodes intervals. A one-day bake-off in phase 2 would settle it.
- **Core AI inside an AUv3.** Apple documents Core AI for apps; whether it loads comfortably in an audio unit extension's memory budget is untested.
- **A rented GPU and the local-only rule.** If phase 3 needs more than the Mac, a rented GPU means takes leave your machines. Options: train the student only on teacher answers and generator material there, and keep your takes for the personal layers on the Mac.
- **Licences of open corpora.** Each must be checked before any of it is used, and the student's licence follows from that. The suite's CC0 default may not be possible for the student's weights.
- **Other musickers' takes.** The take format needs a consent field before anyone else's playing can teach a shared model.
- **Explaining an answer.** The plan proposes showing what the model weighed (the runner-up, the bars it drew on) and, on request, a sentence from Apple's on-device language model. Whether that sentence helps or distracts in a session is a question for you to answer by playing.

## Sources

Pages opened on 2026-12-14 for this plan. Suite facts come from `mtilt-suite` main (`8dbc2d5`): SMALL\_LOCAL\_MODEL, LIBRARY\_SPEC §8, `packages/learner/src/choice.ts`, handoff/STATE\_OF\_PLAY; and from MTILTprep's README.

- [jam\_bot, NIME 2026 paper](https://nime.org/proceedings/2026/nime2026_73.pdf)
- [Anticipatory Music Transformer](https://crfm.stanford.edu/2023/06/16/anticipatory-music-transformer.html)
- [MIDI-RWKV](https://arxiv.org/html/2506.13001)
- [Moonbeam](https://aim-qmul.github.io/moonbeam-midi-foundation-model)
- [Aria](https://github.com/EleutherAI/aria)
- [MIDI-LLM](https://arxiv.org/html/2511.03942v1)
- [LK\_Jam](https://arxiv.org/html/2606.21018v1)
- [A Design Space for Live Music Agents](https://arxiv.org/html/2602.05064v1)
- [Real-Time Language Model Jamming](https://arxiv.org/html/2606.11886v1)
- [TinyMusician](https://arxiv.org/html/2509.00914v1)
- [Core AI](https://developer.apple.com/core-ai/)
- [Core AI, Foundation Models and MLX compared](https://andrew.ooo/answers/apple-core-ai-vs-foundation-models-vs-mlx-ios-27-framework-june-2026/) (secondary source)
- [RTNeural](https://ccrma.stanford.edu/~jatin/rtneural) and [anira](https://anira-project.github.io/anira/about.html)
