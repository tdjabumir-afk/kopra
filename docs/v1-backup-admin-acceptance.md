# KOPRA V1 — administrator backup acceptance and release handoff

This procedure supplements v1-finishing-12g-12h-12i.md. It contains general operating instructions only. Do not publish local account names, group memberships, permissions listings, logs, credentials, archives or recovery evidence files.

## 1. Verify backup directory before stopping staging
Use the normal staging operator account in the dedicated KOPRA checkout. Keep staging HTTP running and do not perform synthetic writes again.

```powershell
cd D:\PROJECT\KOPRA-V1-STAGING
git pull --ff-only origin build/kopra-v1
node --test backend/test/v1-staging-backup-folder.test.js
.\scripts\check-kopra-v1-backup-folder.ps1
```

The new diagnostic only reports boolean/count status, never changes ACLs, starts/stops services, connects to databases or opens backup contents. It checks a stricter acceptance criterion than the old backup runner: protected folder, trusted owner, no extra access rules, full inheritable owner/operator, SYSTEM and Administrators permissions. Expected ready=true, extraRules=0; backupCompleted and productionReady remain false. Source-level tests are not Windows execution.

If not ready, an authorized Windows administrator must review the dedicated folder only in File Explorer (enter %LOCALAPPDATA%\KOPRA-V1-STAGING\backups in the address bar; Properties > Security > Advanced). The administrator should verify the actual staging operator retains access, SYSTEM and Administrators retain access, and new files and child directories inherit the approved private access rules. Do not change parent ACLs, system/group policy, membership, privileges, other applications, database or service permissions. Do not override a permission enforced by organizational or system policy. If the operator cannot obtain an approved private location under this policy, stop and agree an alternative private backup volume/path and update the backup and monitoring adapters together before use. Do not run the application/backend or database with elevated privileges.

Re-run the diagnostic in the normal staging operator terminal. Do not export or upload permissions listings; send only its boolean/count summary.

## 2. Logical staging restore
Finish desktop reports and preserve original Excel/PDF exports as described in the finishing runbook before stopping HTTP. When the folder diagnostic passes, close the browser and stop only the foreground KOPRA staging HTTP terminal. Verify PostgreSQL staging 5437 remains running, HTTP 3100 is absent. Run the existing guarded backup wrapper under the normal operator account; do not change its guard or invoke the Node runner directly. Confirm BACKUP_STAGING_ONLY and enter existing staging postgres credentials privately. STOP is not permission to retry or reset; preserve any artifacts and review phase first.

Accept only the sanitized success summary with completed, sourceUnchanged, restorePrivate true, manifest 1–14, 9 reconciliations and unbalanced=0. This is a logical same-cluster restore, not independent disaster recovery. Do not upload the archive or detailed evidence file.

## 3. Release handoff
Before creating the production application/cluster review all remaining stage 11 and 12 evidence and release-specific adapters. Independent encrypted recovery target, backup/restore rehearsal, retention, RPO/RTO and actual opening balances remain acceptance gates. Production must use its own strong unique credentials, new database, fixed loopback target and separate protected paths. Never copy staging fixtures to production. The OS-only target discovery is not a reservation or deployment. The staging monitor is not a deployed production monitor. Preserve ARUshop, original sandbox and staging. Do not activate real transactions until the operator signs off on verified results.
