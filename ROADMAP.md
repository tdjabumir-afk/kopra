# Roadmap Sistem KOPRA V1.0

Target: sistem pembelian, penjualan, kasir, piutang, gudang, akuntansi dan laporan PDF, terintegrasi dengan database utama ARUshop.

## Aturan status
- ✅ [x] Selesai dan terverifikasi dengan bukti pengujian.
- 🟠 [ ] Sedang dikerjakan.
- ⬜ [ ] Belum dikerjakan atau belum terverifikasi.
- Status awal berdasarkan percakapan sebelumnya; audit ulang sebelum memberi centang hijau.
- Setiap tahap selesai: perbarui checklist, tanggal, bukti pengujian dan commit terkait. Tahap induk hijau hanya jika seluruh subtahap lulus.

## Tahap 1 — Fondasi (dilaporkan selesai awal, menunggu verifikasi)
- [ ] 1A Arsitektur
- [x] ✅ 1B Repository GitHub — repository terverifikasi 2026-12-24
- [ ] 1C PostgreSQL
- [ ] 1D Struktur tabel
- [ ] 1E Migrasi awal
- [ ] 1F Rancangan UI

## Tahap 2 — Backend dan keamanan
- [ ] 2A Fondasi API
- [ ] 2B.1 Koneksi database
- [ ] 2B.2 Fungsi transaksi dan buku besar
- [ ] 2B.3A 🟠 Autentikasi dan keamanan transaksi (fokus sekarang)
- [x] ✅ 2B.3B Login Owner — PASS 2026-12-24 (6caa56f)
- [ ] 2B.3C Hak akses
- [ ] 2B.3D Token dan sesi — login/logout nyata dan unit test kedaluwarsa/revokasi lulus; audit batas sesi masih diperlukan
- [ ] 2B.4 Audit keamanan API
- [ ] 2B.5 Finalisasi backend GitHub

## Tahap 3 — Master data
- [ ] 3A Pelanggan dan pemasok
- [ ] 3B Pembeli
- [ ] 3C Harga harian
- [ ] 3D Riwayat harga
- [ ] 3E Pengaturan susut
- [ ] 3F Rekening dan kas
- [ ] 3G Pengguna dan karyawan

## Tahap 4 — Kasir pembelian
- [ ] 4A UI kasir
- [ ] 4B Pemilihan pelanggan
- [ ] 4C Input berat
- [ ] 4D Susut 7%
- [ ] 4E Harga pembelian
- [ ] 4F Potong piutang
- [ ] 4G Tunai dan transfer
- [ ] 4H Nota
- [ ] 4I Riwayat
- [ ] 4J Pembatalan berotorisasi
- [ ] 4K Anti-duplikasi

## Tahap 5 — Piutang dan utang
- [ ] 5A Pinjaman pelanggan
- [ ] 5B Buku piutang
- [ ] 5C Cicilan
- [ ] 5D Potong piutang melalui pembelian
- [ ] 5E Riwayat pinjaman
- [ ] 5F Saldo otomatis
- [ ] 5G Utang perusahaan
- [ ] 5H Laporan PDF
- [ ] 5I Rekonsiliasi buku besar

## Tahap 6 — Persediaan dan gudang
- [ ] 6A Stok masuk
- [ ] 6B Stok keluar
- [ ] 6C Berat fisik dan transaksi
- [ ] 6D Susut aktual gudang
- [ ] 6E Penyesuaian stok
- [ ] 6F Stock opname
- [ ] 6G Kartu persediaan
- [ ] 6H Harga pokok persediaan
- [ ] 6I Audit selisih

## Tahap 7 — Penjualan
- [ ] 7A Transaksi penjualan
- [ ] 7B Perusahaan pembeli
- [ ] 7C Susut penjualan 7%
- [ ] 7D Harga jual
- [ ] 7E Transportasi
- [ ] 7F Tenaga kerja
- [ ] 7G Tunai dan tempo
- [ ] 7H Nota
- [ ] 7I Laba penjualan

## Tahap 8 — Akuntansi
- [ ] 8A COA
- [ ] 8B Jurnal otomatis
- [ ] 8C Debit dan kredit
- [ ] 8D Buku besar
- [ ] 8E Kas masuk dan keluar
- [ ] 8F Pengeluaran
- [ ] 8G HPP
- [ ] 8H Neraca saldo
- [ ] 8I Laba rugi
- [ ] 8J Neraca
- [ ] 8K Arus kas
- [ ] 8L Tutup buku
- [ ] 8M Audit keseimbangan

## Tahap 9 — Dashboard dan laporan
- [ ] 9A Dashboard Owner
- [ ] 9B Grafik pembelian dan penjualan
- [ ] 9C Grafik keuntungan
- [ ] 9D Monitoring piutang
- [ ] 9E Monitoring stok
- [ ] 9F Laporan periodik
- [ ] 9G PDF
- [ ] 9H Excel
- [ ] 9I Cetak nota dan laporan

## Tahap 10 — Integrasi ARUshop
- [ ] 10A Backup
- [ ] 10B Audit konflik tabel
- [ ] 10C Schema KOPRA terpisah
- [ ] 10D Migrasi sandbox
- [ ] 10E Integrasi database
- [ ] 10F Uji Kios
- [ ] 10G Uji Driver
- [ ] 10H Uji Toko dan POS
- [ ] 10I Uji KOPRA
- [ ] 10J Audit integritas

## Tahap 11 — Audit final
- [ ] 11A Login dan akses
- [ ] 11B Pembelian
- [ ] 11C Penjualan
- [ ] 11D Piutang dan cicilan
- [ ] 11E Susut 7%
- [ ] 11F Stok
- [ ] 11G Laba rugi
- [ ] 11H Debit kredit
- [ ] 11I Concurrency
- [ ] 11J Anti-duplikasi
- [ ] 11K Keamanan API
- [ ] 11L Backup dan restore
- [ ] 11M Regression ARUshop
- [ ] 11N UAT

## Tahap 12 — Deployment
- [ ] 12A Finalisasi GitHub
- [ ] 12B Build produksi
- [ ] 12C Konfigurasi server
- [ ] 12D HTTPS
- [ ] 12E Backup otomatis
- [ ] 12F Panduan
- [ ] 12G Simulasi operasional
- [ ] 12H Go-live
- [ ] 12I Monitoring

## Aturan kerja
- GitHub dahulu, tarik lokal, build dan uji. Fokus satu tahap.
- Sandbox dan backup sebelum migrasi produksi; jangan merusak fitur ARUshop yang berjalan.
- Transaksi atomik, anti-duplikasi, koreksi dengan jejak audit; jangan hapus riwayat keuangan.
- Susut pembelian dan penjualan dicatat terpisah; hindari pengurangan stok ganda.
- Hak akses Owner, Admin, Kasir, Gudang, Keuangan; password kuat untuk produksi.
- Estimasi awal 28–43 hari kerja efektif, perlu validasi ulang.

## Log verifikasi
| Tanggal | Tahap | Bukti | Status |
|---|---|---|---|
| 2026-12-24 | 1B | Repository GitHub tersedia | ✅ |

| 2026-12-24 | 2B.3B | Sandbox lokal, commit 6caa56f: verify-auth.ps1 PASS login OWNER, session, report, logout, token revoked 401; migrasi 1–6, rekonsiliasi 9/9 | ✅ |
| 2026-12-24 | 2B.3A | Health dan login lulus; audit SQL dan keamanan tambahan belum diverifikasi | 🟠 |

| 2026-12-24 | 2B.3A | npm test pada sandbox lokal 6caa56f: 17/17 PASS, 0 gagal; audit PostgreSQL langsung masih diperlukan | 🟠 |
