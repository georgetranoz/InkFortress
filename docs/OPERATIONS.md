# Production operations

The deployable runtime is the existing ES module client and Node.js 24 HTTP server, with SQLite storing accounts, sessions, manuscripts, immutable EPUB editions, orders, download grants and webhook deduplication records. It has no production npm dependencies. This document describes deployment preparation; no deployment has been performed.

## Hosting contract

Run **one server instance** with one persistent local block-storage volume. Do not run multiple replicas or use an ephemeral container filesystem for DATA_DIR. This design is not configured for a horizontally scaled service or a network-shared SQLite database. Put HTTPS termination at a reverse proxy and forward requests to the server's private port. Restrict direct access to the Node port. Configure per-client rate limits at the trusted edge. The built-in limits use the socket address, so clients behind one proxy share that bucket; the server deliberately does not trust arbitrary X-Forwarded-For headers. Set PUBLIC_BASE_URL to the exact external HTTPS origin so cookies are Secure and request-origin validation matches browser requests.

Configuration:

- NODE_ENV=production
- HOST=0.0.0.0 inside the private container network; 127.0.0.1 for a same-host proxy
- PORT=8080 unless the host requires another port
- DATA_DIR=/data backed by an existing persistent writable volume, owned by the runtime user (Docker node UID 1000)
- PUBLIC_BASE_URL=https://your-actual-domain
- AI and Stripe configuration injected from the authorised secret store, using the names in `.env.example`

Never bake an environment file or keys into the image. The Dockerfile copies only runtime files and executes as a non-root user. Use a maintained Node 24 image and record the resolved image digest in the deployment record. A named Docker volume is persistent on its host; it is not an off-host backup. The Docker healthcheck calls `/api/health`; health is process/database readiness, not provider credential validation.

Example preparation commands (these build and check locally; they do not deploy):

```sh
npm test
docker build -t inkfortress:reviewed .
node --env-file-if-exists=.env ops/preflight.mjs
```

Preflight outputs structured JSON without key values. Exit 1 means invalid configuration; exit 2 means evidence is blocked, including unavailable credentials or checks requiring actual infrastructure. Configuration presence is explicitly distinguished from a working provider. This preflight cannot self-certify production readiness and must be accompanied by the release acceptance evidence. A key being present does not demonstrate a successful AI response or a working checkout.

## Back up and recover

Create a consistent SQLite snapshot while the server is running. This includes committed WAL writes; **do not copy only the live `.sqlite` file** using an ordinary file copy.

```sh
node ops/database.mjs backup /data/inkfortress.sqlite /backups/inkfortress-20260909T120000Z.sqlite
node ops/database.mjs check /backups/inkfortress-20260909T120000Z.sqlite
```

Each destination must be new. The script verifies integrity, foreign keys and expected tables, and writes the snapshot with owner-only file permissions. It includes manuscript content and purchase access tokens, so backups require the same access protection as the production database. Store encrypted copies off the server using the host's backup service. Establish a retention policy and monitor backup failures; an example starting policy is hourly snapshots for 48 hours and daily snapshots for 30 days, adjusted to the agreed recovery point. No scheduler or off-host copy is installed by this repository.

Perform a recovery drill before accepting production traffic:

1. Select and verify a backup. Keep the current production directory untouched.
2. Restore to a **new directory**. The command refuses to overwrite any existing directory or live database.
3. Start an isolated instance against the restored directory with external provider credentials omitted. Verify account login/recovery, book content and immutable edition bytes. Do not expose this instance publicly or execute payments.
4. Record the backup timestamp, observed content, recovery duration and the expected data-loss window. Shut down the drill instance.

```sh
node ops/database.mjs restore /backups/inkfortress-20260909T120000Z.sqlite /recovery/inkfortress-drill
node ops/database.mjs check /recovery/inkfortress-drill/inkfortress.sqlite
```

Restoration revokes all login sessions; users sign in again. Existing orders, download grants and edition bytes are preserved. Password hashes and recovery-code hashes remain intact. For a real recovery, stop the application, restore to a new persistent directory, verify it, then deliberately change DATA_DIR and restart. Never overwrite a running WAL database. Preserve the prior volume until recovery is accepted.

**Payment reconciliation is required after rolling back the database.** Purchases, refunds and webhook records newer than the snapshot may be missing. Keep the recovered storefront unavailable until Stripe events since the snapshot have been reconciled or replayed and refunded access is revoked. The recovery script cannot infer events that occurred after its snapshot. Do not interpret a successful integrity check as reconciliation with an external payment ledger.

## Release acceptance and rollback

Record exact Git commit and container digest, runtime configuration names (never values), test result, restore-drill result, TLS/persistence checks, and provider acceptance evidence. Verify paid purchases in Stripe test mode first, including failed payment, delayed fulfilment, repeated webhook delivery, edition changes and refunds. Only the application's configured merchant receives payments; separate author payouts are not implemented. Manual PR/outreach plans do not send messages or place advertisements.

Before an upgrade, create and verify a backup. This version uses CREATE TABLE IF NOT EXISTS for schema initialisation; future destructive migrations must supply their own tested migration and rollback plan. Roll back code only when its schema compatibility has been established. Keep application errors and healthcheck failures monitored at the host; avoid recording request bodies, session cookies, manuscript text or provider secrets in logs.

Credential-blocked testing must exercise both simulated success and failure states using dependency-injected test providers and record them as simulations. It must not change preflight status to a live pass, introduce production mock switches, or grant purchases on a client assertion.
