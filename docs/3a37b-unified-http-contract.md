# 3A.3.7B — Unified HTTP integration candidate

Baseline Windows 2/2 passed on 2026-12-25. This contract is preparation, not runtime evidence.

## Source audit
- master-read.js pins kopra_test_3a32_20261225 and migrations 1–8.
- partner-create.js pins kopra_test_3a33_20261225 and migrations 1–9.
- partner-edit.js pins kopra_test_3a34_20261225 and migrations 1–10.
- partner-status.js pins kopra_test_3a35_20261225 and migrations 1–11.
- verify-master-security.js already provisions five distinct restricted role connections in the last candidate, uses actual auth lookup, and cleans synthetic fixtures. Only status is exercised through HTTP; other gateways are SQL.
- Do not simply compose existing servers: their database identity gates intentionally differ. Do not bypass these gates or use postgres as an HTTP service role.

## Candidate implementation
Create separate candidate-only adapters/server and verifier; retain original modules and regular migrations unchanged. Target only isolated PostgreSQL 18 loopback 5434, candidate 3a35 migrations 1–11, verified cluster directory and synthetic-only guard. Use distinct read/create/edit/status/auth pools with exact session/current role, database, migration manifest and security view checks. Reuse existing input validators and public response contracts; use one auth instance and one loopback ephemeral HTTP listener. No production listener or ARUshop changes. Reuse existing audited fixture provisioning and cleanup, including advisory lock and temporary role password removal. Fail closed on mismatched target or existing active fixtures.

## Acceptance gates
1. Actual role connections and all security gates pass before serving.
2. One login token works for list, detail, create, edit and status routes; anonymous 401 and four unauthorized roles 403 on each route.
3. Create and search/detail return the same ID/code; exact bigint and response minimization.
4. Edit and status changes visible through subsequent HTTP reads; stale version 409, invalid payload 400, missing 404, unsupported method 405.
5. Same-key replay, cross-action key conflict, normalized duplicate and concurrent requests via HTTP; only one mutation on race.
6. Pending financial obligation prevents deactivation; finance/status concurrency and reconciliation remain correct.
7. Logout, disabled user and role/password change revoke shared token across routes.
8. Report ACL 11/11 and reconciliation 9/9; legacy baseline regression 2/2 remains passing.
9. Cleanup on success and failure: synthetic accounts/partners inactive, temporary passwords removed, audit retained.
10. Record exact checkout, test results and commit; no green parent stage until all gates pass.

No runtime implementation or Windows execution is claimed by this document.

## Windows acceptance runner (2026-12-26)

Run from a clean checkout of the candidate branch: `powershell -NoProfile -File .\\scripts\\test-api-regression-3a37b.ps1`. The new runner opts into `audit-master-security-3a36.ps1 -UnifiedHttp` and then runs the existing legacy `audit-local.ps1 -VerifyAll` gate. The 3A.3.6 default mode remains available. The unified mode reuses the parent verifier's exact database/port/cluster/migration identity, advisory lock, prior-five-database read-only checks, restricted pools, synthetic fixtures and cleanup; no new credential storage or changes to operational credentials. The fixture namespace is validated before supplemental HTTP tests. 

The parent audit now exercises status, pending obligation and finance/status concurrency over the unified HTTP listener. Supplemental checks use the same live sessions for every partner route, including 35 anonymous/RBAC denials, create/search/detail/profile, exact bigint, idempotency and normalized duplicate, edit/status/read-after-write, concurrent duplicate/same-key/edit-status requests, and strict validation. Revocation is checked again on partner routes. The audit retains the legacy DB ACL/reconciliation and cleanup requirements. 

Offline evidence: Node 24.24.0 syntax checks and 69/69 unit/mock tests PASS; missing authorization and invalid-mode guards stopped before database connection. Scripts have not been executed on Windows or real PostgreSQL in the assistant environment. The expected candidate integration output is unified audit 14/14 plus the supplemental HTTP PASS and legacy regression 2/2. Review any STOP output before rerunning; do not share credentials. No completion or production activation until actual operator evidence is reviewed.
