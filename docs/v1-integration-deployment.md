> **Keputusan operator 28 Desember 2026 — DIGANTIKAN.** KOPRA dan ARUshop/POS wajib memiliki backend, database/cluster PostgreSQL, repository, konfigurasi, akun, dan backup terpisah. Dokumen di bawah hanya arsip rencana lama; jangan jalankan prosedur integrasi, restore ARUshop, preflight 5435, atau migrasi lintas sistem. Lihat `docs/v1-standalone-deployment.md` untuk rencana berlaku dan ROADMAP.md pada branch main.

# KOPRA V1 — Stage 10 integration design and deployment decision gates

Status: design/preflight source ready for final audit; not live integration or activation. Only KOPRA repository has changed.

## 1. Target architecture (proposed, not activated)

The agreed destination is *one PostgreSQL database, one backend* with ARUshop, POS and KOPRA logically separated. The existing ARUshop database remains authoritative for its own data. KOPRA owns a distinct `kopra` schema (identities, partners, receipts, advance receivables, warehouse and lots, sales, general ledger, audit, migrations). No renaming/reusing ARUshop/POS tables, no cross-schema foreign keys or cascading deletes, no cross-system cash/stock/ledger writes. Similar business names do not mean the same record. Do not infer an ARUshop table name or schema from KOPRA source.

Current candidate is **standalone**, fixed to `kopra_test_v1_build` at loopback 5434 and HTTP 3098. Its existing `/api/v1` endpoints deliberately are not mounted in ARUshop. Proposed integrated routing prefix `/api/kopra/v1/` (confirm free on approved copy), a dedicated KOPRA module and separate pools for auth/read-write gateway; do not share ARUshop auth tokens or grant KOPRA access to its tables. Role names and security-definer owners scoped to KOPRA and DB identity; explicit schema qualification and search_path; KOPRA-only migration manifest; no change to existing ARUshop route, auth, POS, checkout, driver, inventory, payment/cash or migration configuration until separately reviewed.

No existing business data is migrated, copied into KOPRA, or matched automatically. If future shared master data is required, define explicit ID mapping/permissions and reconciliation in a separately approved integration contract. Never couple cash balances or inventory between businesses.

## 2. Stage 10A–10J evidence plan

| Stage | Prepared design / procedure | Final evidence required |
|---|---|---|
| 10A Backup | Operator supplies approved encrypted copy/backup and checksums, no direct source connection from KOPRA script. Retain independently restorable backup. | Restore to separate integration cluster, record source-approved scope, logical backup/restore verification, counts/checksums, no exposed secrets. |
| 10B Conflicts | Read-only metadata preflight inventories schemas, relations, columns, constraints, indexes, triggers, functions, types, policies, extensions, ACL, role/settings/memberships. Refuses reserved `kopra` namespace/roles already present before migration. | Baseline hashes; inspect collision and role grants on copy; no unexpected DDL/ACL/data drift. |
| 10C Schema | KOPRA source uses `kopra.*`, isolated roles and migrations. | Review all schema/definer dependencies, no cross-schema FK, no cross-system data access. |
| 10D Sandbox migration | Standalone replay 001–014 prepared for 5434. Separate integration copy rehearsal needs explicitly reviewed retargeting. | Repeatable rehearsed migration on 5435 with target-specific guards, rollback/restore proof, no direct application of standalone 014 to shared DB. |
| 10E Database/backend integration | Proposed distinct KOPRA route/pools/session contract in one backend. | Exact ARUshop source/route and DB compatibility review on copy, isolated KOPRA role logins, no existing route or behavior regression. |
| 10F Kios | Keep checkout, reservation, login, order details, driver chat, payment/cash and inventory behavior. | Read-only before/after inventory plus actual isolated kiosk smoke, checkout/reservation race, order and payment regression. |
| 10G Driver | Keep dispatch and multi-store pickup/delivery, chat, location and cash handover. | Isolated driver login, queue, pick/drop, route, cash obligations and duplicate protection. |
| 10H Toko/POS | Keep catalog/stock, packing/ready, POS sale and reservations. | Isolated checkout/store/POS concurrency, payment and stock reconciliation, no data loss. |
| 10I KOPRA | Guarded V1 source and synthetic audit fixture, all roles and candidate operations. | Live HTTP/SQL/browser tests, exact gram/rupiah, financial, permission and backup/restore audit. |
| 10J Integrity | Compare approved baseline and after inventory; all non-KOPRA definitions/ACL expected preserved. | Compare metadata and independent actual data checksums/row counts and accounting invariants; no foreign keys crossing schema boundary. |

## 3. Restore-copy preflight (only during the final audit)

**Proposed dedicated copy target** (not an existing service claim): PG18, `127.0.0.1:5435`, cluster `D:/PROJECT/kopra-integration-pg18`, database `kopra_arushop_copy_v1`, admin postgres. This is distinct from KOPRA's 5434 cluster and ARUshop's existing cluster. An authorized operator restores a backup into this isolated copy, verifies database identity, then applies the exact database marker `ARUshop copy isolated for KOPRA V1 compatibility only` **only on that copy**. The preflight never creates cluster, database, marker or role; refuses the original, remote hosts and any other port/name/location.

After the copy is prepared, use the following commands from KOPRA root (not during source build):

```powershell
.\scripts\inspect-kopra-arushop-copy.ps1 -OutputPath 'before.json'
```

Keep baseline on the local audit machine; no raw data, function bodies or passwords in snapshot output. Queries execute in REPEATABLE READ READ ONLY; hash each metadata category in deterministic order and store count/digest, copy identity hash, reserved role count, KOPRA schema presence and cross-schema FK count. A baseline with KOPRA schema or reserved role prefix already present is a STOP, not permission to remove it.

After a separately reviewed migration rehearsal on the **same copy**, collect a new file and compare offline:

```powershell
.\scripts\inspect-kopra-arushop-copy.ps1 -OutputPath 'after.json'
node .\backend\src\build-v1\integration\preflight.js --compare before.json after.json
```

`NON_KOPRA_METADATA_UNCHANGED` is evidence for the selected catalog categories only. Adding explicit KOPRA-only CONNECT grants is excluded from the non-KOPRA database ACL comparison; existing grantors/grantees, including PUBLIC, must be unchanged. New role memberships crossing existing/KOPRA boundaries count as drift. Foreign keys between KOPRA and any other schema cause STOP. No proof of unchanged rows, function behavior, sequence values, trigger side effects, data integrity, or service health is implied by matching metadata. Review any change independently. Compare source-authorized data subset hashes/row counts offline, perform real ARUshop regression against copy-backed services, and verify no cross-system business events.

## 4. Rehearsal blockers and explicit design decisions

- The 001–014 standalone candidate is not an integrated migration artifact. Its exact name/cluster/role/manifest guards, role grants, database-level PUBLIC privilege changes and backend runtime gates are intentionally restrictive. Do not bypass using find/replace on production. After baseline inventory, create a separate rehearsal-only migration adaptation in KOPRA history with a precise copy manifest, diff every change, no drops or data conversions, and review deploy roles. Preserve least privilege, KOPRA-only migration history, protected definer ownership and no external references.
- PostgreSQL PUBLIC privileges apply to all roles; TEMP/CONNECT may be inherited in the shared database. Standalone V1 explicitly removes PUBLIC rights **only in its fresh standalone DB**. Applying that logic to ARUshop could break other apps. Shared rehearsal must inspect effective privileges and decide a reviewed least-privilege design; if reserved roles cannot meet the candidate ACL without changing existing access, STOP. Do not silently weaken gates or revoke existing rights. Keep standalone KOPRA until a separately approved design is tested.
- ARUshop backend code and integration runtime are not being changed under this objective. Its actual route prefix, schemas, migrations, role model and connection settings must be checked against an authorized source/backup at final audit. A single-backend integration patch can only be designed and reviewed against that baseline. No claims that existing ARUshop versions are compatible.
- Do not reuse 3-character passwords for writable financial systems. Test fixture role passwords remain local; separate roles, short-lived sessions, HTTPS and secret management required before production.

## 5. Stage 12 deployment (not authorized or performed)

1. Freeze verified source SHA and record every 11A–11N result, independent finance acceptance, DB ACL, migrations, browser/HP, backup-restore rehearsal, and regression on approved copy. Resolve all failures first.
2. Review shared architecture and actual integration migration/backend changes, existing data retention, and planned cutover/rollback procedures. Take and verify authorized backup, define downtime/rollback triggers and ownership of each step. Require user approval specifically for activation.
3. Deployment decision: if same-DB/one-backend integration not proven, do not merge into ARUshop or change production. Keep standalone candidate; no live transactions.
4. If approved later: apply reviewed migration only after preflight and backup/restore proof, deploy under secure credentials, run health/ACL/financial probes, verify all ARUshop services and KOPRA before opening access. Stop or roll back using reviewed plan; no automatic destructive rollback. Monitor errors, retries, reconciliation and backups. Stage 12 remains unchecked.

The integration design is prepared for audit. Backup, actual restore, compatibility rehearsal, data regression, production migration, backend merge and activation have not been performed.
