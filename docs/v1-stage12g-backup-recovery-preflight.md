# 12G — Backup recovery preflight (normal staging operator)

The previous backup was not accepted. Do not reset any database, remove
attempted archives, or relax authentication, privileges or file policies.
The installer remains blocked. This update adds one read-only verification
mode to the existing guarded backup wrapper and sanitized failure categories.
It does not recover or reset credentials or remove the need for an authorized
administrator. No other application or service is in scope.

## Operator steps

1. Pull the KOPRA candidate branch in the existing clean staging checkout.
   Run the backup folder read-only diagnostic and review it if necessary.
   The dedicated folder must already exist for verification mode.
2. Recover the existing staging PostgreSQL administrator credential using
   authorized secure records or the administrator. Do not guess or share it.
   Application Owner and runtime credentials cannot replace it.
3. Close the KOPRA staging browser and stop only its own known foreground HTTP
   launcher normally if it is running. Keep the dedicated PostgreSQL staging
   instance running; never stop other services. The wrapper verifies the
   existing staging listener, process identity, checkout and backup folder.
4. Run this preflight in the staging checkout:

```powershell
.\scripts\audit-kopra-v1-staging-backup-restore.ps1 -VerifyOnly
```

Confirm `VERIFY_STAGING_BACKUP_ONLY` then enter the recovered existing
staging PostgreSQL administrator credential privately at the secure prompt.
One attempt only; no password guessing or automatic retries. The preflight
uses read-only database connections and a read-only source snapshot,
validates the catalog and financial reconciliation, and returns before
creating the archive or restore database. The transient session lock is
released when the connections close.

- `STAGING_POSTGRES_AUTH_REJECTED`: recover the correct existing credential.
- `STAGING_POSTGRES_AUTHORIZATION_REJECTED` or
  `STAGING_BACKUP_PERMISSION_REJECTED`: authorized administrator review.
- `STAGING_POSTGRES_UNREACHABLE`: review the dedicated staging instance.
- `BACKUP_DEPENDENCY_MISSING`: review the candidate dependency installation.
- Any other STOP: preserve the current state and review the indicated phase.

Never share passwords, detailed driver errors, archives or evidence files.

Expected success: scope `STAGING_12G_BACKUP_PREFLIGHT_READ_ONLY`,
adminAuthenticated and sourceIdentityVerified true, 14 manifest versions,
nine zero reconciliation checks, unbalanced zero, completed true.
Backup and restore completion remain false by design.

## Actual logical backup

Only after the authorized operator reviews the prior failed attempt and
preflight succeeds, use the original guarded backup wrapper with no
`-VerifyOnly` switch. It retains the existing exact confirmation
`BACKUP_STAGING_ONLY`. Accept only the actual full logical backup/restore
success result described in the existing finishing and administrator runbooks.
If it stops, preserve the attempted artifacts and review; do not blindly retry.

Independent encrypted recovery and restore acceptance remain mandatory
before production installation. No Windows runtime or actual backup execution
is claimed by these source-level tests.
