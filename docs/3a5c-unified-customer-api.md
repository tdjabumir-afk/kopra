# 3A.5C.4A.7 — Unified customer candidate HTTP audit

Only the explicit --unified-candidate mode selects kopra_test_3a5b_20261226
on PostgreSQL 18 loopback port 5434. The existing 3A.4B candidate, older
servers, operational index.js and migration files remain unchanged in target
and behavior. The updated shared customer adapters require an explicit
stage marker, consistent database/role/port, exact 1–12 master manifest,
role-specific security views, and transaction mode. Five separate pools
share one candidate database. Existing runtime passwords are accepted only
for sandbox checks, not production. The auth startup/health gate also
checks actual server host and PostgreSQL version.

## Isolated Windows acceptance

Use the existing candidate checkout and an independently running audit
cluster with data directory D:\PROJECT\kopra-audit-pg18. Stop if another audit
or active business data is detected. No application on a fixed port is
started; HTTP binds to a temporary loopback port and closes on completion.

```powershell
cd D:\PROJECT\KOPRA
cd backend
npm test
cd ..
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-unified-customer-api-3a5c.ps1
```

The launcher asks for the existing **postgres admin password** and then
the five existing runtime passwords (read, create, edit, status, auth).
Credentials travel through the local child process stdin; are not saved
to Git or printed. They exist transiently in process memory. Keep them private.

The admin connection is used only by the guarded acceptance harness:
verify exact database/cluster/manifest and synthetic-only empty/previous
inactive audit namespace; preflight all five actual runtime credentials
and legacy report ACL/reconciliation before provisioning temporary test
accounts/villages/partners. The HTTP server itself uses only restricted roles.
Unlike older audit modes, this mode must never ALTER ROLE or clear existing
runtime passwords; it rechecks the same passwords after cleanup.

The proven synthetic test suite covers authenticated OWNER/ADMIN and denied
roles, list/detail/profile/create/edit/status, input errors, concurrency,
idempotency, token lifecycle, pending obligation and finance/status race
(no cash movement), village catalog, static same-origin UI assets, 11 report
ACL checks and 9 reconciliation checks. It creates synthetic rows and
retains audit history and inactive test partners/users; this is not a
rollback-only test. All runtime passwords must still work afterwards.
If STOP indicates active/non-synthetic data or incomplete cleanup, do not
remove or modify existing records to circumvent it; stop and review.

Expected final output:
PASS: KOPRA 3A.5C.4A.7 UNIFIED HTTP INTEGRATION 14/14; legacy backend unchanged; no active test accounts
Also confirm PASS unified HTTP, village catalog and step 14 cleanup.

The actual receivables routes are intentionally absent (404). Migration 013,
piutang actual-data activation, browser acceptance and persistent service
startup remain separate gates. Neither production nor ARUshop is accessed.
