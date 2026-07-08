# InkFortress

The only tool an author needs: Plan, Plot, Write, and Edit in one fluid,
zero-reload workspace. No spreadsheets, no wiki tabs, no context switching —
the Story Bible lives one keystroke away from the manuscript.

## Run it

No build step, no dependencies. Serve the repo root with any static server:

```sh
npx http-server -p 8080        # or: python3 -m http.server 8080
# open http://localhost:8080
```

Your project autosaves to the browser's localStorage.

## The four rooms of the fortress

- **Plan** — the Story Bible: a wiki of Characters, Locations, and
  Artifacts with summaries, bios, and traits. Every entry is a globally
  referenceable object.
- **Plot** — a drag-and-drop corkboard of story beats in act lanes, plus a
  timeline visualizer over the same data. Beats link to Story Bible
  entities and scenes.
- **Write** — a distraction-free drafting engine. Type `@` to drop any
  entity into the prose as a live reference chip: hover for a tooltip,
  click to open the Quick-Ref side panel and edit the entity *without
  leaving the draft*. Sprint timers and a daily word-goal meter live in
  the toolbar; Focus mode (F9) fades the shell away.
- **Edit** — structural editing: drag scenes in the left pane to reorder
  the manuscript instantly, set per-scene status, and track developmental
  notes in revision mode.

Keyboard: `1–4` switch modules · `F9` focus mode · `Esc` closes panels ·
`@` in the manuscript summons the Story Bible.

## Architecture

Zero-dependency ES-module SPA. All four modules stay mounted; navigation
toggles visibility, so nothing is ever torn down — caret, scroll, undo,
and timers survive every switch. One reactive store
(`src/state/store.js`) is the single source of truth; smart-reference
chips re-label themselves the instant an entity is renamed anywhere.
Details and the sync rules live in
[`author_wow_experience_log.md`](author_wow_experience_log.md).

## Verify

A closed-loop Playwright audit simulates a high-speed writing session
(create character → 500-word draft with `@`-mentions → edit the bio
mid-draft → drag-reorder scenes) and fails on any reload, lost caret,
stale state, or slow module switch:

```sh
node verify/ux_audit.mjs
```
