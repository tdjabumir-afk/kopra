# 11A / 11K — Audit hak akses desktop KOPRA mandiri

Status: source baseline PASS; Windows desktop / actual PostgreSQL acceptance PENDING. No production authorization. This is an operator-assisted audit, not an automated login or penetration test.

## Scope and stop conditions

- Repository tdjabumir-afk/kopra, branch build/kopra-v1; HTTP 127.0.0.1:3098; PG18 sandbox 127.0.0.1:5434, database kopra_test_v1_build.
- KOPRA test data only. Never connect to ARUshop/POS, port 5432/5433/5435 or any production database. Do not run provisioning, synthetic financial audit, reset or migration.
- Use an ordinary Windows Chrome/Edge desktop window or InPrivate/Incognito, one role at a time. Existing synthetic financial fixtures remain untouched. Do not submit transactions; only the creation/deactivation of specifically named disposable employee accounts is permitted after operator confirms test-only scope. Preserve audit history.
- If the sandbox is not running, use the existing start-kopra-v1.ps1 script in a dedicated terminal. Use the existing read-only isolation audit if target identity is uncertain. If any STOP, unexpected user/role, non-test data, or unexpected menu occurs, stop; do not retry blindly.
- Never share passwords, session tokens, browser storage, or credentials in chat, screenshots, Git or command lines.

## Steps

1. In the existing checkout run:
   ```powershell
   cd D:\PROJECT\KOPRA-V1-AUDIT
   git status --short
   git branch --show-current
   git pull --ff-only origin build/kopra-v1
   git rev-parse HEAD
   node --test backend/test/v1-desktop-role-policy.test.js
   ```
   Only continue if branch is build/kopra-v1 and tracked files clean before pull; test must pass 8/8. This test checks source policy only and makes no DB or HTTP connection.
2. Go to http://127.0.0.1:3098, Ctrl+F5, confirm SANDBOX / KANDIDAT and login as existing sandbox Owner. Check role identity and the Owner table below. Open Master data > employees; inspect first. Do not change Owner or previously retained synthetic accounts.
3. If operator confirms there are no real data/users in target and permits disposable test employees, create five through Master data > Tambah karyawan, unique username e.g. audit11a_admin_<local unique suffix>, audit11a_timbang_..., audit11a_kasir_..., audit11a_gudang_..., audit11a_akuntan_.... Choose exact corresponding roles. Use separate local strong temporary passwords at least 12 characters; never expose or send them. Record the new ID/username locally for cleanup; do not reuse, reset or reactivate old users. If an account already exists, stop and review, not overwrite. Log out Owner after creation.
4. For each test role login through desktop, inspect identity and menus. Visit each allowed tab, open Jenis data and Jenis transaksi dropdown; compare exactly with table. For each allowed report select it and verify the normal data load or legitimate empty data (no error). Do not click Proses transaksi uji; no financial or master writes under the employee roles. Panels without permitted transactions must be hidden. Record screenshots of identity, visible tabs, allowed controls and representative absent controls. Log out between roles and check workspace/receipt data no longer visible. Never attach credentials or data unrelated to test.
5. After all role checks (or if a check fails), use Owner to deactivate only the accounts created in step 3 via Master data > Edit role / status karyawan. Verify the ID, username, role and test prefix before selecting Active=Tidak; do not modify other users. Retain accounts inactive and audit history. Confirm employee list shows all five inactive. Optional one normal login attempt per disabled test account should be rejected; do not repeat or alter credentials. If cleanup fails, stop and record the remaining exact test IDs locally for controlled recovery.
6. Send only the sanitized evidence: checkout SHA, eight source-test results, six role menu screenshots and per-role table below, cleanup confirmation, any failures. A role with missing evidence remains pending. No real financial mutation or destructive cleanup.

## Current policy baseline (requires owner acceptance)

The backend policy intentionally permits the following today. Counts include menu/list reports even when no test rows exist. Reports under each module can be selected, but transaction controls are hidden when a role has no write action. Report export permissions follow report access. The table is a review baseline, not a declaration that the business wants every current permission.

| Role | Tabs | Actions | Reports |
|---|---|---:|---:|
| OWNER | Dashboard, Master data, Pembelian, Piutang, Kas & bank, Gudang, Penjualan, Akuntansi | 41 | 44 |
| ADMIN | All eight | 19 | 43 |
| TIMBANG | Master data, Pembelian | 1 | 6 |
| KASIR | Master data, Pembelian, Piutang, Kas & bank, Penjualan, Akuntansi | 11 | 13 |
| GUDANG | Master data, Gudang, Penjualan | 4 | 10 |
| AKUNTAN | All eight | 2 | 42 |

Important owner decisions: ADMIN currently sees all reports except employees, including finance and profit; TIMBANG can see prices and payment amounts in purchase data/receipts; GUDANG can see stock value and sale cost; KASIR can see cash balance and transactional amounts; AKUNTAN can record expenses and sale costs, not only read. Confirm these are desired; if not, stop and review policy before changing any permission. No policy changes are included here.

## Exact per-tab menu inventory

Tab order: Dashboard, Master data, Pembelian, Piutang, Kas & bank, Gudang, Penjualan, Akuntansi. Read names below correspond to the UI labels (hyphens shown as spaces); empty actions means transaction panel hidden.

### OWNER

| Tab | Jenis data | Jenis transaksi |
|---|---|---|
| Dashboard | dashboard; dashboard activity; dashboard monthly | — |
| Master data | suppliers; partner profiles; employees; villages; warehouses; prices | Tambah pelanggan / pembeli; Edit nama, desa, dan limit; Ganti / kosongkan telepon; Ganti / kosongkan rekening; Aktifkan / nonaktifkan mitra; Tambah desa; Edit nama desa; Tambah gudang; Edit nama / status gudang; Tambah karyawan; Reset password karyawan; Edit role / status karyawan; Atur harga harian |
| Pembelian | purchases; purchase receipts; purchase voids; purchase payables | Buat nota timbang; Validasi nota; Tolak nota draft; Koreksi nota sah (belum dibayar, stok utuh); Bayar nota pembelian |
| Piutang | advances; settlements; kulakan balances; kulakan aging; kulakan card | Ajukan modal kulakan; Putuskan pengajuan modal; Cairkan modal; Ajukan potong piutang; Putuskan potong piutang; Pelunasan kulakan |
| Kas & bank | shifts; cash balances; cash history; payments | Buka shift; Tutup shift; Review selisih shift; Setor modal; Mutasi kas / bank; Koreksi pembayaran |
| Gudang | lots; stock; stock card; adjustments | Ajukan susut / opname; Putuskan penyesuaian; Pindah stok |
| Penjualan | sales; sale costs; sale profit; sale invoices; sale receivables | Buat penjualan draft; Batalkan penjualan draft; Kirim penjualan; Catat biaya penjualan; Terima pembayaran penjualan |
| Akuntansi | expenses; expense reversals; ledger; chart of accounts; journal entries; journal lines; trial balance; profit monthly; balance sheet; cash flow monthly; closed periods; period balances; reconciliation | Tutup buku bulan lalu; Catat pengeluaran; Koreksi pengeluaran / dana kembali |

### ADMIN

| Tab | Jenis data | Jenis transaksi |
|---|---|---|
| Dashboard | dashboard; dashboard activity; dashboard monthly | — |
| Master data | suppliers; partner profiles; villages; warehouses; prices | Tambah pelanggan / pembeli; Edit nama, desa, dan limit; Ganti / kosongkan telepon; Ganti / kosongkan rekening; Aktifkan / nonaktifkan mitra; Tambah desa; Edit nama desa; Tambah gudang; Edit nama / status gudang; Atur harga harian |
| Pembelian | purchases; purchase receipts; purchase voids; purchase payables | Buat nota timbang; Validasi nota; Tolak nota draft |
| Piutang | advances; settlements; kulakan balances; kulakan aging; kulakan card | Ajukan modal kulakan; Ajukan potong piutang |
| Kas & bank | shifts; cash balances; cash history; payments | Review selisih shift |
| Gudang | lots; stock; stock card; adjustments | Putuskan penyesuaian |
| Penjualan | sales; sale costs; sale profit; sale invoices; sale receivables | Buat penjualan draft; Batalkan penjualan draft |
| Akuntansi | expenses; expense reversals; ledger; chart of accounts; journal entries; journal lines; trial balance; profit monthly; balance sheet; cash flow monthly; closed periods; period balances; reconciliation | — |

### TIMBANG

| Tab | Jenis data | Jenis transaksi |
|---|---|---|
| Master data | suppliers; villages; warehouses; prices | — |
| Pembelian | purchases; purchase receipts | Buat nota timbang |

### KASIR

| Tab | Jenis data | Jenis transaksi |
|---|---|---|
| Master data | suppliers; villages; warehouses; prices | — |
| Pembelian | purchases; purchase receipts | Bayar nota pembelian |
| Piutang | advances; settlements | Ajukan modal kulakan; Cairkan modal; Ajukan potong piutang; Pelunasan kulakan |
| Kas & bank | shifts; cash balances; payments | Buka shift; Tutup shift; Mutasi kas / bank |
| Penjualan | sales; sale invoices | Catat biaya penjualan; Terima pembayaran penjualan |
| Akuntansi | — | Catat pengeluaran |

### GUDANG

| Tab | Jenis data | Jenis transaksi |
|---|---|---|
| Master data | suppliers; villages; warehouses; prices | — |
| Gudang | lots; stock; stock card; adjustments | Ajukan susut / opname; Pindah stok |
| Penjualan | sales; sale invoices | Buat penjualan draft; Kirim penjualan |

### AKUNTAN

| Tab | Jenis data | Jenis transaksi |
|---|---|---|
| Dashboard | dashboard; dashboard activity; dashboard monthly | — |
| Master data | suppliers; villages; warehouses; prices | — |
| Pembelian | purchases; purchase receipts; purchase voids; purchase payables | — |
| Piutang | advances; settlements; kulakan balances; kulakan aging; kulakan card | — |
| Kas & bank | shifts; cash balances; cash history; payments | — |
| Gudang | lots; stock; stock card; adjustments | — |
| Penjualan | sales; sale costs; sale profit; sale invoices; sale receivables | Catat biaya penjualan |
| Akuntansi | expenses; expense reversals; ledger; chart of accounts; journal entries; journal lines; trial balance; profit monthly; balance sheet; cash flow monthly; closed periods; period balances; reconciliation | Catat pengeluaran |

## Evidence record

| Role | Login identity | Tabs and report list | Transaction list | Logout | Result |
|---|---|---|---|---|---|
| OWNER | Pending | Pending | Pending | Pending | Pending |
| ADMIN | Pending | Pending | Pending | Pending | Pending |
| TIMBANG | Pending | Pending | Pending | Pending | Pending |
| KASIR | Pending | Pending | Pending | Pending | Pending |
| GUDANG | Pending | Pending | Pending | Pending | Pending |
| AKUNTAN | Pending | Pending | Pending | Pending | Pending |

Cleanup: pending, all five disposable accounts inactive; existing Owner and previous accounts unchanged.

Prior evidence: existing HTTP test on mock DB covered 41 commands, 44 reports and exports with six roles; synthetic live HTTP acceptance and sandbox isolation also passed their declared scopes. This operator procedure checks actual UI visibility and legitimate read flows; it does not prove every forbidden server route on live DB, database ACL, full session lifetime, throttling, error redaction or production security. Keep 11A/11K pending until remaining gates in v1-final-audit-checklist.md have reviewed evidence. Do not rerun synthetic financial transactions on the populated audit database. 11N desktop export remains a separate outstanding gate.
