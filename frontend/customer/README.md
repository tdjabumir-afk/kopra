# KOPRA — 3A.4B Customer UI candidate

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
- The optional village selector loads names and islands from the authorized read-only GET /api/v1/villages gateway; IDs remain exact strings. Missing catalog or inconsistent existing village fails closed; no manually invented IDs.
- Error 401 returns to login, 403 explains access, 409 distinguishes stale version, duplicate request, inactive partner and open obligations; state is never optimistically changed on failure.
- The page is served by the 3A.4B isolated candidate on the same origin as the restricted API. This preview is still in-memory only; the actual PostgreSQL candidate and Windows browser verification remain separate required gates.

## Verification

```powershell
node --test frontend/customer/customer.test.mjs
```

Optional browser acceptance (Playwright and Chromium must already be installed):

```powershell
node --test frontend/customer/customer.browser.test.mjs
```

Set CHROMIUM_PATH only if a valid custom executable is needed. Browser tests use only a loopback ephemeral synthetic server. The assistant environment has no functioning Chromium executable: browser acceptance must be run on an environment with a functioning browser. Do not mark 3A.4 complete until live isolated API and operator visual/usability tests pass.

## 3A.4B isolated PostgreSQL gates (Windows)

First stop the synthetic preview with Ctrl+C, pull this feature branch, and run from D:\PROJECT\KOPRA:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-village-catalog-3a4b.ps1
```

The runner verifies all six previous databases read-only, replays checksum-verified migrations 1–11 into a new test database `kopra_test_3a4b_20261226` on the existing 5434 audit cluster, adds 012, and runs rollback-only catalog ACL/search tests. It never copies business data. If the new candidate already exists, stop and review before using `-Resume`; no database is overwritten. After that gate passes, run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-customer-integration-3a4b.ps1
```

The opt-in audit runs an ephemeral loopback same-origin server, tests the real five role pools, catalog authorization and selected village create/edit round trip, verifies the existing unified HTTP contract, then disables synthetic actors and clears temporary role passwords. It also runs legacy regression. It is not a permanent server launcher. Do not use real data, change legacy ports, or mark either gate verified without Windows output. General browser acceptance remains 3A.4C.


## 3A.4C browser acceptance (Windows, candidate only)

Playwright is test tooling, installed outside the repository; no package or production config changes:

```powershell
npm install --prefix "$env:LOCALAPPDATA\KOPRA-Browser-Test" --no-save --no-package-lock playwright@1.62.1
```

With an existing Chrome or Edge and PostgreSQL audit port 5434 running, from D:\PROJECT\KOPRA:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-customer-browser-3a4c.ps1
```

The runner stops before database access if the offline UI contract or actual desktop/mobile demo browser tests fail. Demo screenshots are stored only in LOCALAPPDATA (no credentials or real data). The live opt-in reuses the proven audit guard, five restricted pools, synthetic account lifecycle and cleanup. It opens the real candidate UI in isolated browser contexts, rejects KASIR, signs in OWNER and ADMIN, selects PostgreSQL village names, checks exact rupiah, duplicate and stale-version conflicts, status changes, mobile dialog and session logout. There is no persistent server launcher; no production data or passwords are used for browser login. The existing audit uses its saved encrypted admin credential to provision and remove test-only role credentials. Existing reports and RBAC are checked after cleanup. Review the demo screenshots and final PASS 3/3 output before merging to main.
