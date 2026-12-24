# Backend KOPRA — Tahap 2B.3A (auth, transaksi bisnis read-only)

## Sandbox audit Windows terisolasi (5434/3091)

Untuk pengujian lokal terbaru gunakan cluster `D:\PROJECT\KOPRA-AUDIT-PG18`, PostgreSQL `127.0.0.1:5434`, database `kopra_test_audit_20261224` dan HTTP `127.0.0.1:3091`. Jangan gunakan launcher legacy untuk target ini; jangan mengubah cluster ARUshop pada port 5433.

- Konfigurasi sekali (stop hanya backend audit 3091 terlebih dahulu): `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\audit-local.ps1 -Configure` dari root repo. Password postgres lama diperlukan. Pilih postgres dan Owner baru tiga huruf kecil yang berbeda; API/AUTH dibuat otomatis dan berbeda. Hanya untuk cluster audit lokal, **sangat lemah dan tidak boleh digunakan untuk produksi atau jaringan**. File DPAPI berada di `%LOCALAPPDATA%\KOPRA-Audit-5434\credentials.xml`, terikat akun Windows/komputer. Jangan commit atau bagikan file tersebut.
- Mulai: `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\audit-local.ps1`. Tidak perlu mengetik kredensial lagi. Jangan gunakan `start-audit.js` setelah konfigurasi DPAPI karena launcher tersebut merotasi password API/AUTH.
- Uji Owner dan RBAC: `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\audit-local.ps1 -VerifyAll`. Backend audit yang berhenti dibuka di jendela terpisah. Enam akun simulasi dinonaktifkan setelah pengujian dan audit log dipertahankan; tidak ada perubahan transaksi bisnis.
- Uji batas sesi dan regresi: `cd backend; npm test`. Pengujian offline memakai jam sintetis untuk batas 30 menit idle, 8 jam absolut, 10 login/menit, 2 login bersamaan, 128 sesi, dan invalidasi token saat restart.
- Jika konfigurasi gagal setelah menyimpan file `pending-*.xml`, lanjut dengan `-Resume NAMA_FILE_PENDING` (lihat nama yang dicetak). Jangan ulang migrasi atau menghapus database.

Bukti operator 2026-12-24/25: replay migrasi 1–6 dan SQL 003/004/005 lulus pada port 5434; keamanan 11/11, rekonsiliasi 9/9, HTTP laporan 11/11, Owner dan RBAC 6/6, Node 23/23 PASS. Backend dan transaksi bisnis tetap read-only. Audit langsung cluster lama port 5433 masih tertunda; konfigurasi ini bukan kesiapan produksi.


Node.js 24, PostgreSQL 18; host loopback 127.0.0.1; API port 3090.
Upgrade dari 2B.1 tidak mengubah password API atau data bisnis.

## Upgrade sandbox Windows yang sudah lulus 2B.2

Hentikan hanya backend KOPRA. Checkout branch 2B.3A, lalu jalankan
`powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\upgrade-auth.ps1`.
Target tetap 127.0.0.1:5433 / kopra_test_20261223. Masukkan password postgres,
lalu buat password role AUTH khusus yang berbeda dari API. Ini tidak mereset
password API lama atau akun aplikasi. Jika migrasi gagal jangan lanjut.
Migrasi 001-005 tidak diubah. Jangan ulang upgrade-reports setelah migrasi 006.

Start dengan `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-backend.ps1`.
Prompt pertama password API lama, kedua password AUTH baru. Kunci laporan
internal dibuat otomatis. Backend tetap read-only dan menguji 11 laporan.
Health: stage 2B.3A, migrations [1,2,3,4,5,6], security 11/11, reconciliation 9/9.
Untuk fresh sandbox, setup-local replay hingga 006; setup-security memberi
password API, upgrade-auth memberi password AUTH.

Jika tabel users masih benar-benar kosong, setelah dependency terpasang,
jalankan secara eksplisit `scripts/bootstrap-owner.ps1` di terminal terpisah.
Membuat hanya username owner, role OWNER, satu audit log; abort jika tabel
sudah memiliki akun. Tidak mengubah akun lama atau catatan finansial.
Untuk pengujian lokal read-only, gunakan opsi eksplisit `-TestPassword3` pada
scripts/bootstrap-owner.ps1. Password tepat tiga huruf akan ditandai
sebagai hash uji, hanya diterima oleh sandbox kopra_test_20261223 port 5433
pada tahap 2B.3A. Jangan gunakan akun ini untuk transaksi atau produksi.
Password owner normal >=12 karakter dan bukan password database. Jangan memakai
password yang sama dengan role API/AUTH. Tidak ada akun default otomatis.
Setelah server aktif, jalankan `scripts/verify-auth.ps1`: login owner, me,
laporan stok, logout, token lama 401. Tidak mencetak token atau data bisnis.

## Autentikasi

POST /api/v1/auth/login JSON {username,password}; GET /api/v1/auth/me dan POST
/api/v1/auth/logout dengan Authorization: Bearer token sesi.
Password scrypt salt acak; hanya format baru yang didukung, akun dengan hash
lama tidak otomatis diubah. Respons login berisi token sesi dan profil tanpa
hash. Sesi hanya di memori (hilang saat restart), timeout idle 30 menit,
maksimum 8 jam, 128 sesi, maksimum 10 percobaan login/menit, 2 login bersamaan.
Status aktif, role dan fingerprint hash dicek ulang dari DB setiap akses sesi.
OWNER, ADMIN, AKUNTAN mendapat reports:read; role lain ditolak dengan 403.
Kunci internal 2B.2 dipertahankan untuk self-test. Tidak ada izin transaksi
tulis untuk role mana pun. Ini hanya untuk sandbox lokal; otorisasi bisnis,
audit login persisten, TLS dan deployment production masih tahap berikutnya.
Role AUTH hanya dapat menjalankan gateway autentikasi dan membaca view audit,
bukan membaca tabel users langsung atau menjalankan fungsi bisnis.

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

Kunci internal bukan autentikasi pengguna; seluruh layanan hanya sandbox loopback
untuk uji operator. Jangan ekspos ke LAN/internet atau simpan di frontend.
Tidak ada CORS, API write, password hash, nomor telepon/rekening, akses tabel
bisnis langsung, fungsi transaksi, atau pembuatan objek. Hak akses report
dibatasi 11 view ditambah tiga objek health; 11 pemeriksaan izin efektif
termasuk penolakan akses lain. Tidak mengubah ACL database lain atau pg_hba.
Role PostgreSQL adalah per cluster; isolasi produksi perlu cluster/kebijakan
koneksi terpisah dan autentikasi/otorisasi pengguna.
Node tests memakai pool simulasi; verifikasi PostgreSQL 18 langsung
(003_backend_security.sql, 004_reports.sql, 005_auth_security.sql), 11 HTTP endpoint lokal dan login nyata
wajib sebelum menganggap tahap lulus. Jangan deploy produksi.
