# Tahap 3A.1 — Audit struktur master data (25 Desember 2026)

## Lingkup dan hasil review source
Referensi: migrasi 001–006 di main setelah merge PR #1 (f413055). Belum mengubah skema atau menjalankan migrasi.

| Objek | Fondasi saat ini |
|---|---|
| `kopra.partners` | ID bigint identity, kode unik dan wajib, nama nonkosong, tiga jenis: PETANI, PENGUMPUL, PEMBELI; desa opsional, telepon dan rekening opsional, limit kredit rupiah, status aktif, tanggal dibuat. |
| `kopra.villages` | ID identity, nama desa nonkosong, pulau, kombinasi nama/pulau unik. |
| Pembelian | `purchases.partner_id` ke partners; fungsi new_purchase memeriksa pemasok aktif PETANI/PENGUMPUL. |
| Piutang kulakan | `advance_requests.partner_id`, `receivable_entries.partner_id` ke partners; limit kredit hanya PENGUMPUL; current_receivable, v_kulakan_balances dan v_kulakan_card sudah ada. |
| Penjualan | `sales.buyer_id` ke partners; fungsi new_sale memeriksa pembeli aktif PEMBELI. |
| Keamanan | Role API dan AUTH tidak diberi akses langsung ke tabel master; API laporan saat ini read-only. |

## Celah yang harus ditangani pada tahap lanjutan, bukan pada 3A.1
- Kode unik secara persis, tetapi belum ada normalisasi case/whitespace, larangan kode kosong atau pembangkitan kode server yang aman saat konkurensi. Audit data saat ini hanya mencari anomali; tidak memperbaiki otomatis.
- Identitas master menggunakan satu jenis per partner. Jangan mengubahnya atau menggabungkan orang yang sama atas dasar nama saja; aturan bisnis lintas jenis perlu diputuskan bila dibutuhkan.
- Belum ada kontrak API tambah/ubah/nonaktif, validasi telepon/rekening atau izin role untuk master data. Jangan memberi akses tulis langsung ke role laporan.
- Belum ada audit khusus perubahan partner atau proteksi perubahan jenis saat memiliki transaksi. Gunakan fungsi terotorisasi dan jejak audit; nonaktifkan, jangan hapus riwayat.
- Saldo diambil dari ledger/view, bukan kolom saldo yang bisa diedit manual. Limit tidak sama dengan saldo; jangan menambah duplikasi data.

## Verifikasi Windows (sandbox yang sudah ada)
Jalankan dari D:\PROJECT\KOPRA:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\audit-master-data.ps1
```

Memakai vault DPAPI yang sudah dikonfigurasi. Tidak perlu memasukkan password lagi selama vault masih valid. Hanya 127.0.0.1:5434 / kopra_test_audit_20261224 di D:\PROJECT\KOPRA-AUDIT-PG18; PostgreSQL 18, migrasi 1–6, transaksi REPEATABLE READ READ ONLY. Pemeriksaan 7 kelompok: target; kolom/identitas; constraint; FK/integrasi keuangan; ACL; anomali agregat; rekonsiliasi. Tidak ada baris pelanggan, password, token, DDL/DML atau perubahan data yang ditampilkan/dilakukan. Skrip tidak menyalakan server, merotasi password, atau mengakses ARUshop.

Bukti yang diperlukan: PASS 7/7 dan baris akhir `PASS: KOPRA 3A.1 MASTER DATA AUDIT 7/7 (READ ONLY)`. Jika ada STOP, simpan screenshot diagnosis; jangan melakukan perbaikan data otomatis. Review source bukan pengujian runtime. Tahap 3A.1 masih menunggu hasil sandbox Windows. Tahap induk 3A tetap belum selesai.
