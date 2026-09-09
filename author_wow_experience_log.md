> Historical baseline from the original four-module build. Current persistence, schema and verification are documented in `docs/ARCHITECTURE.md` and `docs/VERIFICATION.md`. Original audit timings below are not new measurements.

# InkFortress — Author "Wow" Experience Log

State-management architecture record for keeping the Story Bible and the
Manuscript perfectly synced in real time. Maintained alongside the code;
update this file whenever the sync model changes.

## 1. Friction map (discovery)

The repository started empty (README only), so the baseline "friction" was
the industry default we are replacing: plotting in spreadsheets, wiki tabs
for character bios, and a separate processor for drafting — every lookup a
context switch, every switch a hit to flow state. The build therefore
targets the three canonical friction points directly:

| Friction | InkFortress answer |
|---|---|
| Leaving the draft to check a character/plot detail | `@`-mention chips + Quick-Ref side panel over the live manuscript |
| Page reloads / view teardowns between tools | All four modules stay mounted; navigation only toggles `[hidden]` |
| Plot data and prose drifting apart | One store; beats/scenes/entities reference each other by id |

## 2. State architecture

```
┌────────────────────── store (src/state/store.js) ──────────────────────┐
│ meta      { title, dailyGoal, wordsToday, wordsTodayDate }              │
│ entities  id → { kind, name, summary, bio, traits[], color }            │
│ acts      [{ id, title }]                                               │
│ beats     id → { actId, order, title, summary, entityIds[], sceneId }   │
│ scenes    [ordered]  { id, title, status, contentHTML, wordCount,       │
│                        notes[] }                                        │
└─────────────────────────────────────────────────────────────────────────┘
        ▲ commit(topics, fn)                 │ emit('entities'|'beats'|
        │ (single mutation path)             ▼  'scenes'|'meta', payload)
   Plan · Plot · Write · Edit · Shell (Quick-Ref, goal rail, word count)
```

Rules that keep it honest:

1. **Single source of truth.** Every Character/Location/Artifact is one
   object in `state.entities`, referenced *by id* from beats, from
   manuscript chips (`<span class="iref" data-eid>`), and from both entity
   editors. Nothing copies a name; everything derives it at render time.
2. **One mutation path.** `store.commit(topics, fn, payload)` mutates and
   then emits. Subscribers are per-topic, so a bio keystroke never touches
   the corkboard, and a beat drag never touches the manuscript.
3. **Chips are atomic.** Smart-reference chips are `contenteditable=false`
   spans keyed by entity id. On any `entities` emission, `hydrateChips()`
   re-labels every chip in place — a rename in the Quick-Ref panel is
   visible in the draft on the same frame. Deleted entities degrade to
   plain text, never broken markup.
4. **Persistence is debounced (400 ms) to localStorage** under
   `inkfortress.project.v1`; the save indicator reflects dirty/saved/error.
   The UI never blocks on a save.

## 3. Flow-state protections (why the UI doesn't stutter)

- **No teardown navigation.** `switchModule()` toggles visibility on four
  permanently mounted sections. Caret, scroll, undo history, and sprint
  timers all survive module switches. Measured switch latency: ~50 ms.
- **Hidden modules defer renders.** Plan/Plot/Edit mark themselves dirty on
  store events while hidden and re-render once on show — a 500-word burst
  of typing costs zero DOM work outside the editor.
- **Echo suppression.** The Write module wraps its own store writes in a
  `suppressSceneEvent` flag so its persistence loop never re-renders the
  editor it just read from. Plot/Edit skip re-renders while the user is
  typing in one of their own inputs (the input already reflects the store).
- **Caret custody.** The editor snapshots its selection on blur/keyup —
  never inside an atomic chip (audit-caught bug: an in-chip anchor swallows
  subsequent typing). Closing the Quick-Ref panel restores the exact range,
  falling back to end-of-manuscript if the range was detached.
- **Focus mode** fades the shell to near-zero opacity (hover to recall);
  sprints auto-engage it.

## 4. Closed-loop UX audit (verify/ux_audit.mjs)

Autonomous Playwright session: create a character in Plan → draft 500
words in Write → `@`-mention the character → edit bio + rename via
Quick-Ref with the manuscript live → drag-reorder scenes in Edit →
assert zero reloads and persisted state.

Fail conditions: any page reload, lost manuscript focus after the panel
round-trip, stale entity labels anywhere, module switch > 250 ms.

| Run | Result | Notes |
|---|---|---|
| 1 | ✗ 13/14 | Caret snapshot anchored inside a `contenteditable=false` chip after chip-click; restored typing was swallowed. Patched `snapshotCaret` to refuse in-chip anchors and gave `restoreCaret` an end-of-manuscript fallback. |
| 2 | ✓ 14/14 | Module switch 51 ms; +501 words tracked; rename relabeled chips live; drag-reorder propagated to Write instantly; zero reloads; state persisted. |

Re-run with `node verify/ux_audit.mjs` after any change to the store,
the Write module, or the Quick-Ref panel.

## 5. Editor dependency decision (stop-control)

The brief requires a halt before adopting a heavy rich-text dependency
(ProseMirror/Quill). **Resolution: none adopted.** The manuscript is a
native `contenteditable` surface with plain-paragraph HTML plus atomic
chip spans — the entire app ships zero runtime dependencies and no build
step. If future needs (collaborative cursors, tracked-changes diffing at
the character level) outgrow this, that adoption still requires explicit
architectural approval, and the chip schema (`data-eid` spans) was chosen
to map cleanly onto a ProseMirror inline-node spec if that day comes.
