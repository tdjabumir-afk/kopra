# KOPRA V1 — Standalone deployment (operator decision 2026-12-28)

KOPRA and ARUshop/POS MUST remain separate. This supersedes the former shared-backend/database proposal and 5435 restoration plan. The older documents are retained only for audit history.

- Preserve the existing KOPRA sandbox: PG18 loopback 5434, D:/PROJECT/kopra-audit-pg18, kopra_test_v1_build, HTTP loopback 3098. This is test only, not a production target.
- KOPRA has its own repository, backend/service, database and cluster, migrations, credentials, roles, sessions, stock, cash/bank, financial records and local backup/restore lifecycle.
- No ARUshop/POS database connection, backup discovery, copying, restore, deployment, route mounting, shared pools, cross-system accounting or changes to ARUshop/POS. Do not use the proposed 5435 integration cluster. Keep historical artifacts and records.
- Stage 10 and 11M now require KOPRA-only isolation review: inspect deployment/build/config/migration guards; confirm KOPRA targets and no cross-system runtime dependency; verify own services and reports on KOPRA sandbox without connecting to ARUshop. No integration regression is claimed PASS. Resolve pending 11A–11K/11N tests and review 11L scope. Mobile UAT waived by operator.
- Stage 12 is standalone KOPRA deployment only. Production database/port/host and service are not yet selected or approved. Separate production backup/restore, secrets, HTTPS, rollback plan and final operator approval required. Do not promote sandbox fixtures or reuse test credentials. No production activation in this document.

Record actual evidence and commit in main ROADMAP.md. No checkmark for untested work.
