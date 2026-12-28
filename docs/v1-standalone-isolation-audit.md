# 11M — KOPRA standalone isolation audit (sandbox only)

The former ARUshop integration was canceled by the operator. Do not connect to,
inspect or change ARUshop/POS, its ports, database, backups, or services. No 5435
cluster is required. This audit covers only KOPRA's existing candidate.

## Source review and scope

- Reviewed candidate `backend/src/build-v1/start.js`: explicit sandbox opt-in,
  fixed loopback PG5434/database kopra_test_v1_build, separate auth and ops roles,
  HTTP loopback 3098. `db.js` uses explicit candidate pool configuration.
- `gateway.js` checks identity, role flags/memberships, ACL and manifest on
  transaction; `http.js` checks both runtime role gates on health. `auth.js`
  checks the auth role security view, and `provision.js` and `backup-restore.js`
  restrict their targets and marker. No ARUshop code was accessed or changed.
- The reviewed path is the V1 entrypoint only. Historical legacy KOPRA scripts
  and package npm start are not the candidate deployment path; do not use them
  for this audit. Static source inspection and catalog checks are not exhaustive
  proofs about all dependencies, host networking, external custom code, other
  clusters, or production. The expected naming conventions are conservative:
  an unexpected database/role/schema on this KOPRA cluster stops the audit,
  not permission to alter it. System template/postgres DBs and pg_ roles are allowed;
  older kopra_ audit DB/role names may exist, no connection is made to them.

## Windows procedure

From the candidate checkout, with the existing KOPRA PG18 sandbox running:
```powershell
git pull --ff-only origin build/kopra-v1
```
If the KOPRA HTTP server is not running, start it in a separate PowerShell window with
` .\scripts\start-kopra-v1.ps1 `. If already running, leave it alone unless
the operator needs to restart only that known KOPRA instance to load current code.
No process should be killed or DB service stopped by the audit.
In another PowerShell window, from the candidate checkout:
```powershell
.\scripts\audit-kopra-v1-isolation.ps1
```
Type KOPRA_SANDBOX_ONLY, then the admin password for the KOPRA 5434 cluster only.
Never share a password, .env, credential file, or database contents.

The wrapper checks tracked checkout cleanliness and SHA, non-reparse expected
cluster directory, exactly one IPv4 loopback listener on each KOPRA port and
OS process name / exact candidate script argument. Then Node executes fixed
connection identity check in REPEATABLE READ READ ONLY, cluster-local catalog
checks, manifest 1–14, named 9/9 zero reconciliation, fixed HTTP GET health
(which executes existing read-only auth/ops security gates), byte matching of
two workbench assets and unauthenticated report denial. It rechecks listener
PIDs before final PASS 08. No login/session creation, inserts, updates, deletes,
migrations, restore, automatic recovery, or read of ARUshop. Only local summaries
are printed, not business records or command lines. No raw passwords in output.

Acceptance requires PASS 00–08 and completed=true together, with no STOP;
interim PASS lines are not sufficient. Send only the console summary including
checkout revision. An inaccessible listener or unexpected metadata means stop,
review separately. Do not force-start or change DB privileges automatically.

Limitations: PostgreSQL catalog checks look for foreign servers/tables,
subscriptions/publications, event triggers, known external extensions, schema
and database naming, cross-schema FKs and selected runtime DB ACL, not every
possible extension, function body, role privilege on other KOPRA DBs or host
egress. HTTP assets and process argument corroborate candidate identity, not
cryptographic proof of all loaded backend bytes; restart only KOPRA if revision
uncertain. The audit makes no ARUshop regression claim or production readiness
claim. Remaining audit gates and separate production plan remain mandatory.
