# Consort: Listen and choose (prototype)

The first minute of Option A from the redesign proposal of 2026-12-11 ("Consort redesign: three options
for experimentation and discovery"). It exists to be tested with people, not shipped as is.

## The idea

Consort becomes an ear test. It plays your tune arranged, then two versions that differ in one way only.
You keep the one you prefer, and a small "ear" moves. Each choice names the workbench control it stands
for, so settings arrive as names for things you already heard, not as prerequisites.

## How to run it

```
cd apps/arranger
npx vite              # then open /listen.html beside the workbench
npm run build:listen  # writes dist/listen/ (the workbench's own build is unchanged)
```

## What's in it

| File | What it does |
|---|---|
| `src/listen/ear.js` | The logic, pure: the ear, the six questions, pairs from the real engine, choosing, forgetting, the words. |
| `src/listen/player.js` | One player; switching versions while one plays carries on at the same spot (a fair A/B). |
| `src/listen/ListenAndChoose.jsx` | The page: your tune, yours so far and the path of picks, the pair, your ear, keep this one. |
| `src/listen/listen.css` | Narrow first (390 px and the plugin window), the pair side by side from 700 px, your ear beside it from 1100 px. |
| `src/listen/ear.test.js`, `listen.test.jsx` | The logic on the real engine, and the page rendered at 390, 480, 820 and 1440 px. |

## The six questions

Tension, independence, smoothness, space and holds (the Texture layer), and the ensemble (the Section
layer). Each pair sets one of them two ways and leaves the rest as your ear has it. A question this tune
gives no room to (both sides would sound alike, under one moment in eight changed) is skipped: a choir on
Ode to Joy, for instance, sings chord notes at any tension. Choosing another ensemble opens those
questions again.

## What it leaves out, on purpose

- Its ear is its own: it doesn't read or teach the workbench's tastes, and the workbench doesn't receive
  your ear yet. Carrying it over (as a profile) is the next step if the test goes well.
- Tunes need their own chord symbols. Suggesting chords for a bare melody is the workbench's job today.
- No editing, no score, no files. The Tweak table shows the settings; the workbench is one link away.

## What to measure when testing it

Time to first sound; time to first deliberate choice; how many pairs people hear before keeping one;
whether they can get back to a version they liked (the path of picks); a Single Ease Question after each
task; and what they think each choice changed, in their own words.
