# 12H — Production migration source review (not activation)

The candidate is standalone KOPRA. This step introduces an offline fingerprint
review of fourteen checked-in schema/function migrations. It does not create
a production cluster, generate executable SQL files, connect to a database,
start or stop services, change access controls, or touch staging data.

From the KOPRA candidate checkout with Node 24:

```powershell
node --test backend/test/v1-production-migration-review.test.js backend/test/v1-staging-replay.test.js
node scripts/check-kopra-v1-production-migrations.mjs
```

The checker verifies the previously reviewed replay helper and all fourteen
source hashes, excludes the rollback-only functional fixtures, and fingerprints
the migration bodies adapted in memory to the proposed dedicated production
database, port and cluster path. It rejects unexpected mapping counts or old
targets. Output is JSON metadata only, with `productionReady: false`.
There is no apply mode. The hashes do not establish SQL execution correctness,
production runtime permissions, or production readiness. A separately reviewed
production-specific migration/session runner and empty-cluster rehearsal are
still required; never repoint the staging launcher.

## Acceptance status (29 December 2026)

- Source review: automated tests in the development workspace; actual
  PostgreSQL production replay not performed.
- Staging: operator's visual reconciliation shows nine zero differences.
  This is not a production reconciliation or independent backup.
- Production discovery: earlier OS-only preflight found proposed targets clear;
  recheck them before any later provisioning.
- Backup and restore: not accepted. Preserve any attempted restore artifacts.
- Production activation: not approved. The remaining release gates in
  `v1-finishing-12g-12h-12i.md` remain mandatory.

Only the reviewed code and non-sensitive acceptance status belong in GitHub.
Keep credentials, database dumps and operational evidence files local.
No changes to any other application's repository, database or services.
