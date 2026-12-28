# KOPRA V1 — Finishing numeric display, deployment and operational simulation

Operator direction: desktop only; KOPRA standalone. No production activation yet. Never use ARUshop or POS cluster, credentials, repository, database, ports, data, backups or services. Preserve the existing KOPRA 5434/3098 test environment and financial records.

## 11N numeric display acceptance

- All workbench report tables use the existing unit-aware print report formatter: Indonesian grouping, grams shown as kg with header explicitly labeled kg, rupiah with Rp/Rp/kg header; exact decimal strings, no floating-point conversion; identifiers, codes, dates and statuses are unchanged.
- All declared rupiah input fields (price, amount, credit limit, physical cash) use grouping while typing. Zero allowed only on nonnegative fields. Exact canonical integers sent to existing APIs. Examples: 10000 -> 10.000; 7614000 -> 7.614.000; 1250500 g -> 1.250,5 kg. Kilogram input still accepts up to three decimal digits without thousands separator (1250,500); do not reinterpret ambiguous dotted legacy input. Number of sacks and IDs remain ungrouped integer input.
- CSV and Excel retain original canonical source units, including gram columns, typed numeric cells and exact-text overflow policy; no change to template/export semantics. PDFs retain their existing unit formatting. No transaction amount, schema or permission policy change.
- Desktop retest: pull build/kopra-v1, Ctrl+F5 on sandbox 3098. Check Owner all eight tabs, master price and credit limit, purchase payment, advance, cash/bank, sale price and preview, expense inputs without submitting. Verify stock and purchases table kg headers/values and monetary headers, negative/zero values, unchanged IDs. Check existing Excel and PDF gates in v1-desktop-uat-final.md. Do not replay synthetic financial fixtures.

## Stage 12A–12I — sequencing and gates

| Stage | Action / acceptance |
|---|---|
| 12A | Review all remaining 11A–11N gates; freeze exact candidate SHA, reviewed release/PR into main, full backend suite and desktop evidence. No production promotion from merely source PASS. |
| 12B | Build reproducible release from reviewed commit with locked dependency versions (Node 24 / PG18 compatibility); production config separated from sandbox, fail closed on wrong target. Existing candidate start/provision guards intentionally permit only sandbox; production implementation needs separate review. |
| 12C | Operator selects independent Windows PC/server or VPS, access scope (local/LAN/remote), dedicated KOPRA database/cluster and service, nonconflicting bind/ports, volume, service account, separate secrets. Verify only proposed KOPRA resources; no changes to another application. Provision a new empty KOPRA production database only after approval; never copy sandbox synthetic data or existing test credentials. |
| 12D | HTTPS for network access, restricted firewall and trusted certificate; verify role isolation and session protections, no public direct database listener. |
| 12E | Scheduled private backups (encrypted at rest, access restricted), verify actual restore into another reviewed KOPRA-only isolated target, retention, monitoring, RPO/RTO and tested recovery. Same-cluster test backup in 11L is not production recovery evidence. |
| 12F | Operator manual: access, purchase, cash/bank, advance, stock, sale, ledger, reporting and approved reversals. |
| 12G | Rehearse workflow in a fresh approved independent KOPRA staging database before launch, not on the populated 5434 fixture database and not in production. |
| 12H | Operator approves release, fresh production checks (correct target, schema, baseline balance, real opening inventory agreed separately), verified backups and rollback owner; no activation without explicit approval. |
| 12I | Monitor health, disk, DB backup age, reconciliation, journal balance, denied access and errors; alert and define stop/rollback procedure. |

## Operational simulation acceptance (12G)

Use separate test-only staging, with unique fixture identifiers, controlled access and independent expected totals. Confirm no genuine business or employee data. Preserve test history. No automatic replay on partially written or existing fixtures. Rehearse these workflows once after reviewed staging readiness:

1. Owner creates synthetic workers and observes six-role separation; Admin creates synthetic supplier/buyer, warehouse and day price; petugas timbang captures weight and owner/admin validates. Verify bruto minus tara, shrink 7%, physical vs payable, correct journal.
2. Owner opens synthetic capital; Kasir pays via cash/bank and tests advance repayment/offset; verify no duplicate settlement, payable and receivable, current balances. Use an open shift for cash.
3. Gudang reviews lots, transfers and submits actual stock adjustment; authorized approval, inventory physical/HPP reconciliation; no double shrink.
4. Admin/Gudang prepares a sale, warehouse delivers, Kasir records receipt, accountant records approved expense; compare independent total, HPP, margin, receivable and cash movement.
5. Owner checks 9/9 zero reconciliations, balanced journal, report filters, PDF landscape, native Excel, closing period rules and retained corrections. Check logout and disable disposable users.
6. Staging backup/restore into another private staging target; verify counts, data fingerprints, journal and reports. Review recovery procedure with operator.

The 2026-12-27 synthetic HTTP oracle and 2026-12-28 11L/11M evidence are baseline inputs, not a claim that the production configuration or a new 12G staging run has passed. No deployment actions or credentials are executed by this document.

## Operator decisions needed

- KOPRA host: existing Windows PC, dedicated local Windows machine, or VPS/server?
- Access: local only, trusted LAN, or remote HTTPS?
- Approve independent target and backup/recovery plan before any production provisioning.
