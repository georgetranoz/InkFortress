#!/usr/bin/env bash
set -euo pipefail

# Always operate from the repository root, regardless of the caller's cwd.
cd "$(dirname "$0")/.."

# InkFortress ships zero runtime dependencies and needs no build step. The only
# tooling installed here is Playwright, used exclusively by the closed-loop UX
# audit (verify/ux_audit.mjs). `npm ci` is deterministic and idempotent: it
# removes and recreates node_modules from the committed lockfile every run.
npm ci

# Download the Chromium build Playwright drives during the audit. This is a
# no-op once the matching build is cached under ~/.cache/ms-playwright, so it is
# safe to run on every install. System libraries are provided by the base image
# (it already ships a working Chrome), so --with-deps (which needs root) is not
# required here.
npx --no-install playwright install chromium
