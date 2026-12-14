# Notes for Claude Code

Start with `docs/handoff/STATE_OF_PLAY.md`: where each workstream stands,
which branches hold unmerged work, known issues, and the next steps.

Briefs ready to work from:

- `docs/handoff/BRIEF_TAKE_ZIP.md`: sharing a take as a .zip.
- `docs/handoff/BRIEF_LIBRARY_READS.md`: suite library reads and iPad troubleshooting.
- `docs/handoff/BRIEF_GROUP_TAKES.md`: group takes across tracks, first slice
  (design in `docs/handoff/GROUP_TAKES.md`).

Ideas not yet planned: `docs/BACKLOG.md` (status rows in `docs/STATUS.md` §4).

House rules:

- Atomic commits. Push working branches freely. No PR or merge unless Alex asks.
- Anything Alex runs comes as paste-ready Mac Terminal steps, with the folder
  (`/Users/alex/Documents/Coding/mtilt-suite`) and the branch spelled out.
- Mac builds are Apple Silicon only; ship standalone apps beside plugins.
- Say "musicker" for anyone taking part in music.
- Builds rewrite `plugins/*/WebUI/index.html`; restore them before `git switch`.

Older context: `HANDOFF.md` (July 2026), `BUILD.md`, `CONVENTIONS.md`.
