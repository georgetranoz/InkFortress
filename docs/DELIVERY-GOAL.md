# InkFortress author lifecycle goal

Deliver one coherent working application that takes an author from a book idea to a drafted and revised manuscript, publication files, expert-assisted launch preparation, and a purchasable digital book with verified fulfilment.

## Preserve and extend

The existing Plan, Plot, Write and Edit modules, topic-based story store, live wiki references, quick-reference editor, corkboard, sprint timer and manuscript editing surface remain the backbone. Add capabilities around them. Maintain continuity of existing project data.

## Connected acceptance journey

1. Create an account and a blank book. Save its premise, audience, genre and author identity. Reopen the same book without losing data.
2. Create characters, locations, artefacts, plot threads and research. Attach these records to storyboard beats, create chapters and scenes, and move from a beat directly into its draft.
3. Draft manually or request a contextual expert proposal. Review a proposal before accepting it. Keep recoverable versions of author text. Preserve references and editing flow across the original modules.
4. Reorder and revise the manuscript; record and resolve notes. Compile current chapter order and live entity names into publication files. Export and restore a portable project backup.
5. Work with editorial, continuity, publishing, publicity, launch and marketing experts. Save and edit their outputs; manage dated launch tasks against the same book.
6. Configure a book product using a frozen publication artefact. Verify prices on the server, grant delivery only after verified payment (or explicit free distribution), and keep orders and fulfilment connected to that snapshot.

## Delivery controls

- Parent owns contracts, critical path, integration, verification and final Git delivery. Subagents work in explicitly owned files.
- Commit at meaningful, verified milestones, never after isolated cosmetic changes.
- Reuse compatible existing integration configuration. Never expose secrets in client code, Git, logs or documentation. Do not overwrite the different private webapp's state schemas.
- Missing credentials are a genuine external verification limit. Unconfigured AI/payment integrations must be explicit and cannot claim fabricated success.
- Commit and push the completed work to `feat/complete-author-journey`. Do not deploy, trigger deployment, or publish the application.

## Milestones

1. Integrated authoring, durable storage, expert, publication and commerce milestone.
2. Verification refinements and final handover.
3. Production security, failure-state handling, recovery tooling and conditional provider verification.

## Baseline

Built from `d7458d6` (development setup), which contains the authoring application from `1db86c2`. `main` at `7f9a21d` was README-only. Source review also established that the separate private webapp has incompatible existing state schemas; its source and credentials are not copied into this public repository.
