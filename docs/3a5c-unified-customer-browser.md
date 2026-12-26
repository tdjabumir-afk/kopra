# 3A.5C.4A.8 — Unified customer browser and PostgreSQL persistence acceptance

Uses the existing customer UI unchanged, served same-origin by the
3A.5C.4A.7 customer server. The only new audit mode is
--unified-candidate-browser: database kopra_test_3a5b_20261226, PostgreSQL 18,
127.0.0.1:5434, exact migrations 1–12. The server uses five isolated
restricted role pools and listens on an ephemeral loopback port.
Existing 3A.4C and 3A.5C.4A.7 modes remain available.

The prior 14-gate synthetic HTTP/SQL audit is repeated, including guarded
setup, independent sessions, finance/status race without cash movement,
legacy report ACL and reconciliation, cleanup, and revalidation of current
runtime passwords. No ALTER ROLE, migration 013, production or ARUshop
changes. Test rows are synthetic, committed for end-to-end verification
and then deactivated; retained audit history is expected.

Additional real browser gate:
- actual login OWNER (desktop), ADMIN (390px), denied KASIR; session token
  not persisted in browser storage. The live UI must never expose demo
  mode or the simulated receivables control.
- create collector with exact bigint credit limit, choose village A,
  inspect detail, duplicate rejection, edit village B in another session,
  stale write rejection, search/filter, deactivate/reactivate and logout.
- six read-only queries on the already guarded admin connection verify
  the precise synthetic row from the browser at each mutation or rejected
  mutation: identity/code, name, collector kind, village ID, exact credit
  limit, profile version and active status. Each check validates actual
  database/role/session/port/host/version/READ ONLY. No arbitrary row read.
- no credential or live browser screenshot, no persistent browser
  profile; all connections and server close at end.

## Windows
The existing Playwright installation in LOCALAPPDATA\KOPRA-Browser-Test and
installed Chrome/Edge are reused. If missing, stop before database access.
The launcher prints the checkout SHA, checks tracked tree cleanliness, and
runs the demo browser desktop/mobile tests plus contracts first, without
opening PostgreSQL. Browser preflight also runs inside the live audit before
opening the administrator session.

```powershell
cd D:\PROJECT\KOPRA
cd backend
npm test
cd ..
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-unified-customer-browser-3a5c.ps1
```

Only after demo gate passes, enter existing sandbox postgres admin password,
then existing read/create/edit/status/auth runtime passwords (hidden prompts).
Passwords are passed through stdin to the local Node child; no credential
rotation or persistent storage. Do not post credentials. If any STOP occurs,
record only diagnostic labels, do not remove business data or relax guards.

Acceptance requires all these results:
- PASS 1/2 demo browser + contracts
- PASS 6/6 PostgreSQL browser persistence checkpoints
- PASS 3A.5C.4A.8 live browser
- PASS 14/14 cleanup + legacy ACL and reconciliation
- PASS KOPRA 3A.5C.4A.8 browser and PostgreSQL acceptance 2/2

This is automated integration acceptance, not a persistent service/users
activation or manual production browser review. Piutang actual remains
unavailable until migration 013 and its separate gate are verified.
