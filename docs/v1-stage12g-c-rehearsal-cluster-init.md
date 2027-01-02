# 12G-C.2 — Fresh synthetic rehearsal cluster initialization

Operator screenshot: 2027-01-02, checkout c697807, Windows targeted tests
4/4 pass and proposed rehearsal OS target clear; disk headroom OK.
No database operations had occurred. The old staging has test data only;
retain its files and prior failures. The new rehearsal is not an old restore.

From the clean KOPRA staging checkout, pull the candidate branch and run:

```powershell
node --test backend/test/v1-rehearsal-cluster.test.js
.\scripts\prepare-kopra-v1-rehearsal-cluster.ps1
```

Only if tests pass, confirm INIT_NEW_REHEARSAL_ONLY at the script prompt.
Create a new unique strong PostgreSQL password in the native hidden prompts;
save it in a private password manager. Never reuse another application
password; never share it in Git, chat or screenshots.
Run as the normal intended Windows operator account.

The script checks freshness again before native initialization, configures
the dedicated new cluster for loopback and SCRAM, and does not start a
server, create a KOPRA application database, edit existing cluster files,
change access controls or install a service. It refuses existing paths,
occupied proposed ports, insufficient disk and unexpected configuration.
If STOP, retain the attempted folder and do not rerun, delete or start it.

Expected scope REHEARSAL_CLUSTER_INIT_ONLY_NO_START, clusterConfigured true,
serverStarted false, applicationDatabaseCreated false, aclReviewRequired
true, priorStagingRecovered false, backupCompleted false, productionReady
false and completed true. Share only the final status; never credentials.

Before any server start, the administrator must review the new folder's
ownership and access permissions. Dedicated start, database creation,
migration execution, synthetic acceptance, backup and independent recovery
remain pending. No production or remote-access activation is authorized
by this init result. The old staging or production gates are not altered.
