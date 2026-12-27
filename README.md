# KOPRA Terpadu — Tahap 2B.3A: Autentikasi dan keamanan PostgreSQL 18

Repository khusus **tdjabumir-afk/kopra**. Tidak terhubung ke ARUshop2. Rancangan mengikuti Sistem Bisnis Kopra v1.1 (susut pembelian 7% dan standar susut gudang 7%). Backend lokal tersedia dalam mode read-only (health dan 11 laporan); transaksi API belum aktif; login aplikasi tersedia pada sandbox dengan role terpisah.

## Isi
- `database/migrations/001_schema.sql`: tabel master, pembelian, piutang kulakan, kas/bank, kasir, gudang, penjualan, jurnal, audit dan idempotency.
- `002_transaction_functions.sql`: fungsi transaksi dengan validasi role, saldo dan status; advisory transaction lock dan row locking.
- `003_reporting_views.sql`: saldo piutang, umur dan kartu piutang, stok, laba rugi, neraca, arus kas, neraca saldo dan rekonsiliasi.
- `004_backend_security.sql`: role API minimum unik per sandbox dan audit ACL.
- `005_read_only_reports.sql`: whitelist hak SELECT 11 view laporan dan audit akses.
- `006_auth_foundation.sql`: gateway login dan role auth read-only.
- `database/tests/005_auth_security.sql`: uji role auth dan akses terlarang.
- `database/tests/004_reports.sql`: kueri laporan memakai role API.
- `database/tests/003_backend_security.sql`: audit hak akses role API tanpa perubahan data.
- `backend/`: backend Node.js read-only; panduan upgrade di [backend/README.md](backend/README.md).
- `database/tests/001_smoke.sql`: simulasi menyeluruh menggunakan transaksi yang di-rollback.
- `database/tests/002_structure.sql`: verifikasi versi migrasi dan rekonsiliasi.
- `scripts/setup-local.ps1`: instalasi database uji baru secara aman. Tidak menimpa database lama.
- `.github/workflows/postgres-test.yml`: CI PostgreSQL 18 bila Actions tersedia.

## Uji lokal Windows (sandbox)
Pastikan PostgreSQL 18 sandbox di port 5433 sudah berjalan. Gunakan PowerShell:
```powershell
Set-Location D:\PROJECT
git clone https://github.com/tdjabumir-afk/kopra.git KOPRA
Set-Location .\KOPRA
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-local.ps1
```
Jika username PostgreSQL bukan postgres, jalankan dengan `-PgUser NAMA_PENGGUNA`; jika psql berada di lokasi lain, gunakan `-Psql "C:\path\psql.exe"`. Psql meminta password apabila diperlukan; jangan simpan password di repository.

Untuk database yang sudah ada, jangan jalankan setup-local lagi; gunakan [panduan upgrade laporan 2B.2](backend/README.md).

Default: database baru **kopra_test_20261223**, host 127.0.0.1, port 5433. Skrip menolak nama yang bukan kopra_test_... dan database yang sudah ada. Replay berikutnya harus memakai nama berbeda, misalnya `-Database kopra_test_replay_02`. Tidak ada perintah DROP/TRUNCATE database. Jangan jalankan migrasi langsung di database ARUshop.

Jika migrasi gagal, jangan hapus database; simpan log error untuk diagnosis. Gunakan database baru untuk uji berikutnya. Smoke test mengasersi angka transaksi dan mengonfirmasi seluruh perbedaan pada `kopra.v_reconciliation` adalah 0. Data simulasi di-rollback; nomor identity boleh memiliki gap.

## Aturan transaksi
- Uang integer rupiah, berat integer gram, susut pembelian otomatis dari netto fisik 7% (dibulatkan gram). Harga ditetapkan per grade dan disalin ke nota saat timbang.
- Contoh: bruto 1.000 kg, tara 20 kg, netto 980 kg, susut 68,6 kg, berat bayar 911,4 kg, harga Rp12.000/kg, total Rp10.936.800.
- Persediaan masuk 980 kg pada validasi, tidak bergantung pada pembayaran.
- Standar susut gudang 7% per lot/siklus, pengurangan aktual hanya setelah penimbangan dan persetujuan. Pembelian tidak dipotong lagi, siklus duplikat diblokir.
- Modal pengumpul menjadi piutang ketika dicairkan; pengajuan dan persetujuan belum mengubah saldo. Pelunasan dengan kopra, tunai atau transfer. Saldo dicek terhadap limit dan tagihan.
- HPP rata-rata tertimbang per gudang dan grade; reservasi penjualan mencegah stok kurang. Jurnal debit-kredit harus seimbang pada commit dan tidak dihapus.
- Idempotency: backend harus menjalankan lookup_request, fungsi bisnis dan record_request **dalam satu transaksi**; fungsi tersebut bukan pengganti autentikasi backend. Database belum dibuka untuk akses pengguna langsung.

## Tahapan setelah uji lokal
1. Uji migrasi PostgreSQL baru, smoke, rekonsiliasi, dan uji konkurensi dua koneksi.
2. Implementasi backend Node/PostgreSQL dengan autentikasi, izin service role khusus, migrasi checksum, idempotency dan uji API.
3. Integrasi frontend yang sebelumnya dibuat, kemudian pengujian kasir dan kulakan, gudang, pelaporan, backup/restore.
4. Uji keamanan, TLS, dan audit pembukuan sebelum transaksi sebenarnya.

Repository hanya menyimpan source code dan data uji buatan. Tidak ada password riil, database aktif, backup, atau data pelanggan yang boleh di-commit. Klasifikasi arus kas dan kebijakan akuntansi perlu konfirmasi akuntan. Database tahap ini belum merupakan aplikasi produksi.

## KOPRA V1 candidate (branch build/kopra-v1)

Candidate source for all operational modules is maintained separately from main and any ARUshop service. See [V1 build log](docs/v1-build.md), [isolated sandbox runbook](docs/v1-sandbox-runbook.md), [integration/deployment design](docs/v1-integration-deployment.md), and [final audit checklist](docs/v1-final-audit-checklist.md). All live audit and activation gates remain pending; do not apply the generated 014 SQL to a production or shared database.
