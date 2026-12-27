# Pembangunan KOPRA V1 — build first, audit later

## Kebijakan disetujui 2026-12-27
Pembangunan berurutan di repository KOPRA saja, tanpa meminta persetujuan tiap subtahap. 🟠 berarti sebagian dibuat/menunggu; 🔵 berarti implementasi source lengkap tetapi belum audit; ✅ hanya bukti scope yang benar-benar lulus. Uji otomatis ringan selama build; replay, integrasi nyata, audit keuangan, keamanan, backup/restore, regresi ARUshop dan UAT di akhir. Tidak ada transaksi produksi atau perubahan pada ARUshop.

## Increment 1
- Backend candidate `backend/src/build-v1`: katalog 25 perintah memanfaatkan fungsi bisnis migrasi 002; daftar 30 proyeksi data/laporan, RBAC, exact bigint decimal strings, parameter binding, UUID idempotency, transaksi atomik dan gate target/manifest/ACL. Tidak ada SQL disediakan client.
- `database/build/014_operation_gateway.sql`: generated draft rollback-only, restricted runtime role; guard database baru `kopra_test_v1_build`, PostgreSQL 18, loopback 5434, manifest 1–13, empty data. Tidak masuk migrasi normal, tidak dijalankan. Final audit membutuhkan replay terpisah, promosi 013 terkontrol, uji grant/sequence/trigger, concurrency, idempotency/rollback, reconciliation, login role, serta review owner function.
- `frontend/workbench`: kandidat workspace modular KOPRA (master data, pembelian, piutang, kas, gudang, penjualan, akuntansi), tabel paginasi, form command, retry key per sesi, ekspor CSV halaman aktif dan cetak PDF melalui browser. Desain pelanggan existing tetap terpisah/dipertahankan. Tidak mengklaim workbook Excel asli, nota resmi atau laporan PDF final.
- Kandidat launcher `node backend/src/build-v1/start.js` fail-closed kecuali opt-in, exact sandbox baru dan credential lokal runtime terpisah; port 3098 loopback. Karena 013/014 belum dipersist, jangan jalankan launcher sebagai server operasional saat ini. Tidak ada password tersimpan.
- Bukti unit/mock 2026-12-27: backend 131/131 (7 tes baru), UI existing 25/25, syntax JS PASS; SQL generated exact dan signature cocok dengan 25 fungsi migrasi 002. PostgreSQL/powershell/browser nyata belum diuji. Tidak ada perubahan database.

## Pekerjaan berikutnya (tanpa mengulang audit lama)
1. Selesaikan master data dan integrasi UI pelanggan yang sudah ada, termasuk role, harga, desa, pembeli, gudang, dan manajemen karyawan; satukan kandidat 013 dan 014 dengan jalur replay baru yang aman. Perbaikan credential runtime .10B.2 dicatat pending dan masuk final sandbox readiness; jangan reset database lama.
2. Selesaikan alur kasir: pilih supplier/gudang, timbang, review nota, pembayaran, koreksi, print nota resmi dan histori. Validasi susut pembelian 7% dan jurnal.
3. Selesaikan kulakan, utang, cicilan, kartu per pelanggan dan limit; audit retry/persistensi. API write tetap tidak aktif sampai audit final.
4. Gudang: penyesuaian, transfer, opname, kartu dan HPP; review dual control.
5. Penjualan: susut jual 7% belum ada pada fungsi SQL 002; implementasikan berat fisik vs berat bayar terpisah tanpa menghitung susut ganda, ongkos transport/tenaga kerja dan laba per penjualan.
6. Akuntansi: buku besar, tutup buku, koreksi, neraca/laba rugi/arus kas; dashboard, PDF dan Excel native.
7. Rancang integrasi ARUshop pada salinan sandbox (schema terpisah, backup dan compatibility gates); jangan ubah repository ARUshop, database utama atau layanan aktif sebelum hasil audit dan persetujuan deployment.
8. Final audit seluruh sistem: database baru, migrasi lengkap, role/password, browser/HTTP live, money/stock reconciliation, concurrency/retry, backup/restore, keamanan, UI dan UAT. Catat bukti dan commit di ROADMAP. Baru putuskan deployment.
