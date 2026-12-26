# 3A.5C.4A.3 — Candidate compatibility
2026-12-26
Proposed common isolated target: kopra_test_3a5b_20261226, PostgreSQL 18, loopback port 5434. Existing 3a4b candidate preserved. Selection is design-only, not activation.
| Module | Current target | Gate |
|---|---|---|
| Customer read | 3a4b | v_master_read_security, exact 1–12 |
| Village | 3a4b | same read gate |
| Create | 3a4b | v_master_create_security, exact 1–12 |
| Edit | 3a4b | v_master_edit_security, exact 1–12 |
| Status | 3a4b | v_master_status_security, exact 1–12 |
| Auth | configured database | v_auth_security, session identity |
| Receivables | 3a5b | restricted runtime identity and separate manifest/ACL |
Customer server also checks all five pool identities before serving. Current modules are not compatible with a shared 3a5b target as written. No cross-database IDs or relaxation of existing gates.
Next: read-only catalog evidence of the common candidate baseline and security views, then review migration approval and compatibility before any live wiring. No changes to SQL, role permissions, credentials, database or active server.
