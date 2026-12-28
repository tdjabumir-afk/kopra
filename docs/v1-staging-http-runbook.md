# KOPRA V1 — 12C staging HTTP, Windows local only

Prerequisites: completed initial staging bootstrap, running verified PostgreSQL 18 at 127.0.0.1:5437 (kopra_stage_v1), dedicated runtime credentials and Node 24. Do not run initdb, migrations or bootstrap again.

Use a new checkout only; if D:\PROJECT\KOPRA-V1-STAGING already exists stop and inspect instead of replacing it.

```powershell
cd D:\PROJECT
git clone --branch build/kopra-v1 --single-branch https://github.com/tdjabumir-afk/kopra.git KOPRA-V1-STAGING
cd D:\PROJECT\KOPRA-V1-STAGING\backend
npm ci --ignore-scripts
cd ..
node --test backend/test/v1-staging-http.test.js
.\scripts\start-kopra-v1-staging.ps1
```

For troubleshooting an existing staging clone, pull with `git pull --ff-only origin build/kopra-v1`, rerun the test and optionally run `.\\scripts\\start-kopra-v1-staging.ps1 -PreflightOnly`. This verifies the same preflight gates without requesting passwords or starting HTTP. npm lockfile v3 is checked using Node JSON parsing for Windows PowerShell 5.1 compatibility; STOP now includes the check phase and script line, not raw exception messages. Do not clone or bootstrap again.

After tests pass, confirm START_STAGING_HTTP_ONLY. Enter the existing staging Runtime Auth and Runtime Ops passwords (each 16+ ASCII characters) from bootstrap, not the Owner or postgres password. Keep terminal open. No passwords in Git or chat.

In a second terminal check:
```powershell
Invoke-RestMethod http://127.0.0.1:3100/api/v1/health
```
Expect ok=true, mode=staging-v1-build. Open http://127.0.0.1:3100/ in Chrome, log in as owner with its staging-only password. Expect STAGING · SIMULASI and Owner workspace. Do not use actual business data. Report health, login screenshot and checkout SHA without credentials. If any STOP, preserve state and report the error; do not reset/stop other services.

Ctrl+C in the HTTP terminal stops only that Node process. Keep PostgreSQL staging separate. No ARUshop, 5434/3098 sandbox, production service, migration or fixture writes by startup. Future real business production must use independent strong credentials, not the three-letter test Owner. Only the exact active staging Owner lookup may accept the explicitly tagged test hash. All other user password policies remain unchanged.

The staging gateway/HTTP adapters are deliberate separate copies of the candidate implementation, not modifications to the audited sandbox. Reconcile behavior with upstream candidate source before any subsequent release. Windows/PG runtime and browser login must be verified by the operator; unit/mock/static results are not production readiness.

## Live Activity Log (staging only)

On startup and on each handled HTTP response or interrupted request, PowerShell prints WIT timestamp, fixed route name, HTTP status (or ABORTED), duration and server-generated request ID. Unknown routes and static assets use fixed labels. Lifecycle and selected database error codes are logged without raw errors. No headers, login names, passwords, tokens, request bodies, query strings, customer data or financial values. Activity metadata is diagnostic, not a replacement for transaction audit records.

Daily append-only text file: `%LOCALAPPDATA%\\KOPRA-V1-STAGING\\logs\\activity-YYYY-MM-DD.log` (WIT day). Default daily cap 10 MiB: after cap or file error, terminal remains active and a warning is logged. Old files are retained; maintain manually as appropriate. On Windows the local profile's ACL applies; do not share raw logs publicly. No production, sandbox or ARUshop changes. Update the existing dedicated staging clone only, stop its foreground HTTP process using Ctrl+C before pulling, leave PG5437 running. Run `node --test backend/test/v1-staging-activity.test.js backend/test/v1-staging-http.test.js`, then use normal staging startup. In a second PowerShell run `Invoke-RestMethod http://127.0.0.1:3100/api/v1/health`; refresh and login through browser. Verify a 200 health, login result, and daily file in the profile. Do not send credentials or log contents beyond safe sample metadata.

## One-command startup (existing staging only)

From `D:\\PROJECT\\KOPRA-V1-STAGING`, run `npm run dev`. The root package only wraps the existing Windows startup script; no root dependency install and do not use the legacy backend npm start. If PostgreSQL 5437 is already running, the same ACL/PID/identity checks apply. If stopped, the launcher checks the existing cluster configuration, prior startup artifacts, no stale PID, free ports and pg_ctl stopped status, and asks for explicit START_EXISTING_STAGING_DB_ONLY before starting the existing cluster only. Then confirm START_STAGING_HTTP_ONLY and enter the existing runtime passwords. -PreflightOnly never starts PostgreSQL. The launcher never initializes, resets, changes passwords, registers services, stops other processes or runs migrations. If any STOP, preserve the state; do not delete PID files or retry blindly. PostgreSQL restart logs are retained in the staging cluster directory, separate from HTTP activity logs. Windows runtime check still required.
