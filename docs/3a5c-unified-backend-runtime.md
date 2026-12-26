# 3A.5C.4A.6 — Backend runtime configuration preflight

2026-12-26. Scope: isolated backend connectivity, not serving HTTP.

The customer adapters and server still pin their previous 3A.4B database.
Do not change those pins or start that server with a mismatched target.
The separate 3A.5C checker uses the same backend node-postgres pool factory
with five independently configured role connections to a single database:

- Host 127.0.0.1, port 5434, PostgreSQL 18
- Database kopra_test_3a5b_20261226
- Roles with the database prefix and suffix master_read, master_create,
  master_edit, master_status, auth
- Exact migrations 1–12 on all four master security views; auth verifies
  its own role-specific security view and identity in the same database.
- Every borrowed connection starts a READ ONLY transaction, verifies
  session/current role, server address/port/version, and view passed,
  rolls back, releases and closes. Failures abort the remaining checks.

No fallback to postgres, ARUshop, older database, or any sixth credential.
The checker does not alter credentials, schema, application data, bindings,
server startup or gateway privileges. No receivables query is enabled;
013 is still a separate unresolved gate. This is a Node driver preflight,
not an application login or HTTP acceptance test.

## Windows operator run

From the existing candidate checkout, after a fast-forward pull:
 
```powershell
cd D:\PROJECT\KOPRA
cd backend
npm ci
npm test
cd ..
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-unified-backend-runtime-3a5c.ps1
```

Provide the five already configured passwords in the prompted order.
The launcher sends them only through stdin to its Node child, does not
persist them or change their values, and clears its temporary references.
Plaintext necessarily exists transiently in the local process memory.
Keep the session private and do not post passwords or logs containing them.

Required final output: PASS: 5/5 backend PostgreSQL runtime pools (read-only, rollback).
Also record checkout SHA and npm test result. On any STOP, do not change
other databases or loosen view/manifest/role gates.

Next only after this evidence: explicitly align customer adapter and server
target gates under the same candidate configuration; then test HTTP and UI
with real data in the sandbox. Preserve existing candidate and ARUshop.
013 and receivables actual-data activation remain independent gates.
