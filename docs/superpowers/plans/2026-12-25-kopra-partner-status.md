# 3A.3.5 Partner Status Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Activate/deactivate a partner through a narrowly scoped audited API without disturbing prior features or financial history.

**Architecture:** Separate SQL candidate migration and candidate HTTP service, preserving legacy executables and existing database. A dedicated integration runner uses fresh database and temporary restricted login roles; all financial fixtures roll back.

**Tech Stack:** PostgreSQL 18, Node ESM node:test, pg, Windows PowerShell.

**Spec:** docs/3a3-5-partner-status.md

## Global Constraints
- Target: kopra_test_3a35_20261225 / 127.0.0.1:5434 / D:/PROJECT/KOPRA-AUDIT-PG18. Migrations 1–11 only; no production, ARUshop, credentials, regular 001–006 or prior executables changed.
- Role OWNER/ADMIN only. New separate status role, no direct table access or financial writes. No DELETE. Preserve contact, identity, transaction history and existing reports.
- All blocked obligations exactly as specified; status-only patch. Evidence from local PostgreSQL before green check/merge.

## Review Focus
- Concurrent status/financial mutation: same advisory lock; one inconsistent operation must be denied, never an inactive partner with newly opened obligation.
- Idempotency replay after a later version returns original result; changed payload or action conflicts.
- Exact bigint ID/version never coerced to Number; invalid boolean strings rejected.
- Rejected or settled historic records do not block deactivation; rows remain.
- Financial fixture rollback covers shift, cash, stock, journals and obligation rows; no temporary passwords left.

### Task 1: SQL candidate gateway
**Files:** Modify database/candidates/007_partner_identity.sql, 008_master_read.sql, 009_master_create.sql, 010_master_edit.sql only for safe target replay; create database/candidates/011_partner_status.sql and database/candidate-tests/3a35_partner_status.sql.
**Interfaces:** `kopra.master_status_snapshot(p_actor bigint,p_id bigint) RETURNS jsonb` (allowlist id,code,name,kind,active,version); `kopra.master_set_partner_status(p_actor bigint,p_id bigint,p_key uuid,p_version bigint,p_active boolean) RETURNS jsonb` result {changed,replayed,data}. ACL view v_master_status_security. Use check_actor and existing version trigger; record_request action MASTER_PARTNER_STATUS. Use 23514 or 55000 internally for obligation mapped to 409, 40001 for stale.
- [ ] Write SQL tests first (including actual limited role call): active true version 1 -> false version 2; no-op version 2 unchanged; reactivate version 3; stale 40001; key reuse conflict 23505; every obligation blocker; historic rows retained; changed audit and idempotency counts exact; anonymous role denied 42501; status login UPDATE/DELETE denied; prior role ACL unchanged.
- [ ] Run SQL tests against isolated version-10 candidate; expected missing status gateway. If no PostgreSQL 18 locally, record gate as pending, never claim red/green runtime.
- [ ] Implement 011 using security-definer guarded search_path, no PUBLIC EXECUTE, independent actor validation, shared check_actor advisory lock, row version lock, scoped update(active), strict obligation checks from spec. In 007–010 only extend replay allowlist and dynamic role identifiers; preserve functions and legacy profile versions.
- [ ] Run SQL tests with 011 and record pass evidence; compare changed prior migrations to ensure replay-only changes. Commit.

### Task 2: Candidate HTTP server
**Files:** Create backend/src/partner-status.js, backend/test/partner-status.test.js.
**Interfaces:** `statusConfig({writePassword,authPassword})`, `parseStatus(body,key)`, `getStatus(pool,cfg,actor,id)`, `setStatus(pool,cfg,actor,id,parsed)`, `checkStatusDatabase(pool,cfg)`, `buildStatusServer(pool,cfg,auth)`. Use established auth and readTransaction; write transaction must validate exact target/ACL before gateway.
- [ ] Write node:test first: route GET binds [actor,id] with id '9007199254740993'; PATCH binds actor/id/UUID/version/boolean, rejects string boolean, extra keys, over-range bigint, non-UUID; owner/admin 200, anonymous 401, other roles 403; errors 404/409/503 sanitized, POST/DELETE 405; rollback on SQL failure, no bank/contact data. Assert previous API still denies status route.
- [ ] Run node --test backend/test/partner-status.test.js and observe missing implementation; add minimal code, rerun and verify pass.
- [ ] Run npm test from backend and record all test outcomes. Commit.

### Task 3: Acceptance runner and documentation
**Files:** Create backend/src/verify-partner-status.js, scripts/test-partner-status-3a35.ps1. Update docs/3a3-5-partner-status.md with command and exact expected result.
**Interfaces:** PowerShell -Resume only after confirmed clean candidate; credential vault existing target validated. Node verifier uses random temporary credentials, synthetic records, explicit phase labels, no secret or business data output.
- [ ] Write acceptance runner assertions: five prior target identity/versions 1–6/7/8/9/10 read-only; candidate 1–11 and login roles; all six RBAC roles, reactivation and no-op/replay, stale and same-key race; each obligation blocker, settled history; verify no finance fixture effects after rollback and report ACL 11/11 and reconciliation 9/9; cleanup all synthetic users/partners inactive, role secrets NULL, retain audit evidence. For fixtures using CASH open cashier shift and use same KASIR actor; prefer BANK with proof for rollback.
- [ ] Node syntax checks; validate PowerShell invocation and no destructive operation. Run full npm test.
- [ ] Open draft PR with scope and exact commit; update ROADMAP.md main 🟠 awaiting Windows test; provide commands. Expected final line PASS: KOPRA 3A.3.5 PARTNER STATUS API 10/10.
- [ ] On operator evidence matching PR head, verify 10/10 and full unit suite, then merge and mark ✅ candidate. No production activation.
