# 3A.3.2 — candidate master read API

## Scope
New database kopra_test_3a32_20261225, PostgreSQL 18 / 127.0.0.1:5434 in D:\PROJECT\KOPRA-AUDIT-PG18. Existing kopra_test_audit_20261224 (001–006) and kopra_test_3a2_20261225 (001–007) are checked read-only and left unchanged. Baseline migration chain stays 001–006. Candidate 007 changes only its exact database allowlist to add this new candidate. Candidate 008 is outside normal migration chain. Existing executable legacy service/index/routes, port 3091, and ARUshop remain unchanged.

## API contract
Candidate module backend/src/master-read.js, distinct config profile port 3092 for a future launcher. Tests use temporary loopback port (OS-assigned) and do not start a persistent service. Version gate requires exactly migrations 1–8. No write API, no normal migration promotion, no deployment.

| Method/path | Behavior |
| --- | --- |
| POST /api/v1/auth/login | Existing auth module; strong temporary synthetic user password only |
| GET /api/v1/auth/me | Session profile |
| POST /api/v1/auth/logout | Revocation |
| GET /api/v1/health | Read-only candidate gate |
| GET /api/v1/partners | OWNER/ADMIN only, list/search, limit 1–100 default 50, offset 0–100000, stable ascending ID and hasMore |
| GET /api/v1/partners/:id | OWNER/ADMIN only, minimal detail + creditLimit and createdAt |

List fields: id, code, name, kind, villageId, village, island, active. Detail adds creditLimit and createdAt. IDs and credit rupiah are decimal strings; no telephone, bank account, hashes, raw finance data or direct customer table contents. Filter q (literal substring name/code, case-insensitive, max 120 chars), kind PETANI/PENGUMPUL/PEMBELI, villageId positive bigint, active true/false, limit and offset. Duplicate/unknown query keys rejected. Actor comes solely from verified session; no actor override. No PUT/POST/PATCH/DELETE on master endpoints. No reports route in this candidate service. Auth uses existing scrypt and token revalidation, not legacy internal report token.

## Security
New _master_read login has only gateway EXECUTE and boolean/versions view SELECT, no direct table/column, sequence or write-function access. Gateway owner _master_read_owner is NOLOGIN non-superuser and has limited column SELECT grants only. Two SECURITY DEFINER functions use qualified objects and fixed safe search_path, check active OWNER/ADMIN inside SQL as well as HTTP, and are not PUBLIC executable. List search uses bound parameters and literal strpos, not dynamic SQL. Existing API/AUTH role privileges independently checked. No role connects as postgres from the HTTP handler.

## Local run
~~~powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-master-read-3a32.ps1
~~~
Requires existing DPAPI local admin credential and previous two databases. Runs existing and new Node tests first, then creates only separate candidate (baseline 001–006 plus candidates 007 and 008). Real test runner uses random strong temporary SCRAM passwords for candidate _auth and _master_read and random strong passwords for six synthetic role accounts. No new passwords to type or store. Neither old credentials nor old databases are changed. Only synthetic fixtures (three partners, two villages, six user role test accounts); no live business data. After successful or caught failed tests, closes temporary HTTP service and pools, disables synthetic partners/users, removes candidate temporary role passwords, checks reconciliation. Rows remain inactive for audit; identity codes/sequence gaps are intentional. If interruption causes cleanup failure, stop and send screenshot; no automatic deletion/reset. If candidate exists and previous run finished or failed before provisioning, use -Resume; verifies exact baseline and blocks active/unexpected fixtures or existing role passwords. No DB drop/truncate.

Acceptance: source test 9/9, legacy unit regression (previous 23) with new tests, runtime API 9/9 for actual candidate role connections, login OWNER/ADMIN and denied four other roles, search/filter/pagination, literal injection, minimal detail and precise bigint, direct table/function access denied, write routes blocked, logout/deactivation revocation, legacy report ACL/9 reconciliations, temporary secrets removed and inactive fixtures retained. Candidate master read API stays disabled outside test; subsequent stage must provide persistent local credential provisioning and authenticated write gateway before frontend/deployment.

Expected final line:
PASS: KOPRA 3A.3.2 MASTER READ API 9/9; legacy backend unchanged; no active test accounts

Review environment: new Node tests with actual API code and synthetic SQL pool/stub pg pass 9/9; runner and module syntax checked with Node. PostgreSQL/PowerShell runtime test must be verified on operator laptop. No claim of live functionality until runtime passes.
