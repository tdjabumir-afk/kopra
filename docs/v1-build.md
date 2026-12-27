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
5. Penjualan: fungsi SQL 002 tidak mengandung susut jual 7%; kandidat 014 kini mengubah berat bayar terpisah. Selesaikan ongkos transport/tenaga kerja dan laba per penjualan.
6. Akuntansi: buku besar, tutup buku, koreksi, neraca/laba rugi/arus kas; dashboard, PDF dan Excel native.
7. Rancang integrasi ARUshop pada salinan sandbox (schema terpisah, backup dan compatibility gates); jangan ubah repository ARUshop, database utama atau layanan aktif sebelum hasil audit dan persetujuan deployment.
8. Final audit seluruh sistem: database baru, migrasi lengkap, role/password, browser/HTTP live, money/stock reconciliation, concurrency/retry, backup/restore, keamanan, UI dan UAT. Catat bukti dan commit di ROADMAP. Baru putuskan deployment.

## Increment 2 — sale weight and replay preparation
- Candidate 014 now adds `sales.shrink_pct=7`, `shrink_g`, `pay_g` and adjusts generated invoice total using the billable weight; existing `qty_g` remains physical inventory reserved and deducted once. This is a proposed accounting implementation of the separately agreed sale shrink; do not apply it to any historical database. Actual database acceptance and accounting review are pending. Transport/worker cost allocation remains pending.
- Workbench displays exact purchase/sale weight preview, using integer grams and rupiah; backend/database remain the authority. Example sale 1,000 kg × Rp12,000/kg: stock deduction 1,000 kg, shrink 70 kg, billed weight 930 kg, Rp11,160,000. Browser live audit pending.
- `node backend/src/build-v1/prepare-replay.js --prepare-audit-replay <new-directory>` only generates a separate replay package (007–014) for the final audit; pinned SHA-256 and exact guard replacements preserve the original sources. 013/014 have a committed version only in the generated copies, fresh `kopra_test_v1_build`, loopback 5434, previous manifests and cluster guards mandatory. No DB connections, credentials, migrations or server startup are performed. During final audit create a new empty sandbox, replay originals 001–006 then generated 007–014 in order, verify role permissions and reconciliation, run independent functional fixture tests, configure local role credentials, and inspect transaction and UI behavior before any production decision.
