# 12H-C — Production database installation: blocked pending recovery

## Windows acceptance check (read-only)

Run from the updated KOPRA staging checkout under the normal operator account:

```powershell
node --test backend/test/v1-production-installation-gate.test.js
node scripts/check-kopra-v1-production-installation.mjs
```

No credentials are requested. The checker recompiles the approved migration
candidate and examines only the dedicated staging backup directory within
the current local profile. It verifies local evidence metadata, the expected
manifest and reconciliation, archive byte count and SHA-256. It reports only
counts and fixed status codes, never the backup filenames, file digests,
financial balances or underlying evidence. A local record is not signed
proof of a restore, nor independent disaster recovery. Do not modify
evidence to make a check pass or upload the evidence or dump.

- `validLocalRecords: 0`: no matching completed logical backup record found.
- `incompleteOrInvalidRecords` greater than zero: preserve all attempts and
  review the previously failed phase. Do not reset, drop, or blindly retry.
- `INDEPENDENT_RECOVERY_REVIEW_REQUIRED`: a separate encrypted recovery
  target, tested restore, retention and measured recovery objectives must
  be accepted by the operator.
- `installationAllowed: false` is mandatory in this candidate, including
  when local files match. There is no install/apply option.

## What is still required

The operator reported that 12H-B preparation succeeded on Windows. The
earlier staging backup was not accepted and the PostgreSQL administrator
credential was not verified. Recover the correct staging credential through
the authorized administrator or existing secure credential records; do not
guess passwords, change authentication policy, or reuse credentials from
another application. Review any prior failed backup attempt before retrying.
Follow the existing administrator backup acceptance runbook.

After the recovery review and separate installation approval, the next
implementation must provision a dedicated fresh PostgreSQL 18 cluster
and empty database, then apply the reviewed session under a fresh-target
guard. Reject existing directories/listeners, ensure loopback and private
access, use distinct production credentials, preserve failure artifacts,
and verify all 14 migrations, 35 tables, 27 sequences and nine reconciliation
checks. Installer code, live PostgreSQL execution and production runtime
remain pending; no staging adapter is repointed. No other application or
service is changed.

Production readiness remains false until the release's outstanding
acceptance criteria pass.
