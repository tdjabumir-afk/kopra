# 12G-C.3 — Read-only folder review before first start

The operator screenshot 2027-01-02 shows native PG18 initialization completed
at checkout 09cfa24 with cluster configured, no server started, no application
database, and ACL review required. This is not backup or production evidence.

From the clean KOPRA staging checkout, pull the candidate and run:
```powershell
node --test backend/test/v1-rehearsal-folder.test.js
.\scripts\check-kopra-v1-rehearsal-folder.ps1
```

This diagnostic examines the new rehearsal folder and its descendants without
following links, checks the proposed local ports, and returns aggregate
status only. It does not change permissions, credentials, configuration,
services or any database. Share only the result; do not share security
descriptor details, account identities or file contents. If folderReady is
false or the check stops, have the authorized Windows administrator review
the dedicated new folder. No automatic repair or server start.
Even if true, the result is a point-in-time check, not authorization for
a different service to start. Revalidate before first start.

Native init chose Asia/Tokyo from the host. The application database
must use the approved Asia/Jayapura timezone; verify it at database creation
and replay. No system timezone change is required or performed here.

Remaining: ACL acceptance, guarded start and app database creation, exact
migration execution, synthetic workflow tests, real backup and independent
recovery, production installation and private HTTPS. Preserve prior
staging and ARUshop.
