# Twirl's own tunes: where they come from, and why they're free to use

`twirl-tunes.abc` holds the tunes the Tunes tab lists until a tune book is
opened: public-domain melodies from many places, for the Music box (which
plays a tune's first 16 bars). `tools/twirl-tunes.mjs` copies the file into
`index.html`.

**The abc in this folder is CC0-1.0, like the rest of the repo.** Each tune
comes in one of two ways:

- **From the Mutopia Project**, whose editions are marked CC0-1.0 in their own
  LilyPond files. The melody line was converted from LilyPond to abc
  (Mutopia's `ftp/Traditional` folder at commit `af5f362f`); harmony,
  accompaniment and words were left out.
- **Written for Twirl** from a melody that is in the public domain (a folk
  tune, or a song whose writer died long ago), as plain notes, without copying
  anyone's transcription. Some were checked by ear against other
  transcriptions, never copied from them.

A tune goes in only when both the melody and the abc are free. Collections
that are free to read but not to reuse (research corpora with
non-commercial terms, session-tune databases with their own licence terms,
editions whose status is unclear) were left out, even where the tune itself
is old.

## The tunes

| Tune | From | Why the tune is free | Where the abc comes from |
|---|---|---|---|
| **Echigo Jishi** (越後獅子) | Japan | Traditional; printed in Nagai and Obata, *Seiyo gakufu Nihon zokkyokushu* (*A Collection of Japanese Popular Music*), Miki Shoten, Osaka, 1895 | Mutopia-2014/07/27-1986 (katakana edition, koto part), CC0-1.0 |
| **Riukiu-Bushi** (Ryukyu-bushi) | Japan (Okinawa) | Traditional; same 1895 collection | Mutopia-2014/07/27-1965 (shamisen part), CC0-1.0 |
| **Sakura Sakura** (さくら さくら) | Japan | Traditional (Edo period) | Written for Twirl |
| **Arirang** (아리랑) | Korea | Traditional | Written for Twirl; checked against another transcription |
| **Mo Li Hua (opening)** (茉莉花) | China (Jiangsu) | Traditional (18th century or earlier) | Written for Twirl: the first four phrases only, the part known for sure |
| **Sarali varisai 1** (சரளி வரிசை) | India (Carnatic) | The first of the beginners' exercises attributed to Purandara Dasa (16th century) | Written for Twirl, in raga Mayamalavagowla on C |
| **Korobeiniki** (Коробейники) | Russia | Folk melody to Nekrasov's poem (1861) | Written for Twirl |
| **Kalinka** (Калинка) | Russia | Song by Ivan Larionov (1830–1889), written 1860 | Written for Twirl; checked against another transcription |
| **Shchedryk** (Щедрик) | Ukraine | Folk carol; Mykola Leontovych's setting (1916) uses its four-note figure; Leontovych died in 1921 | Written for Twirl: the four-note figure only |
| **The Water of Tyne** | England (Northumberland) | Traditional; *English County Songs* (1893), arr. J. A. Fuller Maitland | Mutopia-2006/12/21-889, CC0-1.0 |
| **Oats and Beans** | England | Traditional; *English County Songs* (1893), arr. Lucy Broadwood | Mutopia-2006/12/21-888, CC0-1.0 |
| **Red Apple Rag** | USA | Traditional old-time fiddle tune | Mutopia-2012/12/23-529 ("transcribed by ear"), CC0-1.0 |
| **Tryggare kan ingen vara** | Sweden | Swedish folk melody, arr. Oskar Ahnfelt (1813–1882) | Mutopia-2008/02/19-1299 (soprano line), CC0-1.0 |
| **Aamulla varhain** | Finland | Finnish folk song | Mutopia-2007/08/07-1020, CC0-1.0 |
| **Taivas on sininen ja valkoinen** | Finland | Finnish folk song | Mutopia-2007/08/07-1019, CC0-1.0 |

## Left out, for now

- **Mutopia's Swedish dances** (*Traditioner af Swenska Folk-Dansar*): their
  editions are CC BY 4.0, which asks for credit; this folder stays CC0.
- **Tunes whose writer or rights are disputed**, such as Rasa Sayange or
  Bahay Kubo, and tunes with no free abc found yet.
- **Gaps to fill next**: Africa, the Middle East, Latin America, Oceania, and
  Indigenous musics (whose old printed collections often raise questions of
  consent as well as copyright).

## Adding a tune

1. Check both the melody (traditional, or its writer died long enough ago)
   and the abc (CC0 or public domain, or written fresh).
2. Add it to `twirl-tunes.abc` with `T:` (its own title, then others), `O:`
   (where it's from), `S:` (where the abc comes from), `M:`, `L:` and `K:`.
3. Add its row above (a test checks that every tune has one).
4. Run `node apps/twirl/tools/twirl-tunes.mjs`.
