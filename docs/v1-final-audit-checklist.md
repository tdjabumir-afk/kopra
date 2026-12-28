# KOPRA V1 — Final audit checklist (historical plan; see main ROADMAP.md for verified status)

Current operator scope: standalone KOPRA only, ARUshop integration canceled, desktop UAT only. Historical entries below are retained as evidence, not instructions to rerun legacy or synthetic write tests.

Audit starts only after user reviews the full build. Source automation is not a live DB/browser or accounting audit. Use exact commit on branch build/kopra-v1, no real transactions, no ARUshop changes.

## Test fixture and expected independent oracle

Follow the standalone provisioning and launcher in `docs/v1-sandbox-runbook.md`. Use a new empty sandbox, Node 24, PG18 and loopback 3098. Run during one WIT calendar month; avoid crossing month end. Once ready, a separate PowerShell console:

```powershell
.\scripts\audit-kopra-v1-synthetic.ps1
```

Fixture uses real HTTP routes on candidate only with exact opt-in, fresh financial/master state, catalog, Owner and health gate. It creates 5 synthetic role accounts; synthetic partner/village/warehouse; capital and shift; approved and paid kulakan; purchase and FIFO receivable offset; idempotency replay and conflict, concurrent validation; sale physical vs billed weight, cost and receipt reversal; stock movement/7% shrink; authorized void of untouched purchase and denial of paid purchase; expense reversal; shift review and prior-month close; filtered export, ledger, nine reconcile checks and role logout/revocation. Synthetic accounts disabled on success; transactions and immutable audit history remain. On failure do not retry against existing fixtures or delete them; inspect and design a separate guarded retest or fresh isolated target. No passwords, tokens or raw error body printed. It does not complete all live audit gates.

Expected amounts (Rp, exact integers):

| Result | Expected |
|---|---:|
| Purchase physical / billable weight | 980 kg / 911.4 kg |
| Purchase payable before payments | 9,114,000 |
| Sale physical / billable weight | 300 kg / 279 kg |
| Sale invoice | 3,348,000 |
| Sale HPP | 2,790,000 |
| Sale net after retained transport cost | 458,000 |
| Ending physical stock | 673 kg |
| Ending inventory | 6,258,900 |
| Advance outstanding | 300,000 |
| Purchase payable | 7,614,000 |
| Sale receivable | 2,348,000 |
| Cash / bank | 2,100,000 / 9,000,000 |
| Net company profit (including stock loss) | 392,900 |
| Reconciliation differences | 9 × zero |

Verify independent arithmetic and physical/financial distinction; this fixture is not actual business data.

## Audit record 11A–11N

| Gate | To execute / evidence | Status |
|---|---|---|
| 11A Login/access | Actual SQL restricted role logins, verify definer owners, no direct arbitrary table writes/reads, password/role/status revocation, session lifetime/restart, login throttling/negative auth. | Pending |
| 11B Purchase | Fixture; browser weigh/validate/pay/print, pay cash/bank, insufficient funds, receipt and void, no double payment, date boundaries and corrections. | Pending |
| 11C Sale | Fixture; reserve physical grams, draft cancel, shipping, cash/tempo, overpayment, expenses and reversal, invoice. Delivered returns not automated in V1. | Pending |
| 11D Receivables | Credit-limit/inactive partner, advance approval/rejection, due dates, FIFO partial settlement, repayment and cards, duplicate/concurrent repayment, customer profiles. | Pending |
| 11E 7% shrink | Independent calculations with fractional kg/rounding, purchase and sale, physical vs billable, no unintended second reduction. | Pending |
| 11F Stock | Transfer, reservation, opname gain/loss, approval/race, lot and pooled HPP, negative stock guard, void restrictions. | Pending |
| 11G Profit/loss | Monthly ledger/period reports, actual sale expense allocation/draft cancellation, net reversal and closed snapshots current-period corrections. | Pending |
| 11H Debit/credit | Nine zero reconciliation differences; independent journal and account verification, every debit=credit, account balance and retained profit. | Pending |
| 11I Concurrency | Race validate, reserve/deliver same stock, approve/cash/pay/repay, close month vs posting, stale master profile, idempotency races and timeouts. | Pending |
| 11J Anti-duplicate | Exact same key replay (success); conflict changed action/payload; client uncertainty/retry, financial duplicate rejection. | Pending |
| 11K API security | Test role matrices all 41 commands/44 reads, unauthenticated and denied routes 401/403, forged actor, invalid payload/SQL injection, BODY_LIMIT, host/origin/CSP, independent ACL, error redaction. | Pending |
| 11L Backup/restore | Backup and restore to separate reviewed sandbox, compare counts/checksums and roles, test restore read-only then synthetic recon. Never restore to existing DB. | Pending |
| 11M standalone isolation | KOPRA-only 5434/3098, catalog and role gates, no ARUshop access. Former integration scope canceled. | PASS sandbox read-only, operator 2026-12-28, candidate 12c0444; see main roadmap. |
| 11N UAT | Desktop only (mobile waived, not PASS). Forms, kg entry, search, status, receipt printing, native Excel/PDF, filter/date/permissions and user workflows. See docs/v1-desktop-uat-final.md for outstanding proof. | Pending final desktop acceptance. |

Each result must record exact SHA, target and tool versions, date/WIT, scenario, PASS/FAIL and evidence link (without sensitive data). Failure blocks final readiness and deployment. A green checkbox requires actual test evidence. Track decisions/limitations: unpaid untouched-pool purchase void only; no automated complex/paid purchase cancellation or delivered returns; expense reversal only for actual recovered/erroneously recorded funds; shared DB ACL and integration route require copy review. Source stage only, not audit approval.

## Audit increment 11A/11K — HTTP actual server with mock database boundary

2026-12-27, baseline checkout f248e78: backend 156/156 and existing UI contract 25/25 PASS. New real loopback HTTP audit exposed a regression in the candidate router: endpoint pattern excluded digits, so Owner's v1_create_village returned 404 instead of 201. Corrected route syntax to accept digits after first lowercase letter; catalog and role checks are still authoritative. Added regression test executing all 41 commands, 44 report routes and 44 export routes against all six roles: 129 anonymous requests denied, 78 allowed writes, 316 allowed reads/exports and 380 denied role requests; actor binding, filter/pagination validation, malformed key, host/origin, >8192-byte body, fail-closed marker, deactivation and logout verified. Actual HTTP only; database calls simulated. Retest 157/157 backend and 25/25 UI contract PASS. Browser demo attempted both desktop and mobile: launcher failed before browser loaded because Chromium executable /usr/lib/chromium/chromium was unavailable. PostgreSQL 18 server/client and PowerShell are unavailable in executor. No database connection, live financial audit, browser acceptance or ARUshop changes. 11A/11K partial only; PostgreSQL, role ACL, synthetic flow and remaining 11A–11N still pending.


## Retest when exactly one manually created test partner exists (2026-12-27)

Only after operator explicitly confirms the existing record is TEST data, never business data. Stop other manual workbench mutations, keep the sandbox backend on loopback 3098. First run `./scripts/audit-kopra-v1-synthetic.ps1 -Inspect` in PowerShell; it logs in as Owner and reads reports only, reports the exact phase of Owner login failure and counts (page rows, hasMore), no names/credentials. The only allowable blocker for this retest is `NOT_EMPTY_SUPPLIERS` with a non-null `singlePartnerId`. If any other blocker or error appears, stop. After review, run `./scripts/audit-kopra-v1-synthetic.ps1 -PreserveTestPartnerId <singlePartnerId>` and confirm `TEST_ONLY` when prompted. Default invocation still rejects any existing partner. The optional mode requires exactly one existing partner with the given ID; all other original freshness requirements remain. It snapshots the projected partner profile, creates distinct synthetic partner IDs, checks the preserved profile at the end and retains all audit records. Do not rerun after writes or a partial failure. No reset, deletion, migration, production or ARUshop access. This does not validate actual PostgreSQL or guarantee a successful run until live evidence is received. Full 11A–11N remains pending.
