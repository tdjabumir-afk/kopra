# 12H-D — Home-hosted KOPRA web (remote private access design)

Status: design only; installation and external access remain blocked.
Operator approved an online web deployment on the home Windows server.
KOPRA is standalone; ARUshop and shared services are out of scope.

## Target architecture

Use private authenticated remote access, proposed Tailscale Serve over HTTPS.
The Windows host runs a dedicated KOPRA production application and database.
The database and internal application stay on loopback, using the already
reviewed production target plan in the 12H preparation documents. Only the
production web service is eligible for the dedicated private HTTPS endpoint.
Authorized phone and laptop clients use their own private-network identities
and their own KOPRA application accounts. No public sharing, public database,
router port forwarding, subnet routing, exit-node setup or shared-service
changes are part of this design. Review provider licensing for business use.
If a public browser-only site is required, design and independently review
that alternative separately before deploying.

## Dependencies before activation

- [ ] Resolve staging credential recovery and review earlier failed attempt,
  or separately approve a new isolated synthetic rehearsal if the operator
  positively confirms that no real data needs to be recovered. Preserve the
  old staging environment; a fresh rehearsal does not prove recovery of it.
- [ ] Verify the logical backup/restore and independent encrypted recovery,
  including documented recovery objectives, retention and restore evidence.
- [ ] Review and implement the dedicated production installer and runtime.
  Existing staging components are not deployable as production components.
- [ ] Verify clean production data, approved migration manifest, access roles,
  reconciliation, opening balances and operator acceptance.
- [ ] Review the production-specific HTTPS origin/host policy, trusted proxy
  boundary, authentication and session handling, request limits, audit log,
  and secret storage. Do not change staging safeguards to make remote access
  work; do not accept arbitrary origin or host values.
- [ ] Review the private-network tenant, device membership, MFA, permissions
  and revocation; confirm the endpoint serves only KOPRA. If the host already
  uses a shared remote-access configuration, stop before any changes and
  review isolation. Do not modify shared policy or unrelated services.
- [ ] Approve the actual server's unique endpoint and final go-live.

## Acceptance matrix (not yet executed)

| Check | Required actual outcome |
|---|---|
| Local production startup | Correct release, dedicated database and application identity |
| Remote authorized client | Valid HTTPS, accessible from another network, KOPRA login required |
| Remote unapproved client | No KOPRA access |
| Application roles | Each approved role can only perform intended functions |
| Session and revocation | Logout, expiration and revoked access behave correctly |
| Business workflows | Approved acceptance checks, exports and reconciliation pass |
| Service isolation | No changes to other apps, routes or shared database services |
| Backup | Encrypted independent restore verified, schedule and retention accepted |
| Restart and power loss | Reviewed startup, safe restart, recovery and monitoring verified |
| Rollback | Stop KOPRA access and new writes, preserve data/evidence; no reset |

Operational requirements: host powered on and secured, stable internet,
reviewed Windows patch/restart plan, UPS recommended, independent backup
destination, designated support and recovery owner. No live credentials,
database dumps, network enrollment keys or unredacted evidence in Git.

References:
- [Production installation gate](v1-stage12h-c-production-installation-gate.md)
- [Credential recovery](v1-stage12g-b-credential-recovery.md)
- [Finishing gates](v1-finishing-12g-12h-12i.md)
- [Tailscale Serve official documentation](https://tailscale.com/docs/features/tailscale-serve)
- [Tailscale access controls](https://tailscale.com/docs/features/access-control/grants)

This document does not provision a service, configure a proxy, change access
permissions, or establish a production URL. Production readiness remains false.
