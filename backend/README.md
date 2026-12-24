# Backend KOPRA — Tahap 2B.2 (read-only)

Node.js 24, PostgreSQL 18; host loopback 127.0.0.1; API port 3090.
Upgrade dari 2B.1 tidak mengubah password API atau data bisnis.

## Upgrade sandbox Windows yang sudah lulus 2B.1

Hentikan hanya server KOPRA dengan Ctrl+C. Di PowerShell dalam project KOPRA
setelah checkout commit 2B.2:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\upgrade-reports.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-backend.ps1
```

Upgrade memakai password postgres port 5433; target tetap
kopra_test_20261223. Migrasi 005 bersifat transaksional dan dapat diaudit ulang.
Jangan ulang setup-security untuk upgrade: skrip tersebut khusus pemberian
password API pada instalasi baru. Start meminta hanya password API yang sudah ada (bukan postgres).
Kunci laporan acak 64 karakter dibuat otomatis dalam memori Node, tanpa
clipboard atau file. Server menguji 11 endpoint HTTP nyata dengan kunci itu
serta penolakan 401, 400, 405. Jika gagal server berhenti. Target:
`PASS: HTTP 11/11 laporan`, lalu alamat health.
Buka http://127.0.0.1:3090/api/v1/health untuk melihat stage 2B.2, ready,
migrations [1,2,3,4,5], readOnly true, security 11/11 dan reconciliation 9/9.

Mode manual untuk developer: jalankan `npm start` dengan password API dan
KOPRA_REPORT_TOKEN valid yang disediakan lewat environment lokal sementara.
Skrip verify-reports.ps1 hanya diperlukan untuk mode manual dengan kunci
yang diketahui. Jangan simpan kunci di GitHub. Mode otomatis tidak membuka
akses laporan ke browser/frontend dan kunci tidak diketahui operator;
integrasi login merupakan tahap berikutnya.

## Kontrak API

GET /api/v1/reports/{name} dengan Authorization: Bearer <kunci lokal>.
Parameter opsional limit (1-100, default 50), offset (0-100000, default 0).
Respons {ok, report, data, page:{limit,offset,hasMore}, requestId}.
Nama yang tersedia:

- purchase-payables — utang pembelian/nota yang sudah divalidasi
- kulakan-balances — saldo piutang pengumpul
- kulakan-aging — umur piutang kulakan
- kulakan-card — kartu piutang
- stock — saldo stok per gudang/grade
- stock-shrink — laporan susut gudang
- sale-receivables — piutang pembeli, penjualan yang diserahkan
- trial-balance — neraca saldo
- profit-monthly — laba rugi bulanan
- balance-sheet — neraca
- cash-flow-monthly — arus kas bulanan

Nilai bigint/numeric dipertahankan sebagai string desimal, satuan gram/rupiah
sesuai view. Tidak ada konversi ke floating point. Waktu laporan mengikuti
view asli (Asia/Jayapura). Pagination offset bukan snapshot antar request;
tidak ada hasil sintetis. Health lama tetap dapat diakses tanpa token lokal.
401 token laporan tidak valid, 400 parameter tidak valid, 404 nama tidak
diizinkan, 405 metode selain GET, 503 database/audit gagal. Tidak ada SQL
dinamis dari pengguna: nama/kolom/order berasal dari allowlist di source,
limit/offset menggunakan parameter.

## Batas tahap

Kunci lokal bukan autentikasi pengguna/role aplikasi; hanya sandbox loopback
untuk uji operator. Jangan ekspos ke LAN/internet atau simpan di frontend.
Tidak ada CORS, API write, password hash, nomor telepon/rekening, akses tabel
bisnis langsung, fungsi transaksi, atau pembuatan objek. Hak akses report
dibatasi 11 view ditambah tiga objek health; 11 pemeriksaan izin efektif
termasuk penolakan akses lain. Tidak mengubah ACL database lain atau pg_hba.
Role PostgreSQL adalah per cluster; isolasi produksi perlu cluster/kebijakan
koneksi terpisah dan autentikasi/otorisasi pengguna.
Node tests memakai pool simulasi; verifikasi PostgreSQL 18 langsung
(003_backend_security.sql dan 004_reports.sql) serta 11 HTTP endpoint lokal
wajib sebelum menganggap tahap lulus. Jangan deploy produksi.
