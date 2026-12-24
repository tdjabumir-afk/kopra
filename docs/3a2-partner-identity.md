# KOPRA 3A.2 — candidate validation of partner identity

## Scope
The existing audit database **kopra_test_audit_20261224**, port 5434, remains at migrations 1–6. Its running report/auth backend requires exactly that version. Do not run candidate 007 against it or against ARUshop. Candidate 007 is deliberately outside database/migrations and only runs against the new empty database **kopra_test_3a2_20261225** on the isolated PostgreSQL 18 cluster D:\PROJECT\KOPRA-AUDIT-PG18, port 5434. No password rotation, backend restart, production migration, or write HTTP API in this stage.

## Decisions
- New generated codes: PTN-00001 (PETANI), PGL-00001 (PENGUMPUL), PBL-00001 (PEMBELI). Three independent bigint sequences, minimum five digits, no cycling. Gaps after rollback are expected; codes are identifiers, not invoice counters.
- Existing code strings are retained; case-insensitive uniqueness and no whitespace/blank codes. On migration, fail on anomalies rather than silently rewrite. Skip reserved existing codes atomically.
- Code, ID, kind, and created_at are immutable; use soft deactivation, not DELETE/TRUNCATE. A person is not deduplicated by name or phone alone.
- OWNER/ADMIN only in candidate owner-invoked SQL functions; no direct grants to API/AUTH/PUBLIC. Later write API must derive actor from authenticated session, not user body. No change to existing report/auth backend roles.
- Name required, max 160; optional phone max 40 and bank account max 100 (no rigid local numbering format); credit limit bigint rupiah, only PENGUMPUL may have nonzero limit. FK ensures valid village if supplied.
- Update cannot reduce credit limit below outstanding plus pending/approved obligations, or deactivate when pending/approved advances exist. Deactivation with disbursed balance preserves history and existing repayment path. Audit event logs field-change flags and old/new active/limit, not raw contact or bank data.

## Windows validation
From feature/kopra-3a2-partner-identity, run:
~~~powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-partner-identity-3a2.ps1
~~~
This uses the existing encrypted DPAPI vault; verifies the existing audit target READ ONLY, creates only the new candidate database, replays baseline 1–6 and tests, applies candidate 007, then tests SQL 8/8, API/AUTH ACL, existing financial smoke and reports, 6 simultaneous create requests in distinct connections, and checks rollback. The candidate schema stays in the new database; all synthetic row fixtures rollback. Sequences and identity numbers may skip values, including during tests. New baseline API/AUTH roles for this candidate have no passwords configured and no direct master write rights.

If setup has previously created the candidate database, run the same command with -Resume only for that database; resume accepts complete baseline 1–6 or candidate 1–7; anything else stops. No automatic drop/truncate/reset. Send screenshots on failure, never credentials.

Expected final line: PASS: KOPRA 3A.2 candidate SQL, ACL, finance regression, 6/6 concurrency; existing backend unchanged.
The feature is not production-ready and is not enabled on the running audit backend. A subsequent stage must safely advance the backend version contract and establish authenticated write permissions before promoting candidate 007 into the normal migration chain.
