# Production readiness — 9 September 2026

Status: **production preparation implemented; release approval remains blocked by live-environment and browser verification**. No deployment has occurred. This record does not convert simulations, prepared test code or missing credentials into live passes.

## Delivered hardening

The original Plan / Plot / Write / Edit backbone remains intact. This milestone adds asynchronous bounded password hashing, concurrent recovery protection, production HTTPS-origin validation, security headers, bounded provider responses, a health endpoint and graceful process shutdown. The UI rejects invalid save acknowledgements, preserves drafts during session reconnection, distinguishes sale mutation success from refresh failure, and lets readers retry payment verification without buying another copy. Narrow navigation uses inert hidden controls and explicit keyboard/focus behaviour.

Operational scripts create verified SQLite snapshots, restore into a new directory, revoke restored login sessions and preserve purchased editions and download grants. The container definition includes only runtime assets, runs as a non-root user and expects one persistent volume and one writable instance. See [operations](OPERATIONS.md).

## Executed evidence

`npm test`: **34 tests passed**. This includes the original authoring/export coverage and new server, UI/API, backup/recovery and packaged-runtime checks.

| Gate | Success state exercised | Failure state exercised | Evidence and limit |
| --- | --- | --- | --- |
| Account/session handling | Real HTTP registration/login, restart persistence and recovery-code rotation | Wrong credentials, concurrent code reuse, isolation and CSRF rejection | `verify/server.test.mjs`; browser authentication forms are not certified |
| Saving | Correct book/revision acknowledgement | Invalid/empty JSON, wrong revision and book, conflicts, interrupted writes | Store and UI/API tests; no false saved state |
| AI generation | Injected full and partial provider responses; explicit append creates prior-scene version | Missing key, rejected/quota request, empty/malformed/oversized response and network failure | Real HTTP adapter tests; browser observed full, partial and rejected requests. All generated responses used test fixtures |
| Payment and delivery | Injected verified paid session, signed webhook, immutable edition delivery; real free delivery | Missing credentials, pending/unpaid/mismatched checkout, bad webhook, network/malformed response and refund revocation | Server and UI tests. No Stripe-hosted checkout or real webhook delivery performed |
| Backups and recovery | Live WAL snapshot restores manuscript revision, edition bytes and purchase grant; sessions revoked | Corrupt/unrelated database and existing restore target rejected | Real SQLite operations in `verify/ops.test.mjs` |
| Packaged runtime | Copied production payload starts without development dependencies, serves assets, persists an account across process restart and exits cleanly | Private server/ops/test/database/environment paths return 404 | `verify/runtime.test.mjs`; HTTPS origin/cookie policy verified through local HTTP, not a deployed TLS endpoint |
| Narrow layout | 390 px Book desk visually inspected; Write, Publication, Launch and Bookshop document width and scroll width both measured 390 px; menu restores focus | Hidden menu is inert and closure observed | Actual application in test-only narrow iframe. This is responsive CSS evidence, not physical mobile-device certification |
| Publication files | EPUB/DOCX structural tests and HTTP delivery bytes pass | Unsafe markup/metadata sanitised; browser export state inspected | Browser download observer again timed out. Browser-saved receipt remains unverified |

`verify/ux_audit.mjs` now includes normal UI registration/login/recovery, mobile/tablet navigation, injected AI success/failure, checkout cancellation/pending/refund states and real file-download assertions. It was syntax-checked **but not executed**. This session's browser skill requires its controlled browser interface and disallows launching standalone Playwright as a fallback. Interactive tests used that interface. A browser transport failure also interrupted the extended narrow-layout sweep; unreturned measurements are not counted above.

`verify/scenario-preview.mjs` is a disposable signed-in browser fixture using a temporary database and injected AI responses. It refuses external provider requests. Its `/qa/layout` proxy relaxes framing protection only to place the real UI in a 390 px iframe. It is excluded from the production image, never served by the production static allowlist, and never used by `npm start` or `npm run dev`. It is not a production mock mode or authentication option.

## Credential access and conditional testing

Repository configuration exposes the expected variable names and references, not usable keys. The current workspace has no `gcloud`, cached Google credentials, or AI/Stripe environment values. No Google Cloud secret-management connector is exposed here. No key was invented, printed, committed or substituted into production configuration.

Per the instruction to continue past a credentials block, work proceeded down both branches: the provider succeeds, and the provider fails. These are explicitly **simulated outcomes**, not passed credential verification. `ops/preflight.mjs` reports configuration as passed/failed/blocked without printing secret values; presence alone never certifies the provider.

## Remaining release gates

1. In the intended hosting environment, configure the existing AI/Stripe secrets and verify a real model response and Stripe test checkout, signed webhook, download and refund. Keep sales in test mode until accepted.
2. Run the standalone browser regression and target mobile/browser checks, including downloaded-file receipt and UI authentication/reconnection.
3. Build and run the container image. Docker, Podman, Buildah, nerdctl and a Docker socket are unavailable in this workspace. The packaged Node process was tested instead. This environment also cannot map the non-root test UID; container non-root execution is not claimed.
4. Verify actual TLS, persistent volume, off-host backup retention and monitoring. The local restore drill passed; target-host recovery still needs acceptance. Reconcile purchases/refunds after restoring an older snapshot before reopening the shop.

These are concrete remaining checks, not a request for routine permission. No deployment was attempted because the standing instruction is to commit and push without deploying.

## Product scope

This release supports a single-operator author workspace and direct EPUB commerce. Retailer submission, print fulfilment, executed publicity outreach, advertising placement and multi-vendor payouts remain outside the implemented service. Expert outputs and launch tasks prepare work; they do not claim those external actions occurred. Production preparation does not erase those wider product-scope gaps.
