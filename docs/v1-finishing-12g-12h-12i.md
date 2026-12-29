# KOPRA V1 — finishing 12G, 12H, 12I (Windows local)

Scope: existing Windows PC, desktop-only local access, KOPRA standalone. Preserve staging, original sandbox and ARUshop. Never reuse their data or credentials in production. This candidate contains preparation and staging verification tools, NOT a deployable production adapter. No stage is complete solely because static/unit tests pass.

## 12G: complete remaining staging gates

Actual operator simulation passed all ten checkpoints and nine reconciliations. Retain financial history, disabled synthetic employees, and the original attempt marker. Never replay the fixture.

### 1. Desktop reports (keep KOPRA staging HTTP running)
From the existing KOPRA staging clone, pull only from build/kopra-v1. No loaded server files are changed by this candidate.
```powershell
cd D:\PROJECT\KOPRA-V1-STAGING
git status --short
git pull --ff-only origin build/kopra-v1
node --test backend/test/v1-staging-backup-restore.test.js backend/test/v1-staging-monitor.test.js
```
Stop on tracked changes, pull failure or test failure. Open http://127.0.0.1:3100 in Chrome as staging Owner and Ctrl+F5. Dashboard expected: cash 2,100,000; bank 9,000,000; stock 673 kg; inventory 6,258,900; kulakan 300,000; payable 7,614,000; receivable 2,348,000. December 2026 revenue 3,348,000 and profit 392,900 (use December monthly report if current month rolls over). Capture dashboard and monthly report.

In Pembelian > purchase-receipts reset filter and load. Expect one VALIDATED grade A receipt (gross 1000 kg, tare 20 kg, net 980 kg, payable 911.4 kg, total 9,114,000, paid 1,000,000, offset 500,000, outstanding 7,614,000) and one VOIDED grade B receipt (100 kg, historical 930,000, outstanding 0). Export Excel halaman and Grade A Excel semua hasil filter, preserving the untouched original files. The existing offline validator is deliberately narrow and checks fixture IDs; confirm KPR-00001 and KPR-00002 are present before using it. Save as kopra-stage12g-page.xlsx and kopra-stage12g-grade-a.xlsx in Downloads. Open without saving edits.
```powershell
node .\backend\src\build-v1\desktop-export-audit.js "$HOME\Downloads\kopra-stage12g-page.xlsx" "$HOME\Downloads\kopra-stage12g-grade-a.xlsx"
```
If identifiers differ, do not edit export or relax validator: review originals. PDF report all/unfiltered and filtered page (A4 landscape, all pages, headers/footers off), purchase receipt and sale invoice (A4 portrait); check no blank/cut-off pages. Upload only synthetic exports, not raw financial DB or passwords. Desktop role-menu and earlier outstanding Stage 11 evidence must be separately reviewed; HTTP role simulation is not desktop UAT. Do not re-enable the old fixture accounts or create transactions automatically.

### 2. Backup and logical restore rehearsal
After exporting, log out/close staging browser and stop ONLY the foreground KOPRA staging HTTP process with Ctrl+C in its own terminal; keep PostgreSQL staging 5437 running. Do not stop any other process. No manual transactions. From the staging clone:
```powershell
.\scripts\audit-kopra-v1-staging-backup-restore.ps1
```
Confirm BACKUP_STAGING_ONLY. Enter the existing postgres password for staging 5437, NOT Owner or runtime. Runner checks exact cluster/PID, loopback, zero HTTP listeners on 3100, clean checkout, prior simulation marker and protected local-profile backup path (trusted owner/ACL reviewed, not encrypted). It connects using fixed identity and marker, expects the 14 migrations and exact staging fixture balances, uses a consistent read-only source snapshot, compares all table digests/counts, sequence state, catalog/role metadata, 9 zero reconcilations and balanced journals. Creates a single new admin-only database in the dedicated staging cluster and verifies source and archive unchanged. No source writes, drops, role changes or automatic resets. Retains archive and evidence in %LOCALAPPDATA%/KOPRA-V1-STAGING/backups. Never upload these files: they contain sensitive hashes or operational fingerprints. Only share final sanitized terminal JSON; if STOP retain everything and inspect, do not rerun.
Expected PASS 01–06, scope STAGING_12G_LOGICAL_SAME_CLUSTER_ADMIN_ONLY, completed=true, restorePrivate=true, sourceUnchanged=true, manifest 1–14, reconciliation=9 and unbalanced=0. Fixture month is December 2026. A logical restore on the same staging cluster is NOT recovery from disk/host failure, NOT a running restore app and NOT production backup evidence. Source roles remain shared within the dedicated staging cluster, restored DB is private and must not be connected to the app. Independent encrypted recovery target/restore remains required before production (12E), including backup retention, documented recovery time and loss targets.

### 3. Monitoring rehearsal
After backup, use existing npm run dev in staging to resume only the existing staging cluster if needed and HTTP 3100; follow existing prompts. Never rerun init/migration/bootstrap. Run this from a second terminal with no manual transactions:
```powershell
.\scripts\check-kopra-v1-staging-monitor.ps1
```
Confirm MONITOR_STAGING_ONLY; use existing staging Owner login password. It checks staging identity, health, exact fixture dashboard, December monthly report, trial balance and 9 reconciliations, daily WIT log counts for server errors/access denials, D: free disk, local backup metadata/size and age. No transactions, notification sends, repair or service changes. Thresholds proposed: disk under 10 GiB, backup absent/24h old, log near cap, server errors or denied requests -> human review (401/403 during simulation expected). Backup age check is metadata/size only, not another hash/restore. No production scheduling; report sanitized JSON only.

## 12H: read-only target preflight and production release gates
Can run OS-only check while staging is up; no database, services or file changes:
```powershell
.\scripts\check-kopra-v1-production-target.ps1
```
Proposed production only: D:/PROJECT/KOPRA-V1-PROD, D:/PROJECT/kopra-production-pg18, kopra_prod_v1, 127.0.0.1:5436 and 127.0.0.1:3099. Clear ports/paths do not reserve them or prove readiness, and an occupied target must never be removed. Do not point staging or legacy sandbox adapters at production. Existing guards explicitly deny production.

Before activation:
- Close 11A–11N and 12A–12G outstanding evidence, reviewed immutable release SHA/PR and reproducible Node/PG locked build, operator manual and reviewed role policy.
- Review production-specific cluster init/security, schema/migration replay with exact manifest, bootstrap Owner and separate strong unique restricted runtime roles, gateway identity guards, production service/launch and activity logs; use separate new empty database/cluster and verified private ACL. Never carry synthetic data or 3-character staging credentials to production.
- Local-only loopback; approve local transport/session security policy, no inbound LAN/VPS exposure. Production network use requires separately reviewed HTTPS/firewall policy.
- Verified independent encrypted backup and restore rehearsal, RPO/RTO and retention approved, designated recovery/rollback owner. Review rollback as stop production writes and preserve evidence, never overwrite existing data.
- Agree genuine opening stock by grade/gudang, starting cash/bank, payable/receivable, chart and opening journal separately; require balanced verified opening data. Do not fabricate amounts.
- Explicit operator go-live approval after all gates pass. Do not launch production by changing a port or copying staging. Review and preserve prior environments.

## 12I: production monitoring operating procedure (pending deployment)
Define an owner and schedule; daily health, disk headroom, backup age, journal and reconciliation, error/denial counts. Review denied access separately from expected login failures. Suggested pending approval: backup daily at closing (RPO up to 24h, RTO target separately agreed and measured), encrypted independent backup with 30-day retention subject to operational needs, check restore periodically; no automatic deletion without approval.
If outage, balance discrepancy, stale backup or disk alert: stop new production transactions, preserve journal and logs, notify designated operator, diagnose only KOPRA, validate backup and recover on separate reviewed target before resuming. No auto-reset, data overwrite, permission relaxation or ARUshop service action. Production monitoring implementation and actual scheduled check/alert are not yet complete; staging monitor is rehearsal only.
