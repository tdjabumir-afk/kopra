# 3A.5C.4A.2 — Unified candidate alignment
2026-12-26 — design only.
Verified customer-server.js pins all five pools to statusDatabase and checks master, village, create, edit, status and auth gates. customer-read.js pins kopra_test_3a4b_20261226 and exactly migrations 1–12. receivables-db.js pins kopra_test_3a5b_20261226 and requires separate manifest/ACL acceptance.
## Decision proposed
Preserve both existing candidates. Select a common isolated candidate only after migration and security review; no cross-database actor or partner IDs, no direct production connection, no relaxation of existing gates.
## Acceptance
- Inventory all six pool identities and all gate dependencies; confirm exact expected manifest and schema compatibility.
- Verify authenticated actor and selected partner originate from the same database.
- Require migration 013 approval, manifest/ACL and runtime acceptance before any live wiring.
- Verify existing customer and village functionality, then HTTP summary/aging/card and UI error states.
- Preserve prior candidates and record evidence before marking complete.
No database, credentials, permissions, migration or server changes made. Selection of final candidate remains pending.
