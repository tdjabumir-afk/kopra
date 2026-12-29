# Stage 12G-B — Staging credential recovery acceptance

Status: BLOCKED pending authorized database administrator recovery.
This is an operational checklist, not a credential reset utility or a backup
completion record. Related: [12G recovery preflight](v1-stage12g-backup-recovery-preflight.md).

## Scope and preservation

Only the dedicated KOPRA staging deployment is in scope. Do not modify other
applications, shared database services, authentication policies, privileges,
or production. Preserve the source data and previous backup/restore attempts.
Do not delete, recreate, or overwrite any existing database or archive.

## Authorized recovery

- Consult the approved secure credential records for this staging deployment,
  or the authorized database administrator who provisioned it.
- If an independently authorized database administrator still has an
  authenticated administrative connection, request a managed credential
  rotation using that existing authorized access and the approved procedure.
  Verify the exact staging instance before authorizing any change.
- If no such access is available, refer the incident to the authorized
  PostgreSQL administrator or IT support for a controlled recovery plan.
  Do not attempt to bypass authentication, weaken access controls, guess
  passwords, or use application credentials as database administrator credentials.
- Store the recovered or newly issued credential securely outside Git,
  documentation, screenshots, logs and chat. No credentials or dumps are
  accepted as review evidence.

## Acceptance sequence

1. Administrator confirms recovery is complete, the staging data is preserved,
   and no unrelated deployment was changed.
2. Run the existing 12G read-only preflight with the authorized credential.
   Follow its documented prerequisites and secure prompt.
3. Accept only the actual successful source identity, manifest, and financial
   reconciliation checks. If the preflight stops, preserve state and review
   the reported phase; no blind retries.
4. Review the prior failed backup attempt before approving the guarded logical
   backup and restore. Require genuine backup and restore acceptance results.
5. Verify independent encrypted recovery and review production installation
   prerequisites separately.

## Completion gate

- [ ] Authorized database credential recovery confirmed.
- [ ] Read-only staging preflight passed.
- [ ] Previous failed attempt reviewed.
- [ ] Logical backup and restore verified.
- [ ] Independent recovery verified.
- [ ] Production installation prerequisites reviewed.

A completed checklist document, verified source hashes, or successful UI
reconciliation alone does not establish backup, restore or production readiness.
No database mutation or runtime verification is performed by this document.
