# Brief: suite library reads, and troubleshooting on the iPad

For a Claude Code session in `/Users/alex/Documents/Coding/mtilt-suite`.
Read STATE_OF_PLAY.md (same folder) first for the house rules.

## What happened

On Dec 13 Alex installed the five iPad apps from the library branches
(mtilt-suite `8a637ae`, midicurator-plugin `797c92c`, progression-studio
`de90b63`, Vane `20f22c1`; since rebased onto the new folder name). Alex kept
a take in Vane, then opened MIDIcurator's Suite library panel. The take
wasn't there.

That is expected with the code as it stands, for two reasons:

1. **MIDIcurator only reads GloriArp takes.**
   `apps/MIDIcurator/src/lib/suite-library.ts`, `suiteUse()`, accepts
   `kind: "clip"` only with `format: "learner-take"` (GloriArp's, with the
   MIDI inline as base64 in `payload.smf`). Vane's items are
   `format: "vane-take"`, and they carry only `payload.folder` (a path) and
   `payload.take`, not the MIDI.
2. **On the iPad, Vane's take files sit in Vane's own sandbox**
   (`Documents/…/Vane/Takes`), not in the App Group. Even with the item in
   the shared library, another app can't open the folder it points to.

So the first test of the shared library has to use a GloriArp take.

## Where to work

| Repo | Branch |
|---|---|
| Enkerli/mtilt-suite | `claude/suite-library-native` (native library: `packages/library/native/`, MIDIcurator app code in `apps/MIDIcurator/`) |
| Enkerli/midicurator-plugin | `claude/suite-library-native` |
| Enkerli/Vane | `claude/suite-library-native` |
| Enkerli/progression-studio-plugin | `claude/suite-library-native` |
| Enkerli/enkerli-juce | `claude/suite-library-native` |

Alex's Terminal steps start you in a separate worktree
(`../mtilt-suite-library`) on a new branch `library/reads` off
`claude/suite-library-native`; check with `git status`. Clone the other repos
beside it as needed and use the same branch name there.

`claude/suite-library-native` in mtilt-suite is 115 commits behind main and
has conflicts with main in Twirl and GloriArp files. Don't merge main into it
as part of this work unless Alex asks; it's a separate step.

Note the take formats differ by branch: `take-player/play-kept-takes` defines
`mtilt-take` (LIBRARY_SPEC §8), while the library branches know `vane-take`
and `learner-take`. A reader should accept all three.

## Step 1: the first check (Alex, on the iPad)

1. Open GloriArp, play something, and keep a take.
2. Open MIDIcurator and its Suite library panel.
3. The GloriArp take should be listed. If it is, the App Group works and the
   rest is code (step 3). If it isn't, go to step 2.

## Step 2: troubleshooting (Alex's Mac, with the iPad connected by cable)

Give Alex these as paste-ready Mac Terminal steps, one block at a time, and
ask for the output.

Which devices and apps are installed:

```sh
xcrun devicectl list devices
# copy the iPad's Identifier, then:
IPAD=<identifier>
xcrun devicectl device info apps --device "$IPAD" | grep -i -E 'enkerli|gloriarp|midicurator|vane|progression|arranger'
```

Look for **duplicate installs**: the same piece under two bundle IDs (for
example an older `com.enkerli.*` build next to a newer one), or a build from
another team. Only one of each should be there. The expected IDs (team
B2623T4238): `com.enkerli.gloriarp` (+ `.auv3`), `com.enkerli.midicurator`
(+ `.midicuratorAUv3`), `com.enkerli.progressionstudio`
(+ `.progressionstudioAUv3`), `com.enkerli.Vane` (+ `.VaneAUv3`),
`com.enkerli.VaneFX` (+ `.VaneFXAUv3`), `com.enkerli.arranger` (+ `.auv3`).

The App Group in each build. On the build products Alex installed from
(Xcode's DerivedData, or the CI artifact folder):

```sh
for a in $(find ~/Library/Developer/Xcode/DerivedData -path '*iphoneos*' \( -name '*.app' -o -name '*.appex' \) -maxdepth 8 2>/dev/null | grep -i -E 'gloriarp|midicurator|vane|progression|arranger'); do
  echo "== $a"
  codesign -d --entitlements - --xml "$a" 2>/dev/null | plutil -p - | grep -A3 -E 'application-groups|team-identifier'
done
```

Every app **and** its AUv3 extension must list
`group.com.enkerli.mtilt`. One missing means that piece writes to its own
container. A CMake build made with `-DENKERLI_APP_GROUP=` (empty) leaves the
group out on purpose; check the cache (`grep ENKERLI_APP_GROUP build*/CMakeCache.txt`).

What's actually in the shared folder (needs a development build installed
from Xcode):

```sh
xcrun devicectl device info files --device "$IPAD" --domain-type appGroupDataContainer --domain-identifier group.com.enkerli.mtilt --subdirectory "Library/Application Support/MTILT/Library/items"
```

If the GloriArp item is there and MIDIcurator still doesn't list it, the
problem is in MIDIcurator's reading (its AUv3 or app not resolving the group
path, see `SuiteLibraryApple.mm`). If the item isn't there, GloriArp isn't
writing to the group.

Also worth knowing: since 2026-12-14 the iCloud mirror carries `localOnly`
items too (LIBRARY_SPEC §9), so a take's item reaches the other device; its
folder of files does not sync yet.

## Step 3: let MIDIcurator read Vane takes (when Alex says go)

Alex said "Not yet" to this on Dec 13, so ask before starting it.

1. **Vane writes the MIDI into its item.** In the Vane repo, where the keep
   writes the library item (search for `TakeKeeper` and `vane-take`), add
   `payload.smf`: `take.mid` as base64, the way GloriArp's `learner-take`
   does. Keep `payload.folder` for the sound.
2. **Or Vane keeps its take folder in the App Group** on the iPad, under the
   group container's `Takes/Vane/`, so other pieces can open the files. This
   is the bigger change and matches LIBRARY_SPEC §8 ("until the App Group
   holds them"). Item 1 is enough for MIDIcurator.
3. **MIDIcurator accepts more formats.** In `suite-library.ts`, `suiteUse()`
   returns `'take'` for `vane-take` and `mtilt-take` too, when the item
   carries `payload.smf`; otherwise list it greyed with the reason. Add tests
   beside the existing ones in `apps/MIDIcurator/src/lib/__tests__/`.
4. Same change in midicurator-plugin if it keeps its own copy of the reader.

## Acceptance checks

- On the iPad: a GloriArp take shows in MIDIcurator's Suite library panel.
- After step 3: a Vane take shows there too and opens as a clip.
- No duplicate installs left on the iPad (or Alex knows which to delete).
- `npx vitest run apps/MIDIcurator` passes.
- Alex gets paste-ready Mac Terminal steps for anything to run, with the
  folder and branch spelled out. Signing and installing to the iPad can go
  through Xcode on Alex's Mac.

## When done

Push the branches you changed (`library/reads` in each repo you touched), and tell Alex in a
few lines what was wrong and what changed.
