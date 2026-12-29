# 12H-B — Production database preparation (offline)

## Scope

KOPRA standalone, proposed Windows local production; no changes to another
application, staging runtime, existing databases or services. This step
compiles the guarded migration session in memory and checks every body
against the approved 12H-A source review. It is not a database installer.

## Review on Windows

From the clean KOPRA candidate checkout (Node 24):

```powershell
node --test backend/test/v1-production-database-preparation.test.js
node scripts/prepare-kopra-v1-production-database.mjs
```

Expected: `PRODUCTION_DATABASE_PREPARATION_ONLY`, 14 migrations,
`sourceReviewMatched: true`, `databaseExecution: false`,
`productionReady: false`, `completed: true`. The CLI outputs metadata
and a deterministic session digest only. No apply mode, no SQL export,
no connection and no activation. The compiler API is for future reviewed
integration, not a manual execution path.

The proposed production database is a dedicated new PostgreSQL 18 cluster
with UTF-8, Asia/Jayapura, loopback only and SCRAM authentication.
The existing deployment discovery remains an OS-only preflight, with
no reservation of paths or ports.

## Expected migration rehearsal result

- Fresh database identity, isolation and idle checks precede schema writes.
- All 14 verified migration bodies in order, no functional test fixture.
- 35 tables, 27 sequences, 14 database roles; roles initially lack passwords.
- Zero application users and business transactions; nine zero-difference
  reconciliation checks. These values are expectations, not observed production data.
- Final review is read-only. Any failure requires preserving artifacts and
  reviewing the exact failed phase rather than resetting or retrying blindly.

## Status and next release gates

As reported by the operator on 29 December 2026, 12H-A source hashes
verified and offline review completed on Windows; production execution
remained false. Stage 12H-B compiler tests ran in the development
workspace, not on a PostgreSQL production server.

Before any provisioning, review a dedicated production cluster procedure
and independent encrypted backup/recovery evidence, including measured
restore and authorized operator acceptance. Retain prior staging backup
attempts; never copy staging credentials or synthetic financial data into
production. Requires a new, distinct production runtime adapter and
reviewed authentication, a dedicated empty-cluster migration rehearsal,
verification of clean opening balances, and explicit activation decision
after outstanding audit and recovery gates. Do not repoint a staging
launcher or change other running applications. All release gates in
`v1-finishing-12g-12h-12i.md` remain in force.

Production monitoring can be accepted only after actual deployment.
No stage is marked production-ready by a source or unit test alone.
