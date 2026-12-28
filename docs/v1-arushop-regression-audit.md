> **Keputusan operator 28 Desember 2026 — DIGANTIKAN.** KOPRA dan ARUshop/POS wajib memiliki backend, database/cluster PostgreSQL, repository, konfigurasi, akun, dan backup terpisah. Dokumen di bawah hanya arsip rencana lama; jangan jalankan prosedur integrasi, restore ARUshop, preflight 5435, atau migrasi lintas sistem. Lihat `docs/v1-standalone-deployment.md` untuk rencana berlaku dan ROADMAP.md pada branch main.

# Stage 11M — ARUshop regression on isolated copy

## 11M.1 — Discovery only (current gate)

The operator has not confirmed an approved restored ARUshop copy exists. Do not open a
database connection, initialize a cluster, restore a dump, or start/stop services yet.
Leave ARUshop and the KOPRA 5434 audit and 11L restore untouched.

From the KOPRA candidate checkout on Windows:

```powershell
.\scripts\check-kopra-arushop-copy-readiness.ps1
```

This checks only the expected PostgreSQL 18 executable paths, dedicated cluster directory
and PG_VERSION file presence, and the OS TCP listener table for port 5435. It does not
read database contents, open a DB connection, inspect passwords, or make changes.
The PG_VERSION filename and listener cannot establish PostgreSQL identity or isolation.
Even CANDIDATE_PRESENT_IDENTITY_UNVERIFIED is not a pass and not authority to connect.

Return only the JSON console summary. If an authorized backup already exists, provide
its local filename/path and whether it is logical/custom-format; never upload its
contents, credentials, connection strings or business records. If no backup is available,
pause for an operator-approved backup plan. No automatic source connection.

## Subsequent gates (not executed)

1. Approve the backup provenance, data sensitivity and local custody. Prepare/verify a
   private independent PostgreSQL 18 cluster at 127.0.0.1:5435 with data directory
   D:/PROJECT/kopra-integration-pg18, DB kopra_arushop_copy_v1. Review restore content and
   dependencies, external services, extensions, roles/ACL and isolation before restore.
   No overwrite or deletion of existing clusters or databases. No reused source secrets.
2. After the operator verifies the restored copy, use the existing guarded read-only
   metadata preflight in docs/v1-integration-deployment.md. Keep snapshots outside Git.
   Check reserved schema/role collisions, database/cluster identity and manifest.
   Add/review independent row count, row digest and sequence state baseline before
   migration; metadata alone does not prove data preservation.
3. Review exact running ARUshop revision, configuration, dependencies and test suite;
   repository master is not evidence of the deployed version. No external integrations,
   production credentials, real payment, messaging, or background jobs in the rehearsal.
   Review copy-specific KOPRA migration/runtime adaptation independently; do not replay
   standalone 5434 migrations on 5435 or alter existing ARUshop ACL.
4. Rehearse only reviewed integration on the approved copy. Compare before/after
   non-KOPRA metadata, row counts/digests, sequence state and accounting/stock invariants
   before any functional writes; any unexplained change is a blocker. Keep evidence.
5. Execute controlled ARUshop regressions against the isolated application/database:
   Kios login, checkout/reservation and payments; Driver dispatch, multistore pickup,
   delivery and cash handover; Toko order/ready/catalog; POS sale and stock consistency;
   financial reports and reconciliation. Use approved synthetic fixtures and a separate
   baseline/expected changes for transactional tests. Verify existing routes and data
   remain correct; test KOPRA separately and check no unexpected cross-system events.
6. Record actual runtime revisions, PASS/FAIL evidence and known exclusions in ROADMAP.md.
   Stage 11M stays unchecked until the actual copy-backed regressions pass. No deployment
   or production migration is authorized by this audit.

See also docs/v1-integration-deployment.md for the architecture and target-specific gates.
