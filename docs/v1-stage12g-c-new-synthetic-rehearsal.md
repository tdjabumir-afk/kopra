# 12G-C — New isolated synthetic rehearsal (preparation only)

The operator confirmed that old staging contains test data only and approved
a new separate rehearsal. The old staging environment, failed attempts and
any artifacts must remain intact; no recovery of that old database is claimed.
ARUshop and production are out of scope.

From the existing clean KOPRA staging clone, pull the candidate branch and run:

```powershell
node --test backend/test/v1-recovery-rehearsal.test.js
node scripts/prepare-kopra-v1-recovery-rehearsal.mjs
.\scripts\check-kopra-v1-recovery-target.ps1
```

The first command runs four source/unit checks. The second compiles a fresh
synthetic migration session in memory using the 14 hash-checked migration
sources and fixed new target mapping. It prints only a source summary, never
executes SQL, and excludes fixture data. The third checks proposed folder
names, local listener occupation and disk headroom without creating a folder,
connecting to a database or changing a service. A clear OS result is not a
reservation. Stop if any check fails and preserve the existing state.

Expected scope: NEW_SYNTHETIC_REHEARSAL_SOURCE_ONLY and
NEW_SYNTHETIC_REHEARSAL_OS_ONLY; 14 migration sources, targetClear true,
priorStagingRecovered false, databaseExecution false, backupCompleted false,
productionReady false. The expected catalog counts are not live evidence.

Next implementation: dedicated fresh cluster initialization/start and
migration replay with new strong credentials, separate runtime identities,
synthetic operations and financial acceptance, actual backup and restore,
independent encrypted recovery and explicit review of the alternative evidence.
The existing production installation gate is unchanged; a new rehearsal does
not retroactively pass the old backup or authorize production. Production
installer, runtime, private HTTPS and final acceptance remain separate gates.
