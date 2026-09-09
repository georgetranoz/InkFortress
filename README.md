# InkFortress

One connected author workspace: conceive a book, build its Story Bible, storyboard its plot, draft and revise chapters, prepare publication files, work with editorial and launch experts, and deliver a digital edition to readers.

This extends the original Plan / Plot / Write / Edit application. The shared story store, live `@` references, quick-reference editor, corkboard, sprint timer and revision workflow remain its backbone.

## Run

Requires Node.js 24 or newer. No runtime packages, build step, database service or external account are needed for manual authoring.

```sh
cp .env.example .env
npm start
# http://127.0.0.1:8080
```

Create an author account and save the recovery code shown at registration. Password recovery uses that code; this application does not claim to send recovery emails. Account records and books persist in SQLite under `.data/` by default. Keep that directory on durable storage and back it up. Set `DATA_DIR` to change its location.

Do not run the old Python static server: the complete workspace needs its account and storage API.

## The author journey

| Workspace | Working capabilities |
| --- | --- |
| Book desk | Premise, synopsis, genre, audience, author identity, word goal and actual progress |
| Plan | Characters, locations, artefacts, plot threads, research, biographies and custom traits |
| Plot | Act lanes, beat cards, timeline, wiki links, scene links and direct draft creation |
| Write | Chapter-labelled scenes, manual drafting, bold/italic, Unicode `@` references, quick reference, sprints and recoverable versions |
| Edit | Chapter binder, scene assignment/reordering, revision status, developmental notes and draft navigation |
| Expert studio | Coauthor, developmental editor, copy editor, continuity, publishing, publicity, launch and marketing roles; editable proposals and explicit acceptance |
| Publication | Metadata, readiness, EPUB, Word DOCX, plain text, Markdown, print HTML, browser PDF and full project backup |
| Launch | Dated tasks, progress, a clearly labelled planning template, expert handoff and CSV export |
| Bookshop | Saved EPUB editions, free distribution or Stripe checkout, public sales page, order history and verified fulfilment |

Books are isolated by account. Use **Books** to create or switch projects, import an original browser-stored project, restore a project backup, or import a plain-text/Markdown manuscript. Project imports create a separate book; they do not overwrite the current one.

Within a book, modules remain mounted. Book switching intentionally reloads only after saving. Server saves use revision checks to prevent one session overwriting another. A device-local recovery copy protects unacknowledged edits; the interface reports save failures and offers backup/recovery rather than claiming success.

## AI and payment connections

Existing configuration names are retained: `COAUTHOR_API_KEY`, `COAUTHOR_API_BASE`, `COAUTHOR_MODEL`, `COAUTHOR_TIMEOUT_SECS`, plus supported OpenAI and Gemini aliases. See `.env.example`. Keys are read only by the server. Manual writing, expert briefs, revision, exports and launch tasks work without a provider key.

Expert requests send the explicitly displayed, bounded book context to the configured provider. Suggestions do not change the manuscript until the author accepts them. Acceptance snapshots the prior draft. Long requests may require multiple proposals; truncated results are disclosed. Expert advice does not send emails, place advertisements or take external actions.

Paid sales require `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `PUBLIC_BASE_URL` together. Set Stripe's webhook endpoint to `/api/stripe/webhook`, with the event types listed in `.env.example`. The amount and EPUB edition are fixed on the server at checkout. A browser redirect does not establish payment. Verified sessions/webhooks grant the purchased edition; refunds revoke access. Free distribution is explicitly recorded as free.

The configured Stripe account receives the payments. This release does not provide multi-vendor Stripe Connect onboarding or automated royalty payouts. Retailer distribution, printing, advertising and media outreach remain external services; the workspace prepares the relevant files and plans. See [publication and commerce](docs/PUBLICATION-AND-COMMERCE.md).

**No live AI or Stripe credentials were accessible during this implementation.** Those provider paths have contract tests, but no real AI response, charge, webhook delivery or production configuration has been verified. Private source from the separate `inkfortress-webapp` repository has not been copied into this public repository or had its incompatible state overwritten.

## Verification

```sh
npm test
```

This runs 34 store, export, expert, UI/API, operational recovery, packaged-runtime and real HTTP/SQLite server regression tests. Provider tests explicitly inject fixtures; they do not bill an AI account or charge a card.

The browser suite is available with the existing Playwright development dependency:

```sh
npm ci
npx playwright install chromium
npm run verify:browser
```

The optional signed-in UI fixture (`npm run verify:browser-fixture`) uses a temporary database and a disposable author. It is solely for isolated visual testing, has no live provider credentials and must never be used as the application server. Normal `npm start` and `npm run dev` require account authentication.

Production configuration and recovery commands are documented in [operations](docs/OPERATIONS.md). The [production readiness record](docs/PRODUCTION-READINESS.md) distinguishes executed checks, simulated provider states and remaining release gates. The container image and live integrations are not certified.

See [delivery goal](docs/DELIVERY-GOAL.md), [verification record](docs/VERIFICATION.md) and [architecture](docs/ARCHITECTURE.md). The original [experience log](author_wow_experience_log.md) is retained as a historical record.

## Delivery

Work is integrated on `feat/complete-author-journey`. No deployment is performed by the development or verification scripts. Enabling a book's sales-page record in a running instance does not deploy a website.
