# 12G — KOPRA operational simulation (staging only)

2026-12-29 WIT: operator screenshot at checkout 81ab6c3ed02bb69f203b1c38b018a2fce00b79ec shows ACTIVE localhost:3100, DB kopra_stage_v1:5437, successful Owner login (200), workbench/dashboard/purchases/advances/lots (200), and live terminal request logs. Prior 401 before login is expected. Actual daily log file still to be checked separately.

## Run once, in the existing staging clone

Keep the existing npm run dev terminal running. Open a NEW PowerShell tab. No manual transactions during the simulation. Only synthetic data; never use ARUshop, production or audit sandbox.

```powershell
cd D:\PROJECT\KOPRA-V1-STAGING
git status --short
git pull --ff-only origin build/kopra-v1
node --test backend/test/v1-staging-simulation.test.js
.\scripts\run-kopra-v1-staging-simulation.ps1
```

If tracked changes, failed pull or failed tests, STOP. Type SIMULATE_STAGING_ONLY when prompted, then the existing staging Owner login password (the three letters already chosen by the operator, not either runtime password). Password input is hidden locally; never share it. The script checks checkout, both loopback listener identities and health, the fresh catalog, starting balance and nine zero reconciliations. Creates a local exclusive .git/kopra-stage12g-attempt marker before the first business write. Never remove it to retry; no automatic rollback/reset, partial transactions and employees must be reviewed separately. Browser UI may be open but must not write concurrently. No service changes. Only new runner files are needed; no restart of the working HTTP adapter for this candidate.

## Windows preflight compatibility (2026-12-29)

At 00:05–00:06 WIT the operator verified 4/4 tests and encountered EXISTING_RUNTIME_ENVIRONMENT before the listener check or any HTTP/business write. Read-only diagnostic returned only PGOPTIONS (no value). The launcher temporarily removes only PGOPTIONS from its current PowerShell process and child simulation, restores it in finally, and still refuses other previously blocked runtime variables. It never changes Windows user/machine environment, existing server processes, or PostgreSQL configuration. After updating the candidate, repeat the tests and the launcher once only if the original attempt marker is absent (the launcher checks it). Expected PASS PGOPTIONS_ISOLATED when inherited; STOP remains binding for other blockers.

Ten reported checkpoints: fresh target/auth; six role logins/access; master data; opening capital and advance; purchase 7%/settlement/payment and duplicate protection; sale/receipt/expense reversal; warehouse movement/shrink/void; cash shift review and prior-period closure; reports/reconciliation; disable synthetic users and verify session revocation. Test users have random passwords held in memory and are disabled after a successful run. No credential output. Synthetic transactions and audit history remain in staging.

## Independent expected totals

| Item | Expected |
|---|---:|
| Physical purchase | 980 kg |
| Payable purchase weight | 911.4 kg |
| Purchase total | Rp 9,114,000 |
| Physical sale | 300 kg |
| Payable sale weight | 279 kg |
| Sale total | Rp 3,348,000 |
| HPP | Rp 2,790,000 |
| Stock remaining | 673 kg |
| Stock value | Rp 6,258,900 |
| Kulakan outstanding | Rp 300,000 |
| Purchase payable | Rp 7,614,000 |
| Sale receivable | Rp 2,348,000 |
| Cash | Rp 2,100,000 |
| Bank | Rp 9,000,000 |
| Monthly profit | Rp 392,900 |

Success requires PASS checkpoints 01–10 and final JSON scope STAGING_12G_SYNTHETIC_HTTP_ONLY, reconciliation=9 (all differences zero), completed=true, stage12GComplete=false, productionReady=false. Send screenshot of final JSON or STOP only (never passwords). If STOP, keep staging untouched and preserve the attempt marker and activity log; do not run again. Prior sandbox scenario provides a tested oracle, not evidence of live staging transactions.

## Remaining 12G gates after HTTP scenario PASS

Owner opens the staging desktop dashboard and confirms the above balances; inspect the actual daily log file, filter data, validate actual native Excel and PDF landscape/page/full-filter output, sample receipts and journal. Authenticated API role tests do not substitute for desktop role-menu UAT. Finalize a separate staging-only backup and restore target after review; compare counts, journal, reporting data and fingerprints, recover without touching source. Review recovery with operator and close outstanding Stage 11 desktop evidence. Only mark 12G complete when all required evidence is present; 12H production requires separate approval. No production, audit or ARUshop changes.
