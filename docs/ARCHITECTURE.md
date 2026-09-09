# Architecture and operational boundaries

## Preserved backbone

The original dependency-free browser ES modules remain mounted throughout an authoring session. `src/state/store.js` owns the book document and emits topic events. Plan, Plot, Write and Edit retain their original responsibilities. New lifecycle modules subscribe to the same story data instead of maintaining competing manuscripts.

The schema is versioned (`schemaVersion: 2`). Legacy projects migrate without changing reference identifiers. Chapters are explicit records; scenes reference chapters, beats reference scenes and wiki records, and manuscript spans reference wiki IDs. Chapter order plus within-chapter scene order determines compilation. Unassigned scenes remain visible and are included in exports.

## Persistence and identity

`server/app.mjs` adds Node 24 HTTP and built-in SQLite to the original static application. No external database dependency or heavy editor framework was introduced. The server owns account isolation, scrypt password/recovery hashes, expiring opaque sessions, CSRF/origin checks and optimistic project revisions. HTTP handlers never serve the source control directory, environment files or database files.

The browser commits state changes locally in memory and saves through a serial asynchronous adapter. A saved indicator means the server acknowledged the current edit generation. On conflict, the application retains the open draft and offers a backup; it does not force-overwrite another session. The browser's separate account/project-specific recovery copy is a device-local rescue mechanism, not the authoritative project store. Original recovery copies are retained when a recovery dialogue is dismissed.

SQLite is designed here for a single application process on durable local storage. Before multi-instance or ephemeral-container hosting, provision durable shared storage or migrate persistence deliberately. Copying only source code does not transfer accounts, orders or books. Back up the database using SQLite backup facilities or a consistent snapshot while stopped; include its WAL if taking filesystem snapshots while running.

## Expert proposals

The backend calls the configured OpenAI-compatible provider with role-specific instructions and bounded context. It recognises the original Coauthor configuration names. Secret values never reach the browser. Context previews disclose truncation and selection; there is no claim that a partial excerpt constitutes a full-book continuity audit. Expert responses stay editable proposals and require explicit acceptance before changing scene content. Snapshots support recovery.

## Publication and commerce

Publication compiles live data into safe text, EPUB, DOCX and printable HTML. Product publication saves immutable EPUB bytes and server-owned price/currency metadata. A later manuscript edit cannot alter a prior purchaser's download. Verified Stripe events or a provider session lookup establish paid state. Download grants are random bearer capabilities; treat them as private purchase links. Free grants are marked free, not paid. Refund events revoke delivery.

The authoring accounts share the operator's configured Stripe merchant account. Multi-vendor payouts and retailer submission are not implemented. The bookshop is direct digital delivery, not a print/distribution aggregator.

## Integration references

- [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create/): OpenAI output limits use `max_completion_tokens`.
- [Gemini OpenAI compatibility](https://ai.google.dev/gemini-api/docs/openai): compatible chat transport and endpoint.
- [Stripe fulfilment](https://docs.stripe.com/checkout/fulfillment): provider-verified session fulfilment and webhook processing.

These references informed the adapters; provider availability was not live-tested because no configured credentials were accessible.
