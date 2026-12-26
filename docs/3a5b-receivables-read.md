# 3A.5B — Read-only customer kulakan API

Status: design only, not verified or deployed. Baseline: main after PR #10, 3A.5A SQL acceptance 8/8.

## Proposed contract
- GET /api/v1/partners/:id/receivables/summary — credit limit, disbursed, repaid, outstanding, pending reservations and available limit.
- GET /api/v1/partners/:id/receivables/aging — existing business-day aging buckets and outstanding.
- GET /api/v1/partners/:id/receivables/card?limit=50&offset=0 — ledger entries ordered by unique ID, running balance from the existing projection (not recalculated per page).
- All IDs and monetary values serialized as exact decimal strings. No floating point conversions.
- Kulakan applies only to PENGUMPUL. Missing partner returns 404; existing non-collector returns an explicit not-applicable result, not a misleading zero trade receivable.
- Proposed access OWNER/ADMIN consistent with existing customer UI. Other roles denied; revisit accountant access separately.
- Reject invalid IDs, unknown/duplicate query keys, limit outside 1–100 and offset outside 0–100000. No mutation methods. No caching.

## Database boundary
Use v_kulakan_balances, v_kulakan_aging, v_kulakan_card. Inspect full view definitions before implementing allowlisted columns. New dedicated restricted login and fixed-search-path gateway, actor authorization inside SQL, no direct table access or finance function execution. Explicit read-only transaction and isolated PostgreSQL 18 port 5434, new candidate database; do not alter prior candidates or operational migrations. Do not expose raw repayment, advance or settlement functions. Existing customer UI and legacy server unchanged.

## Acceptance gates
1. Verify candidate identity, migration manifests, role isolation and previous database preservation.
2. SQL fixtures: zero, reserved, disbursed, partially repaid, fully repaid, inactive history and non-collector.
3. Compare summary/aging/card to existing projections and ledger, exact bigint beyond JS safe integer, stable pagination and running balances.
4. Actual HTTP login and RBAC, invalid input, missing IDs, logout/revocation, mutation method rejection.
5. SQL direct access and write denial; report ACL 11/11, reconciliation 9/9; rollback/cleanup.
6. Existing backend and customer regression, review source and merge only after Windows evidence. Update ROADMAP with date, commit and actual evidence. 3A.5C remains blocked until acceptance.

No implementation or runtime PASS is claimed by this design document.
