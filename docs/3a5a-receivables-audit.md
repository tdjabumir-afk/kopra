# 3A.5A — Audit fondasi piutang dan kulakan pelanggan

Baseline: main f020584ff07a04d7e24ffbdc2f3ac682689c454d (3A.4 complete, 2026-12-26).
Status: isolated PostgreSQL audit PASS 8/8 on 2026-12-26 (operator Windows 10:31). Audit findings remain open; no finance write API activation.

## Scope and accounting contract

- Kulakan is the advance receivable of a PENGUMPUL (not PETANI or PEMBELI). The company pays the advance; the partner owes the company. An approved but undisbursed request is a reservation, not a posted receivable. Available limit = credit limit - outstanding - PENDING/APPROVED requests. All rupiah and IDs retain exact integer precision.
- Source of truth: `advance_requests`, `receivable_entries`, cash transactions and double-entry journal. Existing `v_kulakan_balances`, `v_kulakan_aging` (Asia/Jayapura business day), and `v_kulakan_card` are read-only projections.
- Pengajuan ADMIN/KASIR, approval OWNER, disbursement KASIR (OWNER has existing override); payout posts DR ADVANCE / CR CASH or BANK. Rejection releases reservation. Settlement against a validated purchase reduces both payable to supplier and advance receivable, allocating oldest due date then ID, DR PAYABLE / CR ADVANCE; no cash movement or automatic offset. Cash/bank repayment posts DR CASH or BANK / CR ADVANCE. Proof and existing cash shift policy remain enforced.
- `v_purchase_receivables` actually represents amounts the company owes suppliers; `v_sale_receivables` represents buyer trade receivables. Neither is interchangeable with kulakan. Do not net these automatically.
- Existing restricted customer status gateway must reject deactivation when an open balance or reservation exists; existing versioned edit rejects limit below outstanding plus reservations. No change to existing gateways.

## Findings from source review (not runtime acceptance)

1. Raw finance functions `new_advance`, `request_settlement`, and `repay_advance` lack an explicit caller idempotency key. Identical repayment calls may post twice while balance permits; test deliberately reproduces in a rolled-back subtransaction. Do not expose these as write APIs before guarded replay/conflict semantics.
2. Existing partial unique index `only_one_pending_settlement` permits only one PENDING settlement per purchase. Operator run on 2026-12-26 passed gates 1–4 and stopped at this index because the first audit incorrectly attempted two pending requests for one note. Corrected test asserts SQLSTATE 23505 with that exact constraint, then tests competing requests across two different validated purchases for the same collector. Approval rechecks shared receivable balance. Future finance workflow must define cross-purchase reservation behavior and test simultaneous approval.
3. Approval functions take boolean; raw NULL approval is not strict input rejection. Future gateway must enforce exact boolean, positive amounts and exact IDs.
4. Internal legacy `update_partner` does not by itself enforce the same outstanding-balance deactivation rule as the restricted status gateway. Preserve the approved gateway boundary; no new raw access.
5. Existing check_actor takes a transaction advisory lock; this audit checks sequential transactional behavior, not new concurrent finance-write acceptance. Separate controlled concurrency and retry tests are prerequisites for any new finance write API.

## Isolated acceptance

Run from a clean checkout in Windows PowerShell (PostgreSQL 18 isolated cluster at 127.0.0.1:5434 already running):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-receivables-audit-3a5a.ps1
```

Runner verifies customer/backend regression first, checks seven previous candidate identities and manifests read-only, checks original candidate hashes, creates only `kopra_test_3a5a_20261226`, replays migrations 1–12 with temporary target-guard copies, and executes eight SQL gates. It never drops existing databases. Existing candidate requires explicit `-Resume` after reviewing prior outcome, and must pass baseline guards. The first operator audit stopped inside the rollback-only transaction after the 1–12 replay; rerun the corrected test with `-Resume` (no recreate or drop). All synthetic rows roll back (sequences may advance within this isolated candidate). Existing reports must pass ACL 11/11 and reconciliation 9/9; rows and reconciliation are checked after rollback. No real business data or working credentials are used as fixtures.

The tests cover collector/role restrictions, credit reservations, payout rollback and duplicate payout, master guards, exact bigint, 7% purchase shrink, same-note pending protection, competing offsets across distinct notes and FIFO, cash/bank repayment, known duplicate repayment gap, ledger and ACL. A PASS records successful audit, not resolution of the open finance-write findings.

## Next steps

3A.5B: design a restricted read-only per-partner summary/aging/card contract with exact strings, pagination, allowlisted projection, role enforcement and isolated testing. 3A.5C: customer balance UI and real browser/DB acceptance. No financial mutation endpoint, production schema, existing customer UI changes, or ARUshop changes in 3A.5A. Actual Windows/PostgreSQL acceptance completed for the audit scope; mutation controls must remain closed until separately verified.


## Operator acceptance — 2026-12-26

Windows PowerShell screenshot at 10:31 shows corrected SQL gate 1–8/8 PASS (line 174 matches source d4b7387, exact checkout SHA not shown), report ACL PASS (11 checks in script), reconciliation 9/9, rollback with zero fixture rows and zero differences, isolated migrations 1–12 and seven prior database identity/manifest checks preserved. The known raw cash repayment idempotency gap was reproduced and rolled back. The screenshot establishes audit acceptance, not resolution of that finding or authorization for finance mutations. Earlier screenshot at 10:30 shows 3A.4B.2 legacy HTTP regression 2/2, 14/14, RBAC 6/6 and cleanup PASS.
