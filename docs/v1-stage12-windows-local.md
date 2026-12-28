# KOPRA V1 — Stage 12A/12C Windows local release preparation

2026-12-28: operator selected current Windows computer, local desktop access only. KOPRA stays separate from ARUshop/POS; no opening LAN ports, no changes to ARUshop, no use of its databases/credentials/backups. Preserve audit sandbox 5434/3098 and all history. These are proposed targets, not a provisioning permission.

| Resource | Existing sandbox (preserve) | Proposed staging | Proposed production |
|---|---|---|---|
| App folder | D:/PROJECT/KOPRA-V1-AUDIT | D:/PROJECT/KOPRA-V1-STAGING | D:/PROJECT/KOPRA-V1-PROD |
| PG18 cluster | D:/PROJECT/kopra-audit-pg18 | D:/PROJECT/kopra-staging-pg18 | D:/PROJECT/kopra-production-pg18 |
| Database | kopra_test_v1_build | kopra_stage_v1 | kopra_prod_v1 |
| DB port | 5434 | 5437 | 5436 |
| HTTP port | 3098 | 3100 | 3099 |
| Bind | 127.0.0.1 | 127.0.0.1 | 127.0.0.1 |

Ports are proposed; absence of listeners is not reservation. Recheck identities, paths, disk, permissions and ports immediately before an approved creation. No shared cluster, no shared roles or passwords. Do not reuse the sandbox password or data.

## First operator run — no DB connection or mutation

From clean build/kopra-v1 checkout:

```powershell
cd D:\PROJECT\KOPRA-V1-AUDIT
git status --short
git branch --show-current
git pull --ff-only origin build/kopra-v1
node .\scripts\check-kopra-v1-release-source.mjs
.\scripts\check-kopra-v1-deployment-readiness.ps1
```

Run pull only if clean and expected branch. First script compares HEAD to local remote-tracking ref (not a live remote check), verifies Node 24 and tracked lock/test paths, runs fixed 12 previously reviewed source/unit/mock test files (expected at least 62 pass, zero fail/skip/todo/cancel), computes lockfile SHA256. It does not install packages, run database migrations or start services. Second checks only proposed path presence and local TCP listener table, required tools and free disk. It does not create folders, alter services or connect to a database; no automatic repair if STOP. Send only JSON summary (no secrets). Source and OS PASS do not authorize deployment.

## Next gates (in order, no activation by these scripts)

1. Resolve pending Stage 11 evidence: Owner/Gudang partial and four other role login/read menus, cleanup of disposable accounts, final original Excel page, PDF A4 landscape/filter/page and individual documents. Operator confirmed nominal formatting working; this is operator report, not complete visual UAT. Review 11A–11K/11N and explicit production readiness; full repo test and review still required.
2. Review production and staging implementation separately: current candidate start/provision/gateway guards hardcode the sandbox. Do not relax them or point them at another cluster. Prepare isolated entrypoints, target identities/markers, restricted roles, migration replay with exact manifest and preservation of current guards. Local-only access must bind loopback; firewall/network and HTTPS policy must be reviewed before any remote change.
3. Approve staging provisioning after OS preflight, source review, storage check and separate credentials. Fresh test-only staging, never clone existing synthetic records into production. Use operational simulation in v1-finishing-deployment-readiness.md, independent financial oracle and 9 reconciliations; exercise all six roles with genuine desktop flow, validate journal, stock, payable/receivable, report exports and backup/restore. If partial failure, stop/inspect and retain evidence, no automatic reset.
4. Only after staging and release review, approve production provisioning with separate new empty cluster/database, restricted roles, unique strong credentials, private encrypted backup and tested restore; separately approve opening balances and real data onboarding. No production transactions until sign-off.
5. Local-only HTTPS decision must be explicit, not claimed passed. No inbound LAN/firewall or VPS setup in current scope. Document monitoring, recovery and operator rollback; deploy production only from reviewed immutable release commit.

No live production/staging run is performed by this package. Status is preparation of 12A and 12C, not complete 12A/12B/12G or go-live.

## 12C approved operator step — initialize staging cluster only

Source preflight actual Windows at `0995ff4360fbbc9afbf28229533a83a37d04af43`: 62/62 PASS, Node v24.18.0, OS proposed targets clear. This does not certify production or close pending Stage 11 review. The following limited step is opt-in with an explicit local confirmation; it must not provision production or start the staging server.

```powershell
cd D:\PROJECT\KOPRA-V1-AUDIT
git status --short
git pull --ff-only origin build/kopra-v1
node --test backend/test/v1-staging-cluster.test.js
.\scripts\prepare-kopra-v1-staging-cluster.ps1
```

Run only if expected branch and clean tracked checkout; stop if pull/test fails. Type `STAGING_ONLY` only when ready to create the new test-only cluster at `D:/PROJECT/kopra-staging-pg18`. Use a separate strong password in the native initdb prompts, never send it to chat or reuse any existing credentials. PG18 initdb creates only the default cluster databases; `kopra_stage_v1` and the app directory are not created. Script checks path absence, reparse points, local listener table, PG18 version, disk, checkout, and SCRAM HBA rules; configures an explicit IPv4 loopback 5437. It does not start postgres, reserve a port, run migrations, register a service, or touch other installations. If any error or target already exists, retain the folder and do not start, reset or rerun until inspected. Do not run any native startup instructions. Send only final JSON or sanitized error. Expected scope `STAGING_CLUSTER_INIT_ONLY_NO_START`, clusterConfigured=true, serverStarted=false, applicationDatabaseCreated=false, productionReady=false. Test-only locale C / UTF8; actual Windows execution and permissions not yet verified. Three static regression tests passed; these are not a PowerShell execution or live PostgreSQL test. Next: review stage-only startup identity/ACL and independent migration entrypoint before any start or application database creation.
