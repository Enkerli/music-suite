# Consort: trad tunes in their own modes

*Late-1980s and 1990s Irish trad (and Québec's NeoTrad beside it) as a direction for Consort, and the first
pieces built from it: a **modal trad** harmonic language and a **double tonic** chord colour. Started
2026-12-09.*

## The direction

Two strands of the period, both close to what Consort already does with the turlutte:

- **The atmospheric one** (Clannad from the early 1980s, Enya, Moya Brennan): sung airs over held harmony,
  one voice layered into a choir, slow changes, a lot of air around the notes.
- **The band one** (the Bothy Band and Planxty before it; Altan, Dé Dannan, Lúnasa, Donal Lunny, Capercaillie;
  Mouth Music for puirt à beul, the Gaelic cousin of turlutte; La Bottine Souriante and Les Charbonniers de
  l'enfer on the Québec side): session tunes in sets, accompaniment that avoids the third and pushes the
  changes ahead of the beat, heterophony before harmony.

What that asks of Consort's layers, built or not yet:

| Layer | What | Built |
|---|---|---|
| Harmony | **Modal trad**: the mode read from the notes, that mode's triads | yes |
| Harmony | **Double tonic**: a held chord trades bars with the chord a whole step below | yes |
| Harmony | Open chords (fifths, sus) for gapped tunes; a pedal bass under moving chords | not yet |
| Section | Pad (held vowels in sus or add9 voicings), drone (tonic and fifth), regulator stabs | not yet |
| Texture | Heterophony: parts double the tune with their own ornaments and timing | not yet |
| Feel | Slow-air rubato; cuts, rolls and slides | not yet |
| Profiles | Session set, Misty choir, NeoTrad turlutte; *Trad reel for saxes* now uses the modal language | in part |

## What the corpus says

Counts from a local ABC corpus of 13,398 tunes (reels, strathspeys, jigs, hornpipes, airs), measured on
Alex's machine; no tune leaves it. Each tune's last note taken as its tonic, on the 8,027 where it is the
tonic of the K: header too (2,433 tunes with several voices and 161 with key changes left out):

| Mode, read from the notes | Share |
|---|---|
| Ionian (major) | 73.5% |
| Major with no 7th (gapped) | 6.0% |
| Aeolian | 5.3% |
| Mixed (both forms of the 3rd or the 7th) | 5.0% |
| Minor with no 6th | 3.8% |
| Dorian | 2.9% |
| Mixolydian | 2.8% |
| Harmonic minor | 0.7% |

- About **15% are modal** by their notes, where the headers say Dorian or Mixolydian for 2.4%: transcribers
  often write a Mixolydian tune in major with naturals, or a Dorian one in minor. So the mode is read from the
  notes, never the key signature.
- Another 11% are gapped or mixed, and suit chords that leave the uncertain degree open.
- A bar counts for the major chord a whole step below when it fits that chord better than the tonic's; a tune
  is **double-tonic** with 30% of its bars there and four switches or more. That is 57% of Dorian tunes, 35% of
  Mixolydian, 28% of minor tunes with no 6th, 18% of Aeolian. In those modes the move is the norm, not a spice.

## Modal trad (`style: "modal"` in `packages/harmonize`)

- **The mode** (`estimateMode`): the tonic is the last note when it is among the three pitch classes that
  sound longest (the last note counted four times), else the given key's tonic. Then the 3rd, 6th and 7th
  above it: a form counts when it sounds at least twice as long as the other. Seven results: Ionian,
  Mixolydian, major with an open 7th, Dorian, Aeolian, minor with an open 6th, minor with a raised 7th.
- **The chords**: major and minor triads (and sus4) whose notes are all in that mode, so a Mixolydian tune
  gets ♭VII and no V or V7, a Dorian one IV major and no V. The mode's triads are offered even where the
  corpus (pop and jazz) has no numbers for them. Made-up progressions, with no melody to read, take both
  forms of the uncertain degree (major: V and ♭VII; minor: iv and IV).
- **The taste**: sevenths and extensions cost a lot, the corpus's habits little, roots by a step as little as
  by a fifth, and two major triads a step apart (I–♭VII) are sought a little.
- **The page** names the mode it read ("in D mixolydian (read from its notes)"). An ABC tune opened with no
  profile now starts in this language.

On 400 corpus tunes, against the functional language (counts only):

| Mode read | Tunes | ♭VII in the chords | A V with the leading tone, modal / functional | Sevenths, modal / functional | Chords per bar, modal / functional |
|---|---|---|---|---|---|
| Ionian | 255 | 1% | 65% / 87% | 0% / 46% | 0.72 / 1.31 |
| Major, open 7th | 45 | 36% | 36% / 71% | 0% / 42% | 0.73 / 1.28 |
| Aeolian | 38 | 18% | 0% / 0% | 0% / 59% | 0.58 / 1.34 |
| Mixolydian | 26 | 73% | 0% / 27% | 0% / 55% | 0.64 / 1.21 |
| Minor, open 6th | 21 | 24% | 0% / 0% | 0% / 62% | 0.60 / 1.33 |
| Dorian | 13 | 54% | 0% / 15% | 0% / 85% | 0.56 / 1.28 |

The modal reading moved the tonic or the mode from the header's in 113 of the 400 tunes: where it was right,
by ear, is the open question.

## Double tonic (a chord colour, step 1)

A held major or minor chord (not a dominant) trades bars with the major chord a whole step below, bar by
bar, wherever the melody sits better on it: D D D D under a Mixolydian tune becomes D C D C, Em Em under a
Dorian one Em D. A note on a beat (or a beat long) a half step from the lower chord's notes keeps that bar
out, so a major tune's leading tone keeps ♭VII away; quick passing notes don't count. With no melody, every
other bar. The **Session** mix sets it fully, with a little alternation.

On chords from the modal language it rarely has anything left to do (those chords already move to ♭VII where
the melody does). On functional chords for the same 400 tunes it changed 8–19% of the modal ones; its place
is the bars as typed, and the held chords of the other languages.

## Next

- Listen: the modes read on tunes Alex knows, and whether 0.6–0.7 chords a bar is the right pace for reels.
- Open chords and a pedal bass; the pad, drone and regulator roles; heterophony.
- The three profiles, once the roles exist.
