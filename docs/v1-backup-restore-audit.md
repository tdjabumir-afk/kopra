# KOPRA V1 — 11L logical backup and restore audit

Scope: **test-only KOPRA**, not production, not ARUshop, not a physical disaster recovery test. This rehearses recovery to a different database in the existing isolated PG18 cluster. No new server/port or role is created, no existing database is overwritten, no application runtime is pointed at the restore. PostgreSQL cluster roles are shared; their flags/memberships and object ownership/ACL are checked, but global roles/passwords, server config, DPAPI, WAL/PITR, encryption at rest, and recovery to a new cluster are NOT included. The dump includes application user verifiers and all source DB data: keep it private, preferably on an encrypted local drive. Never send the archive or credentials to chat/Git. The script does not encrypt the archive.

## Prerequisites

- From the **build/kopra-v1** checkout, record `git log -1 --oneline`. Node 24 and the existing backend dependencies; PostgreSQL 18 pg_dump and pg_restore executables.
- Stop only the KOPRA HTTP 3098 process (Ctrl+C in its own console); keep the audit PostgreSQL 5434 cluster running. Close any other client using source KOPRA. Do not stop/change ARUshop or any other PostgreSQL instance. No concurrent writes while audit runs.
- Only the previously audited synthetic fixture is supported: source `kopra_test_v1_build`, TCP 127.0.0.1:5434, exact marker and cluster D:/PROJECT/kopra-audit-pg18, PostgreSQL 18, manifests 1–14, exact audited balances and December 2026 revenue/profit. If fixture changed, STOP and review; never reset data to force the oracle.
- Enough space for archive, separate DB and temporary sort operations. Ensure local profile backup location is protected and not shared. Administrator password is the existing **postgres sandbox** password (not Owner). No password in command line/source or output.

## Run once

```powershell
.\scripts\audit-kopra-v1-backup-restore.ps1
```

If PG18 binaries are installed elsewhere, pass `-PgBin` with the absolute PG18 bin directory. Enter TEST_ONLY only after checking the above. The script validates source identity, tool versions and scope; obtains a read-only repeatable-read snapshot, fingerprints every ordinary table row using deterministic sorted SHA-256 row digests (counts including duplicates), sequence state and selected catalog/ACL definitions, and verifies independent fixture balances/9 exact named zero differences and balanced nonempty journals. Unexpected schemas, foreign servers, subscriptions/publications, event triggers, large objects or unsupported relation types stop the audit.

A full custom-format pg_dump uses the exported source snapshot, with no schema/data exclusions; source is re-fingerprinted before restore and again at the end. It checks archive SHA-256 then creates a unique new database `kopra_restore_11l_...` from template0 with connections disabled, removes PUBLIC database privileges, marks it as private restore and enables connections only after checking locale. It validates the new target and denies CONNECT to non-superusers, uses pg_restore with ownership/ACL intact and single transaction / exit-on-error, no --create or --clean, then compares source/restore fingerprints, sequence state, selected catalog definitions and role metadata, exact financial results and journal balance. The restored database is deliberately not a runtime candidate and does not have the source's database-level CONNECT ACL; object ACLs are compared. Database-level settings/comment/ACL are not a complete equivalent recovery. No synthetic writes on the restore. Shared roles are not re-created or modified. The script retains both archive and restore DB (success or failure); no automatic cleanup or retry.

Local evidence: `%LOCALAPPDATA%\KOPRA-V1-AUDIT\backups\<restore-name>\kopra-v1.dump` and `audit-evidence.json` (table counts/hashes, metadata hashes, synthetic finance results, SHA-256; no passwords or raw row data). A STOP may leave a partial archive/database; preserve it for review, never delete/reset or rerun blindly. Only share the console PASS/STOP summary, not the archive or secrets. A final completed:true with all six PASS gates and 9/9 reconciliation is evidence for this rehearsal only. Source can be restarted with the original launcher after the audit returns. Separate-server recovery and production backup policy require their own reviewed rehearsal.
