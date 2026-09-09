# Verification and handover

Historical first handover. The subsequent [production readiness record](PRODUCTION-READINESS.md) contains the current 34-test result and remaining gates.

Date: 9 September 2026. This record distinguishes executed checks from unexecuted or externally blocked checks.

## Executed regression checks

`npm test` passes 21 tests across the store, expert studio, publication exports and real HTTP/SQLite server.

Covered behaviours include:

- Legacy project migration, reference ID preservation, malformed import rejection, chapter reassignment, snapshot restoration and correct beat ordering.
- Renames/deletions across inactive and active scenes, decoded word counts, safe imported attributes and metadata roundtrips.
- Acknowledged serial saves, failure propagation, stale acknowledgement protection, corruption preservation and recovery backups.
- Hidden expert modules avoid manuscript work on every keystroke; untouched briefs are not saved; manual edits survive role changes; partial provider output is retained and labelled.
- EPUB/Word structure, complete scene inclusion, chapter order, current wiki names, escaped metadata, paragraph boundaries and safe emphasis.
- HTTP registration/login, account isolation, CSRF/origin checks, revision conflicts, private-file denial, recovery-code rotation and session revocation.
- Real SQLite persistence across server restarts.
- Explicitly unconfigured AI/payment states; provider transport/error handling with injected test fixtures.
- Immutable sale editions, free fulfilment, server-owned prices, verified Stripe session claims, signed/idempotent webhooks, wrong amount/currency rejection, and refund revocation including out-of-order refund events.

EPUB ZIP CRCs and XML were independently checked with Python. The DOCX package also passed ZIP/XML checks and was opened with python-docx. These checks establish structural validity; they are not a retail-distributor certification or a full visual pagination review in Word.

## Executed browser walkthrough

The cloud browser ran the actual UI against the actual server and an isolated temporary SQLite database, with a disposable signed-in test fixture. No production account or provider keys were used. Authentication itself was verified through the HTTP tests, not through browser credential entry.

Observed successfully:

1. Blank book; saved title, premise, genre and author.
2. Character with an accented name, location and artefact creation.
3. Act/beat creation, multiple wiki connections, direct linked-draft creation.
4. Unicode `@` reference insertion, manuscript typing and saved revision version.
5. Chapter creation/assignment, revision note resolution and status changes.
6. Expert handoff from the draft, explicit missing-provider error, saved manual proposal, rejection without mutation, and acceptance with a prior-scene snapshot.
7. Dated launch template producing 12 tasks.
8. Publication metadata persisting after reload; export word count agreeing with the manuscript.
9. EPUB and Word export buttons producing their prepared states.
10. Saving an EPUB sale edition, enabling its local listing, opening the reader storefront, receiving a free-download grant, and seeing the corresponding free order in the author's order table.
11. The chapter-rename fix surviving immediate navigation back into Write.

The desktop layout was visually inspected. The responsive styles are implemented, but this browser session did not exercise a separate mobile viewport or every accessibility path.

The cloud browser's download-event observer timed out while the export button reported the EPUB as prepared. Browser-saved file receipt is therefore not claimed. Actual file bytes/structures and server download delivery were verified independently by the export and HTTP tests.

## Repeatable browser suite

`npm run verify:browser` contains the updated Playwright author-to-reader regression suite. It uses normal account registration/cookies and an isolated real server, with no authentication bypass. The suite covers the original quick-reference/caret/no-reload assertions alongside the new lifecycle workflows and actual downloaded bytes.

This standalone suite was syntax-checked but **not executed in this session**. Install its existing development dependency and Chromium, then run it in the release environment. Its download assertions remain real gates; they have not been weakened to infer success from UI messages.

## Remaining external release checks

- Supply the existing server-side AI and Stripe secrets through the target environment. They were referenced by source configuration but inaccessible in this session.
- Verify a real model response and a complete Stripe test checkout/webhook/refund against that environment.
- Use durable storage for the SQLite data directory; configure the trusted public origin and HTTPS before exposing accounts/payment flows.
- Run the standalone browser suite, including downloads, and the target mobile/browser matrix.

No application deployment, DNS change, real payment, public launch, email or advertisement was performed. The free listing used in browser QA existed only inside the disposable local test database.

## Product scope

The complete implemented loop covers authoring, project-specific expert proposals, publication-file preparation, launch planning and direct EPUB sales. External retailer submission, print fulfilment, advertising placement, media outreach, multi-vendor payouts and live provider configuration are not represented as completed services. The code does not fabricate their execution.
