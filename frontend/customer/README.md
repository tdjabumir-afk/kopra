# KOPRA — 3A.4A Customer UI candidate

This dedicated frontend preserves the green/gold Kopra Terpadu v1.0 prototype style. It does not start or alter the production backend, PostgreSQL, migrations, credentials, or ARUshop.

## Run locally (Windows, from D:\PROJECT\KOPRA)
Existing backend Node 24 and pg dependency are required for reuse of the verified candidate validators. No database connection is made.

```powershell
node --test frontend/customer/customer.test.mjs
node frontend/customer/preview.mjs
```

Open **http://127.0.0.1:3096** and click **Buka demo pelanggan**. The preview listens only on loopback and uses synthetic in-memory fixtures, discarded when node stops. It accepts no real credentials. Stop with Ctrl+C. If port 3096 is occupied, stop and report the conflict; do not stop any existing service.

## UI/API contract

- Same-origin client: login/me/logout, list/search/filter/pagination, detail and profile, create, PATCH edit, GET/PATCH status.
- Uses server-returned string IDs/versions and exact integer rupiah; contact values are never read from the public profile. Edit omits untouched fields, supports explicit clear, and never changes kind. A confirmed status mutation uses the latest version. Retry keeps its idempotency key for an identical request within the open form.
- Browser token is held in memory only; no localStorage/sessionStorage. Real login rejects roles other than OWNER/ADMIN and revokes the rejected session. The preview's separate /preview/session route exists only in the synthetic preview server; it is not an authentication endpoint for KOPRA.
- The list API does not return a global count, credit limits or contact details: page count only; details obtain credit limit and contact presence via profile. No fabricated piutang balances. Piutang belongs to stage 3A.5.
- Full village catalog endpoint is not yet available, so optional village ID is entered only if known. A proper village selector needs a verified village read API. No client-generated village IDs.
- Error 401 returns to login, 403 explains access, 409 distinguishes stale version, duplicate request, inactive partner and open obligations; state is never optimistically changed on failure.
- The page can later be served same-origin with the isolated unified candidate. Live candidate browser integration and Windows operator review are separate, required gates; this preview is not that integration.

## Verification

```powershell
node --test frontend/customer/customer.test.mjs
```

Optional browser acceptance (Playwright and Chromium must already be installed):

```powershell
node --test frontend/customer/customer.browser.test.mjs
```

Set CHROMIUM_PATH only if a valid custom executable is needed. Browser tests use only a loopback ephemeral synthetic server. The assistant environment has no functioning Chromium executable: browser acceptance must be run on an environment with a functioning browser. Do not mark 3A.4 complete until live isolated API and operator visual/usability tests pass.
