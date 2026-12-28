# Roadmap Sistem KOPRA V1.0

Target: sistem pembelian, penjualan, kasir, piutang, gudang, akuntansi dan laporan PDF, terintegrasi dengan database utama ARUshop.

## Aturan status
- 🔵 [ ] Implementasi source lengkap, belum diaudit final; bukan siap produksi.
- ✅ [x] Selesai dan terverifikasi dengan bukti pengujian.
- 🟠 [ ] Sedang dikerjakan.
- ⬜ [ ] Belum dikerjakan atau belum terverifikasi.
- Status awal berdasarkan percakapan sebelumnya; audit ulang sebelum memberi centang hijau.
- Setiap tahap selesai: perbarui checklist, tanggal, bukti pengujian dan commit terkait. Tahap induk hijau hanya jika seluruh subtahap lulus.

## Tahap 1 — Fondasi (dilaporkan selesai awal, menunggu verifikasi)
- [ ] 1A Arsitektur
- [x] ✅ 1B Repository GitHub — repository terverifikasi 2026-12-24
- [x] ✅ 1C PostgreSQL — instance audit terpisah port 5434 aktif (2026-12-24)
- [x] ✅ 1D Struktur tabel — replay dan uji struktur lulus pada sandbox audit
- [x] ✅ 1E Migrasi awal — replay migrasi lengkap lulus pada sandbox audit
- [ ] 1F Rancangan UI

## Tahap 2 — Backend dan keamanan
- [x] ✅ 2A Fondasi API — backend lokal ready, 17/17 npm test lulus
- [x] ✅ 2B.1 Koneksi database — health nyata pada port 5433 lulus
- [x] ✅ 2B.2 Fungsi transaksi dan buku besar — smoke, rekonsiliasi 9/9 dan replay SQL sandbox audit lulus; API transaksi tulis belum aktif
- [x] ✅ 2B.3A Autentikasi dan keamanan transaksi — PASS untuk ruang lingkup sandbox read-only: replay SQL port 5434, HTTP 11/11 port 3091, proteksi 401/400/405, login Owner nyata pada port 3090 sebelumnya. Akses write, audit instance lama port 5433, hak akses aplikasi lengkap dan batas sesi bukan dinyatakan lulus.
- [x] ✅ 2B.3B Login Owner — PASS 2026-12-24 (6caa56f)
- [x] ✅ 2B.3C Hak akses — RBAC 6/6 pada HTTP dan PostgreSQL audit: OWNER/ADMIN/AKUNTAN laporan 200, KASIR/TIMBANG/GUDANG laporan 403; test accounts disabled, audit trail retained.
- [x] ✅ 2B.3D Token dan sesi — 23/23 npm test PASS termasuk idle 30 menit, absolut 8 jam, 10 login/menit, 2 login serentak, 128 sesi, token restart; integrasi logout, deactivation dan 401 juga lulus.
- [x] ✅ 2B.4 Audit keamanan API — lulus ruang lingkup read-only sandbox: SQL ACL, 11 view, 9 rekonsiliasi, HTTP 401/400/403/405, 11 laporan, RBAC 6/6, 23 unit/integration tests. Audit produksi/TLS/API tulis/regresi ARUshop tidak dinyatakan lulus.
- [x] ✅ 2B.5 Finalisasi backend GitHub — PR #1 merged ke main (f413055); uji ulang operator 2026-12-25: npm test 23/23 dan VerifyAll PASS untuk sandbox read-only (5434/3091).

## Tahap 3 — Master data
- [ ] 3A 🟠 Pelanggan dan pemasok
  - [x] ✅ 3A.1 Audit struktur master data — PASS 7/7 pada sandbox PostgreSQL 18 port 5434 (2026-12-25, checkout 6755b6c); semua anomali 0, rekonsiliasi 9/9, READ ONLY/ROLLBACK.
  - [x] ✅ 3A.2 Validasi identitas dan kode pelanggan — kandidat 007 PASS SQL/ACL/regresi keuangan/11 laporan dan concurrency 6/6 unik pada database kandidat terpisah port 5434 (2026-12-25, checkout c9dbbf1); PR #2 merged (5f67a20). Belum dipromosikan ke jalur migrasi normal/HTTP.
  - [x] ✅ 3A.3 Backend API master data — kandidat terverifikasi 2026-12-26; seluruh 3A.3.1–3A.3.7 lulus dalam ruang lingkup sandbox, PR #8 merged; produksi belum aktif.
    - [x] ✅ 3A.3.1 Audit integrasi backend dengan migrasi 007 — PASS 8/8 READ ONLY pada checkout b1f9a40 (2026-12-25), API/AUTH existing login nyata, 11 laporan, ACL 11/11, rekonsiliasi 9/9, kandidat simulated ACL dan penolakan versi 007/HTTP 503 sesuai desain.
    - [x] ✅ 3A.3.2 API daftar dan pencarian pelanggan — kandidat PASS Windows 9/9 pada 6b1aa41 (2026-12-25), PR #3 merged; role master read terpisah, OWNER/ADMIN, legacy backend tetap, produksi belum aktif.
    - [x] ✅ 3A.3.3 API tambah pelanggan — kandidat PASS Windows 10/10 pada aa986ce (2026-12-25), PR #4 merged; kode otomatis, idempotensi, audit atomik, role terpisah; produksi belum aktif.
    - [x] ✅ 3A.3.4 API edit pelanggan — kandidat PASS Windows 10/10, unit 50/50 pada 0bcad71 (2026-12-25), PR #5 merged; edit parsial, version conflict, idempotensi, batas kredit, audit dan ACL terverifikasi; produksi belum aktif.
    - [x] ✅ 3A.3.5 API aktif dan nonaktif pelanggan — kandidat SQL rollback dan Windows 10/10 PASS pada ebd0ddf (2026-12-25), PR #6 merged; role, status, kewajiban, transaksi belum selesai, audit, race dan rekonsiliasi terverifikasi; produksi belum aktif.
    - [x] ✅ 3A.3.6 Validasi token, role dan anti-duplikasi — Windows PASS 14/14, unit 59/59 (2026-12-25), produksi belum aktif.
    - [x] ✅ 3A.3.7 Pengujian API dan regresi backend lama — 3A.3.7A baseline Windows PASS 2/2; 3A.3.7B unified HTTP PostgreSQL nyata PASS 14/14, legacy 2/2, ACL 11/11, RBAC 6/6, rekonsiliasi 9/9, cleanup PASS (2026-12-26, checkout e6508b9); unit/mock 69/69; PR #8 merged (970805c).
  - [x] ✅ 3A.4 Form tambah, edit dan pencarian — kandidat terverifikasi 2026-12-26; PR #9 merged e91ea71, produksi belum aktif.
    - [x] ✅ 3A.4A UI kandidat dan preview demo — source e55764d, unit/contract Windows 8/8 PASS serta demo manual desktop operator berhasil (2026-12-26); browser otomatis/responsif dan PostgreSQL nyata tetap gate 3A.4B/C.
    - [x] ✅ 3A.4B Integrasi UI dengan API PostgreSQL kandidat (same-origin; tanpa aktivasi produksi) — 2026-12-26, source 6f3f168, checkout b4cb434: backend 81/81, SQL 3A.4B.1 PASS, HTTP nyata 14/14 + legacy 2/2, katalog desa create/edit round trip PASS; browser acceptance 3A.4C masih terpisah.
      - [x] ✅ 3A.4B.1 Replay kandidat terpisah 1–12 dan gateway katalog desa read-only — Windows SQL PASS 2026-12-26 (source 6f3f168); dropdown UI contract PASS, uji HTTP/browser tetap 3A.4B.2/C.
      - [x] ✅ 3A.4B.2 Uji HTTP PostgreSQL nyata, pilihan desa create/edit, keamanan, cleanup dan regresi legacy — PASS 14/14 + 2/2, checkout b4cb434, 2026-12-26.
    - [x] ✅ 3A.4C Uji alur browser, akses, error, konflik, responsif dan finalisasi GitHub — source 897d20b, Windows browser/DB acceptance 3/3 PASS; review visual 4/4 dan PR #9 merged e91ea71 (2026-12-26).
      - [x] ✅ 3A.4C.1 Browser desktop/mobile, live PostgreSQL, RBAC, konflik dan regresi — Windows PASS 3/3, source 897d20b.
      - [x] ✅ 3A.4C.2 Review screenshot demo desktop/HP dan finalisasi PR/merge — visual 4/4 PASS (mobile emulation, bukan HP fisik), PR #9 merged e91ea71, hasil merge identik dengan feature tip a9df7bd.
  - [ ] 3A.5 Integrasi informasi saldo piutang
    - [x] ✅ 3A.5A Audit database piutang dan kulakan — 2026-12-26, source d4b7387, Windows PostgreSQL 8/8 PASS, report ACL 11/11, rekonsiliasi 9/9, rollback/zero fixture PASS, tujuh database terdahulu verified; PR #10 merged d5aeb48. Temuan idempotensi raw repayment tetap terbuka (write API diblokir sampai aman).
    - [ ] 3A.5B API read-only informasi saldo, umur dan kartu piutang per pelanggan
    - [ ] 3A.5C UI informasi saldo dan acceptance browser/PostgreSQL
  - [ ] 3A.6 Hak akses dan anti-duplikasi
  - [ ] 3A.7 Pengujian menyeluruh
  - [ ] 3A.8 Merge GitHub dan finalisasi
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
| 2026-12-24 | 1C–1E, 2B.2, 2B.3A | Replay lokal terisolasi port 5434, kopra_test_audit_20261224: setup-local sukses; 003 PASS 11 ACL, 5 penolakan, 9 rekonsiliasi; 004 PASS 11 view; 005 PASS 4 penolakan dan gateway login; rollback. Berdasarkan screenshot operator; audit langsung port 5433 tertunda karena kredensial. | ✅ (replay saja) |
| 2026-12-24 | 2B.3A | Screenshot operator: launcher audit commit 772c3d5; HTTP port 3091, migrasi 1–6, security 11/11, rekonsiliasi 9/9, proteksi HTTP 401/400/405, 11/11 endpoint laporan PASS. Scope read-only sandbox. Audit port 5433 lama masih tertunda. | ✅ |

| 2026-12-24 | 2B.3C (persiapan) | Commit f5b3ebe: screenshot operator menunjukkan isolated PostgreSQL 5434 restart, SCRAM dan role terbatas tervalidasi, login postgres/API/AUTH PASS dengan konfigurasi baru, hash Owner test PASS, penyimpanan DPAPI lokal PASS. Password tiga huruf khusus sandbox; HTTP setelah rotasi belum diuji. | ✅ (konfigurasi saja) |
| 2026-12-24 | 2B.3C (persiapan) | Startup menggunakan DPAPI setelah perubahan password tiga huruf: security 11/11, rekonsiliasi 9/9, migrasi 1–6, HTTP 11/11 dan proteksi 401/400/405 PASS pada port 3091. Terminal kembali ke prompt; liveness dan Owner/RBAC end-to-end masih akan diverifikasi. | ✅ (startup) |

| 2026-12-24 | 2B.3B–2B.3D | Commit 1c3e70e: VerifyAll PASS Owner dan 11 laporan, role 6/6, anon/wrong credentials 401, 200/403 sesuai role, logout/revocation 401 termasuk akun dinonaktifkan; semua akun simulasi nonaktif dan audit trail tersimpan. Sandbox port 5434/3091. | ✅ (RBAC; batas sesi masih tertunda) |

| 2026-12-25 | 2B.3D, 2B.4 | Screenshot operator: npm test 23/23 PASS, 0 gagal/skip/cancel, durasi 7,825 s; batas sesi/login, invalidasi restart, proteksi API, ACL konfigurasi dan laporan. Bukti SQL dan RBAC sebelumnya mendukung audit tahap read-only sandbox. | ✅ |

| 2026-12-25 | 2B.5 | PR #1 ditinjau dan merged ke main (f413055). Dua skrip konfigurasi sandbox lama diperbaiki dengan transaksi READ WRITE eksplisit; belum dieksekusi ulang pada port 5433. Tidak ada GitHub Actions run pada head cf20692. Menunggu uji ulang lokal main dengan npm test dan VerifyAll pada sandbox 5434/3091. | 🟠 |

| 2026-12-25 | 2B.5 | Screenshot operator setelah instruksi pull main: npm test 23/23 PASS, 0 gagal/skip/cancel, 7,782 s; VerifyAll PASS: Owner, 11/11 laporan, logout/revocation 401, RBAC 6/6 (200/403 sesuai role), akun simulasi nonaktif, audit trail tersimpan, target database audit 5434 read-only dengan migrasi 1–6. SHA checkout tidak tampak pada screenshot; merge f413055 terverifikasi di GitHub. Tidak mencakup API tulis, produksi atau regresi ARUshop. | ✅ |

| 2026-12-25 | 3A.1 | Review migrasi 001–006: partners/villages tersedia, FK transaksi, limit kredit, view piutang; celah kode kosong/normalisasi/CRUD terotorisasi didokumentasikan. Audit SQL read-only dan launcher DPAPI tersedia (b3d72c3/e1a703c/dffae2ce), konsistensi source statis 9/9; PostgreSQL/PowerShell tidak tersedia di lingkungan review, menunggu PASS 7/7 operator Windows. Tidak ada migrasi, perubahan data atau ARUshop. | 🟠 |

| 2026-12-25 | 3A.1 | Screenshot operator Windows checkout 6755b6c (HEAD main, origin/main): audit master data 7/7 PASS; PostgreSQL 18 port 5434, migrasi 1–6, kolom/identity/default, PK/UNIQUE/CHECK, 5 FK tanpa cascade, ACL API/AUTH, 6 agregat anomali semuanya 0, rekonsiliasi 9/9 tanpa selisih, READ ONLY dan ROLLBACK. Tidak menguji CRUD, produksi atau ARUshop. | ✅ |

| 2026-12-25 | 3A.2 | Draft PR #2 head c9dbbf1: kandidat migrasi 007, SQL 8 kelompok, 6 koneksi concurrency, launcher DPAPI untuk database baru kopra_test_3a2_20261225; static source 11/11 dan Node syntax PASS, file GitHub terverifikasi. Runtime PostgreSQL/PowerShell belum tersedia di lingkungan review; menunggu bukti operator. Existing audit 1–6, backend aktif, ARUshop tidak diubah. | 🟠 |

| 2026-12-25 | 3A.2 | Screenshot operator Windows checkout c9dbbf1 (HEAD dan origin feature/kopra-3a2-partner-identity): final launcher PASS SQL/ACL/finance regression, 11 view laporan, rekonsiliasi 9/9 nol, 6/6 concurrent partner requests menghasilkan 6 kode berbeda, semua fixture rollback, user_count_after_rollback=0. PR #2 merged ke main (5f67a20); perubahan hanya 5 file kandidat baru, bukan migrasi normal/backend aktif. Tidak ada GitHub Actions runs pada head tersebut; bukti runtime lokal operator. Produksi dan write HTTP belum diuji. | ✅ (kandidat) |

| 2026-12-25 | 3A.3.1 | Review source backend, 007 dan idempotency; Node syntax PASS dan harness aktual handler/mock SQL 8/8 PASS: legacy version 6/11 laporan, version 7 ditolak health/report 503. Audit runner read-only dan kontrak design tersedia (f18cc5d/d702b46/27014b4); file GitHub terverifikasi. Menunggu runtime Windows 8/8 (existing login nyata API/AUTH; candidate session identity simulasi role tanpa password, bukan login nyata). Tidak ada perubahan executable backend lama, skema, role, password, data, atau ARUshop. | 🟠 |

| 2026-12-25 | 3A.3.1 | Screenshot operator Windows checkout b1f9a40 (HEAD main, origin/main): PASS 8/8 integration audit READ ONLY. Dua database audit port 5434, existing migrasi 1–6, kandidat 1–7; password role kandidat NULL dan empat fungsi invoker bukan PUBLIC, login API/AUTH existing langsung dan ACL 11/11, rekonsiliasi 9/9, 11 HTTP report dan 401/400/405 PASS. Candidate role melalui simulasi session authorization, tanpa aktivasi password; hak master/sequence/fungsi ditolak, legacy startup KOPRA_MIGRATIONS_MISMATCH dan HTTP 503 sesuai fail-closed. Tidak mengaktifkan API master, promosi 007, role tulis, atau produksi. | ✅ (audit) |
| 2026-12-25 | 3A.3.2 | Kandidat branch feature/kopra-3a32-master-read (6b1aa41), draft PR #3; gateway baca OWNER/ADMIN, role master read terpisah, database kandidat baru 1–8 pada port 5434. Unit mock SQL/HTTP 9/9 PASS; syntax verifier PASS. File GitHub 7/7 cocok. Menunggu regresi backend dan verifikasi PostgreSQL/HTTP nyata 9/9 lewat test-master-read-3a32.ps1. Migrasi reguler, backend 3091 dan database sebelumnya tidak diubah. | 🟠 |

| 2026-12-25 | 3A.3.2 | Screenshot operator Windows checkout 6b1aa41 (HEAD dan origin feature): PASS 9/9 kandidat 008, actual role master-read/auth login, OWNER/ADMIN allowed; anonymous 401, empat role lain 403; literal search/filter/pagination/detail, direct table/write/sequence denied, logout dan disabled revocation, ACL laporan 11/11 dan rekonsiliasi 9/9 tetap. Seluruh user/partner sintetis inactive, password sementara dicabut, tidak ada penghapusan. PR #3 merged ke main (5f8b582); bukti runtime operator, bukan GitHub CI. Migrasi normal/backend lama tidak berubah; produksi belum aktif. | ✅ (kandidat) |

| 2026-12-25 | 3A.3.3 | Kandidat draft PR #4 (aa986ce), database terpisah 1–9 port 5434, role create terpisah, OWNER/ADMIN, kode otomatis, idempotency+audit atomik, unik nama normalisasi/kategori/desa (aturan kandidat). Unit mock 7/7 PASS, syntax runner PASS; file GitHub 8/8 cocok. Menunggu runtime PostgreSQL Windows 10/10, termasuk concurrency, read ACL, report 11/11 dan rekonsiliasi 9/9 serta cleanup. Migrasi reguler dan executable legacy/3A.3.2 tidak berubah. | 🟠 |

| 2026-12-25 | 3A.3.3 | Log operator Windows checkout aa986ce (HEAD dan origin feature): PASS 10/10 migrasi 1–9, actual create/read/auth login, RBAC, kode 3 kategori, bigint exact, 10 invalid, replay 201/200 dan conflict 409, race 201/200 dan 201/409, 7 rows/audit/idempotency records masing-masing, SQL/read ACL, revoke, laporan 11/11, reconciliation 9/9, semua user/partner sintetis inactive dan password sementara dicabut, audit retained. PR #4 merged ke main b5ca85d; bukti runtime operator (bukan GitHub CI). Migrasi reguler dan executable backend lama tidak berubah, produksi belum aktif. | ✅ (kandidat) |

| 2026-12-25 | 3A.3.4 | Kandidat draft PR #5 (6ac5a11), database terpisah 1–10 port 5434; role edit terpisah, PATCH parsial OWNER/ADMIN, version conflict, idempotency, immutable identity, kontak masked, credit exposure, unique candidate 009. Unit mock 8/8 PASS, syntax runner PASS; file GitHub 9/9 cocok. Menunggu runtime PostgreSQL Windows 10/10 termasuk race, HTTP pending exposure dan SQL disbursed exposure rollback, gateway create/read, ACL laporan 11/11, rekonsiliasi 9/9 dan cleanup. Migrasi reguler/executable legacy/read/create tidak berubah. | 🟠 |

| 2026-12-25 | 3A.3.4 | Screenshot checkout 6ac5a11: migrasi 010 COMMIT dan grup 1/10 actual role connections PASS; STOP HTTP expected 200 got 400 (endpoint tidak diketahui). Diagnostik branch 3a1bcd2 menambah probe SQL snapshot, phase/role, endpoint dan status/code aman serta explicit cleanup, real synthetic auth regression dan minimization test. Unit 10/10 PASS; menunggu -Resume, root cause belum dikonfirmasi. Tidak ada perubahan SQL/migrasi/password lama. | 🟠 |

| 2026-12-25 | 3A.3.4 | Windows 3a1bcd2: full unit 49/49 PASS; isolated migration group 1/10 and direct SQL snapshot PASS; HTTP owner PROFILE_GET 400/22023; failure cleanup PASS. Root cause confirmed: GET handler omitted parsed partner ID when calling getProfile, binding undefined instead of bigint. Fix 0882f85, regression e3efdcf asserts exact actor/route bigint in mocked SQL and actual HTTP; before fix 8/11 PASS (3 fail including exact binding), after 11/11 PASS. Both GitHub files verified. No SQL/migrations, legacy backend, credentials or prior features changed. Still awaiting Windows -Resume full 10/10; do not merge or enable production. | 🟠 |

| 2026-12-25 | 3A.3.4 | Windows e3efdcf: PASS 1–6/10 including snapshot, access, partial edit, validation, idempotency, concurrency; group 7 STOP credit obligation protection P0001, cleanup PASS. Source review identifies missing CASH shift prerequisite in disbursement fixture: cash_event explicitly rejects non-CAPITAL CASH without open shift. Commit 0bcad71 opens synthetic KASIR shift and disburses through actual cashier in same rollback-only transaction, asserts DISBURSED remaining 200, verifies shift/advance/cash rollback, adds fixed per-step diagnostic labels. Syntax check PASS and GitHub file verified. No changes to financial functions, ACL, migrations, passwords, legacy backend. Runtime 10/10 still required. | 🟠 |

| 2026-12-25 | 3A.3.4 | Windows operator evidence 2026-12-25 09:24, tested exact head 0bcad71: npm tests 50/50 pass, fail 0; acceptance 10/10 PASS on isolated PostgreSQL 18 candidate (migrations 1–10), including pending and disbursed credit-exposure rejection, rollback of financial fixtures, concurrent edits, idempotent replay, contact preservation, restricted role access, 11/11 report ACL, 9/9 reconciliations, session revocation, all synthetic partners/users inactive and temporary passwords removed; prior four DB targets verified read-only. Legacy backend unchanged. Runtime acceptance evidence is operator screenshot, not GitHub CI or production activation. PR #5 merged ke main 69bf9aa; kandidat 007–009 hanya perluasan target sandbox/replay role, migrasi reguler 1–6 dan executable sebelumnya tidak berubah. | ✅ (kandidat) |

| 2026-12-25 | 3A.3.5 | Branch feature/kopra-3a35-partner-status dibuat dari main 9a9dd36; kontrak status dan rencana pengujian 11d5b9a disimpan. Kandidat 011 terisolasi; tidak ada implementasi atau perubahan database. | 🟠 |

| 2026-12-25 | 3A.3.5 | Kandidat draft PR #6 a7a93e7: user menyetujui blokir transaksi belum selesai walau saldo nol. SQL 011 status gateway role khusus, kewajiban modal/utang/piutang/draft/settlement, version dan idempotensi, audit, READ COMMITTED. 007–010 replay target & role identifier only. Unit/mock HTTP 59/59 PASS (9 baru; stub pg lokal), Node syntax PASS; fresh review, guard isolation ditambahkan. SQL/PowerShell runtime Windows belum dijalankan; menunggu test SQL rollback dan 10/10, belum merge atau aktif produksi. | 🟠 |

| 2026-12-25 | 3A.3.5 | Windows a7a93e7: SQL main acceptance PASS (pending/approved/disbursed advances, draft/unpaid purchases and sales, pending settlement, settled history, audit and role gates), explicit ROLLBACK. Second isolation test failed parser because generated DO block used single $ delimiter instead of matching dollar quote. Commit ebd0ddf fixes only test block delimiters to $isolation$; GitHub content verified, no migration/business/backend changes. Windows -Resume pending isolation SQL and HTTP acceptance 10/10; not merged. | 🟠 |

| 2026-12-25 | 3A.3.5 | Windows operator evidence 2026-12-25 09:35 at exact head ebd0ddf: prior five databases verified read-only, SQL obligations/history rollback PASS including repeatable-read rejection, isolated migrations 1–11, actual restricted role logins and HTTP acceptance 10/10; OWNER/ADMIN only, strict boolean/bigint, version/no-op/replay/conflict, concurrent status and finance serialized, pending advance blocked, read/create/edit roles isolated, four status audits/five keys and identity/contacts preserved, report ACL 11/11, reconciliation 9/9, session revocation and all synthetic users/partners inactive and temporary passwords removed. Runner exited successfully; its npm test gate must have passed (59/59 previously verified with mock DB; exact Windows unit count not shown in this screenshot). Evidence operator screenshot, not GitHub CI. No production activation. PR #6 merged ke main 2fd3163; kandidat 007–010 hanya target replay/role identifier; migrasi reguler dan executable sebelumnya tidak berubah. | ✅ (kandidat) |

| 2026-12-25 | 3A.3.6 | Branch feature/kopra-3a36-master-security: verifier 448f224 dan runner c35f7f7. Audit mengulang status HTTP nyata, login/RBAC, kewajiban/race; tambahan SQL nyata read/create/edit/status lintas gateway, replay dan konflik key lintas aksi, duplikasi/race, token role/password/disable/logout/idle 30 menit/absolute 8 jam (clock injeksi dengan lookup DB nyata), audit dan rekonsiliasi. Node syntax PASS, regresi unit/mock 59/59 PASS; PostgreSQL dan PowerShell Windows belum dieksekusi di lingkungan asisten. Lima database sebelumnya hanya diverifikasi read-only; hanya kandidat 3a35 migrasi 1–11 menerima fixture sintetis sementara dengan guard dan cleanup. Tidak mengubah migrasi, executable layanan, port, credential tetap, produksi atau ARUshop. Bukan server HTTP gabungan; menunggu Windows 14/14 sebelum merge. | 🟠 |

| 2026-12-25 | 3A.3.6 | Screenshot operator Windows 09:48: unit 59/59, audit 14/14, ACL 11/11, reconciliation 9/9, cleanup PASS. Expected checkout 3bd30f3; SHA not visible in screenshot. Legacy unchanged; no production activation. | ✅ (kandidat) |

| 2026-12-25 | 3A.3.7 | Screenshot operator Windows 09:52: baseline regression 2/2 PASS, candidate security 14/14, legacy Owner and reports 11/11, RBAC 6/6, reconciliation 9/9, isolated PostgreSQL 5434, cleanup PASS. Expected checkout 3811a42; SHA not visible. Unified HTTP integration explicitly not covered; no production activation. | 🟠 |

| 2026-12-26 | 3A.3.7B | Cabang feature/kopra-3a37-api-regression: server 0168f8d, perbaikan gate identitas pool auth 71758dc, tes mock b09d4ec dan c39b845. Tes baru membuktikan bug awal (6/7), perbaikan 7/7, tambahan body limit 8/8; npm test lengkap 67/67 PASS pada Node 24.24.0 dengan pool tiruan dan HTTP loopback, termasuk 59 tes lama. Sintaks empat modul unified PASS; blob server dan tes GitHub cocok dengan file yang diuji. Bukan verifikasi PostgreSQL Windows, transaksi HTTP nyata, concurrency, rekonsiliasi atau cleanup fixture. Tidak ada migrasi, operasi database, perubahan kredensial, produksi atau ARUshop. Tahap tetap oranye; belum merge ke main dan UI belum dimulai. | 🟠 |

| 2026-12-26 | 3A.3.7B | Supplemental HTTP assertions 5e54ac0, unit guards fc828e1, audit clock 17f5eaa, opt-in existing synthetic harness e29bd61, Windows switch 632bb97 and runner f712150; docs 69f79b3. Node 24.24.0: 69/69 unit/mock PASS; syntax PASS; missing-admin and invalid-mode guard exit 1 before DB; six changed code/script blobs match GitHub. Runner uses the existing guarded 3A.3.5 candidate (5434), prior five DBs read-only, same role pools/fixture cleanup, status/finance checks through unified HTTP, all-route RBAC, create/read/edit/status, conflicts/races and session revocation; legacy audit still separate. No real Windows/PostgreSQL runtime or PowerShell execution in assistant environment; awaiting operator 14/14, supplemental HTTP PASS, legacy 2/2, ACL/reconciliation/cleanup. No production or ARUshop changes. Code pending merge; only roadmap status on main. | 🟠 |

| 2026-12-26 | 3A.3.7B / 3A.3 | Dua screenshot operator Windows 08:31–08:32: exact checkout e6508b9; audit unified HTTP 14/14, supplemental all-route RBAC/shared session/create/list/detail/profile/edit/status/replay/conflict/races/strict validation PASS, pending advance and finance/status concurrency PASS, session revocation PASS, report ACL 11/11, reconciliation 9/9, legacy Owner/report/RBAC 6/6 and regression 2/2, cleanup PASS (synthetic users/partners inactive, temporary passwords removed, audit retained). Unit/mock 69/69 sebelumnya terverifikasi oleh asisten; jumlah Windows tidak tampak di screenshot, tetapi runner mensyaratkan npm test sukses. PR #8 merged 970805c; GitHub compare e6508b9 -> main setelah merge menunjukkan files=[] (isi identik dengan checkout teruji). Hanya kandidat, port 5434, migrasi 1–11; tidak ada aktivasi produksi, perubahan ARUshop, atau UI pelanggan. Seluruh 3A.3.1–3A.3.7 selesai dalam ruang lingkup kandidat; lanjut 3A.4. | ✅ (kandidat) |

| 2026-12-26 | 3A.4A | Branch feature/kopra-3a4-customer-ui, commit e55764d: delapan file baru hanya frontend/customer; prototipe KOPRA Terpadu v1.0 dijadikan referensi hijau tua/emas. UI daftar/pencarian/filter/paginasi/detail/tambah/edit/status, contact preserve/replace/clear, exact bigint rupiah/versi, idempotency retry, role/login/logout. Preview loopback 3096 fixture sintetis in-memory; validator backend terverifikasi dipakai tanpa koneksi DB. Node 24.24.0 unit/contract 8/8 PASS, syntax PASS, backend unit/mock 69/69 PASS; delapan blob cocok dengan GitHub. Browser acceptance disiapkan tetapi Chromium lokal gagal launch (binary tidak tersedia); tampilan Windows dan integrasi HTTP nyata belum diuji. ID desa opsional sampai API pemilih desa tersedia, piutang 3A.5 belum ditambahkan. Tidak ada perubahan backend/database/ARUshop atau aktivasi produksi. | 🟠 |

| 2026-12-26 | 3A.4A | Operator Windows menarik branch feature/kopra-3a4-customer-ui (expected checkout 4052428, source e55764d; SHA tidak tampak pada screenshot). Screenshot 08:45–08:53: Node test 8/8 PASS; preview 3096 no DB; daftar dan form tampil, ID desa manual tidak valid ditolak, kemudian tambah PTN-00013, pencarian, edit dan nonaktif berhasil; tombol edit dinonaktifkan, operator menyatakan uji berhasil. Selesai dalam ruang lingkup demo desktop; pengujian browser otomatis/responsif serta real API tetap di 3A.4B/C. | ✅ (demo) |

| 2026-12-26 | 3A.4B | Feature branch commit 6f3f168: 23 blob cocok dengan source lokal; Node 24.24.0 backend 81/81 dan UI 10/10 PASS, syntax PASS. Menambah 012 terbatas untuk database baru kopra_test_3a4b_20261226 (5434), replay sumber 007–011 checksum-verified hanya mengganti guard target pada salinan sementara, gateway katalog OWNER/ADMIN, pemilih nama desa dengan ID bigint string dan perbaikan scroll dialog; server same-origin dan opt-in audit real PostgreSQL. Tidak mengubah migrasi asli atau server legacy; belum ada eksekusi PowerShell/SQL Windows, tidak mengklaim PASS PostgreSQL. Gate 3A.4B.1 lalu 3A.4B.2; tidak aktivasi produksi atau ARUshop. | 🟠 |

| 2026-12-26 | 3A.4B.1 | Screenshot operator Windows 09:02–09:04: backend unit 81/81 PASS; awalnya koneksi audit 5434 ditolak, pg_ctl status no server running. Setelah instance audit dihidupkan kembali, kandidat 012 COMMIT dan ACL/rekonsiliasi lama PASS; SQL katalog desa, role isolation, search, pagination, exact ID, reconciliations dan ROLLBACK PASS; runner final menyatakan migrasi 1–12 kandidat terpisah, enam database sebelumnya preserved. Source terkait 6f3f168 (checkout sebelumnya f9a9391; SHA tidak terlihat di screenshot). Tidak ada aktivasi produksi; lanjut 3A.4B.2 uji HTTP nyata dan regresi legacy. | ✅ (SQL kandidat) |

| 2026-12-26 | 3A.4B.2 / 3A.4B | Output PowerShell operator, exact checkout b4cb434891c986f343c36f44f157d1fc2f7ca58d (source 6f3f168): backend Windows 81/81, enam database sebelumnya verified read-only; isolated candidate 1–12, five actual restricted role logins; unified HTTP 14/14 dengan role gates, strict validation, concurrency dan idempotency, protected obligations, session revocation, catalog PostgreSQL HTTP/same-origin assets dan selected name/ID create/edit round trip PASS, report ACL 11/11, reconciliation 9/9, semua synthetic partners/users inactive dan temporary passwords removed. Legacy regression 2/2, Owner reports 11/11, RBAC 6/6, test accounts disabled, audit retained. Kedua gate 3A.4B.1 dan .2 selesai dalam scope kandidat; 3A.4C browser nyata visual/responsif belum terverifikasi, feature branch belum merge, tidak mengaktifkan produksi. | ✅ (integrasi kandidat) |

| 2026-12-26 | 3A.4C | Source 2554549, delapan blob GitHub identik dengan source lokal. Backend 82/82, UI contract 10/10 dan Node syntax PASS. Browser demo desktop/mobile ditambah pemilih nama desa, edit desa dan error dialog responsif; audit opt-in PostgreSQL nyata dengan OWNER/ADMIN/KASIR, desa create/edit, exact rupiah, duplicate/stale konflik dua sesi, status dan logout. Runner Windows memakai Playwright di LOCALAPPDATA dan Chrome/Edge terpasang, demo gate sebelum akses DB, screenshot demo only, cleanup sebelumnya tetap wajib, legacy regression. Uji browser assistant tidak dapat launch karena executable Chromium tidak tersedia (dua tes gagal di startup, bukan bukti lulus). Menunggu operator Windows 3/3 dan review screenshot; belum merge atau aktivasi produksi. | 🟠 |

| 2026-12-26 | 3A.4C | Screenshot Windows 10:08: demo gate reached live PostgreSQL audit, six prior databases read-only, 1–11/14 and unified HTTP/catalog round trip PASS, stopped at BROWSER_ROLE_LOGIN, failure cleanup verified; not final PASS. Code review identified test erroneously waited for mobile ADMIN account label visibility, while responsive CSS intentionally hides account text. Fix 897d20b: exact DOM role assertion + visible workspace and hidden login, per-role HTTP/status diagnostics, mobile demo regression. Four blobs verified; backend 83/83 and UI contract 10/10 PASS; browser Windows rerun required, no production server/migration changes. | 🟠 |

| 2026-12-26 | 3A.4C.1 | Screenshot operator Windows 10:11: fixed mobile role login OWNER/ADMIN accepted and KASIR denied, live browser PostgreSQL selected village create/edit, exact rupiah, duplicate/stale conflicts, status/responsive/logout PASS; unified integration 14/14, ACL 11/11, recon 9/9, cleanup PASS (synthetic users/partners inactive, temporary passwords removed), legacy Owner reports 11/11 and RBAC 6/6 PASS. Runner final PASS acceptance 3/3, implying demo browser gate passed earlier. Source related 897d20b, expected checkout 719b501; exact SHA not visible in screenshot. Visual demo screenshots not yet reviewed, no merge or production activation. | ✅ (browser candidate) |

| 2026-12-26 | 3A.4C.2 / 3A.4 | Empat screenshot demo operator direview: customer-desktop (daftar, filter, tindakan, toast aktif), customer-form (dropdown nama Marlasi/Aru, limit bigint contoh, kontak, tombol simpan), customer-mobile (layout responsif/paginasi), customer-mobile-error (konflik duplikat terlihat dan simpan/batal tidak terpotong), PASS visual. Mobile merupakan emulasi 390px, tidak ada pengujian HP fisik. Bukti browser Windows 3/3 dari tahap .1; source 897d20b, exact checkout SHA tidak tampil, expected 719b501 -> feature tip a9df7bd hanya ROADMAP.md. Tree comparison main/feature 28 path perubahan berscope kandidat, tidak ada penghapusan; PR #9 ready dan merged e91ea71, compare tip -> merged files=[] (identik). Tidak ada perubahan database produksi, aktivasi produksi, atau ARUshop; 3A.5 belum dimulai. | ✅ (kandidat) |

| 2026-12-26 | 3A.5A | Source 24d6fae pada feature/kopra-3a5a-receivables-audit; audit source fungsi kulakan, saldo, aging, kartu, jurnal dan hak akses. Backend 83/83, UI contract 10/10 PASS; enam checksum migrasi kandidat dan target guard cocok, tiga file baru GitHub cocok dengan source lokal. Runner Windows kandidat baru 1–12 port 5434, delapan gate SQL, rollback dan tujuh identitas database terdahulu read-only. Temuan raw repayment tidak idempoten, pengajuan/settlement tanpa key; write API belum boleh diaktifkan. PostgreSQL/PowerShell runtime belum tersedia di lingkungan assistant; menunggu operator, belum merge/aktivasi produksi. | 🟠 |

| 2026-12-26 | 3A.5A | Operator PowerShell 10:26: replay 1–12 selesai, SQL gate 1–4/8 PASS, gate 5 STOP 23505 only_one_pending_settlement (skenario audit salah mengharapkan dua pending pada nota yang sama). Fix d4b7387: assert constraint tersebut, lalu uji competing settlement lintas dua nota untuk satu pengumpul, verifikasi saldo dan payable tetap saat gagal. Dua file SQL test/dokumentasi cocok; tidak mengubah migrasi, backend, UI, atau data produksi. Rerun -Resume wajib; PostgreSQL runtime belum diuji ulang. | 🟠 |

| 2026-12-26 | 3A.5A | Screenshot operator Windows 10:31: gate 1–8/8 PASS; same-note pending guard, cross-note competing approval, FIFO, exact bigint, pelunasan kas/bank, rollback known duplicate repayment, card/journal, ACL report 11/11 dan rekonsiliasi 9/9. Zero fixture rows dan zero reconciliation differences setelah rollback; tujuh database sebelumnya preserved berdasarkan identity/manifest checks. Source d4b7387 (baris 174 dan gate 5 cocok; exact checkout SHA tidak terlihat); dokumentasi 7ae33c1, PR #10 merged d5aeb48, tiga blob main cocok dengan feature tip. Screenshot 10:30 juga menunjukkan legacy 3A.4B.2 2/2 dan HTTP 14/14 PASS. Audit selesai; risiko raw repayment idempotency tetap terbuka, tidak ada write API baru, perubahan migrasi atau aktivasi produksi. | ✅ (audit kandidat) |

| 2026-12-26 | 3A.5C.4A.5B / 3A.5C.4A.5B.1 | Screenshot operator Windows menunjukkan `PASS: 5/5 direct runtime sessions` untuk master_read, master_create, master_edit, master_status, auth pada kandidat kopra_test_3a5b_20261226 (PostgreSQL 18, loopback 5434); current_user/session_user identik dengan role, READ ONLY on, security view true dan ROLLBACK pada kelima sesi sesuai script 4ce415aa60794d1306c713beab48333cded394c4. Password dikonfigurasi operator secara lokal, tidak dicatat. SHA checkout tidak tampak; bukti screenshot operator, bukan CI. API role lain, autentikasi aplikasi/HTTP, migrasi 013 dan integrasi UI data aktual belum diuji; tidak ada aktivasi produksi. Catatan kandidat: feature/kopra-3a5b-receivables-read commit 1f5a5f7; kode kandidat belum digabung ke main. | ✅ (autentikasi runtime sandbox) |

| 2026-12-26 | 3A.5C.4A.6 | Backend pool configuration preflight: commit fa833d29d5371614312ff2aaed80674a0c520341 (lima file GitHub identik dengan source lokal). Target tetap 3a5b/5434, lima role melalui pool Node pg yang sudah ada; READ ONLY, exact manifest 1–12 untuk empat master view, auth identity/ACL, rollback/release/end; input password lokal via stdin launcher. Node 24.24.0: backend 105/105 (8 baru), UI contract 23/23 PASS, syntax PASS; CLI invalid config exit 1. Uji mock SQL/HTTP, bukan koneksi PostgreSQL nyata. PowerShell/Windows belum dijalankan; menunggu PASS 5/5 backend runtime pools. Pin adaptor/server 3a4b lama belum diubah; tidak ada HTTP baru, migrasi 013, perubahan data/credential, produksi atau ARUshop. Kode hanya di feature branch, belum merge. | 🟠 |

| 2026-12-26 | 3A.5C.4A.6 | Screenshot operator Windows 26 Desember 2026 pukul 19:26 menunjukkan npm test 105/105 PASS, fail/cancelled/skipped/todo 0, durasi 12723.3337 ms, dilanjutkan scripts/test-unified-backend-runtime-3a5c.ps1: PASS read/create/edit/status/auth dan final PASS: 5/5 backend PostgreSQL runtime pools (read-only, rollback). Source fa833d29d5371614312ff2aaed80674a0c520341; exact checkout SHA tidak tampak. Verifikasi koneksi node-postgres nyata, identitas/ACL dan manifest master 1–12 melalui checker kandidat 3a5b/5434. Bukan uji login aplikasi, HTTP nyata atau transaksi tulis; pin customer/server 3a4b belum diubah; migrasi 013 dan UI data aktual masih pending. Tidak ada aktivasi produksi; credential hanya sandbox. Bukti dicatat di feature branch 96cc34a311a5f6ddb632abd5242d5709b47b2095. Kode kandidat belum merge. | ✅ (backend connection preflight) |

| 2026-12-26 | 3A.5C.4A.7 | Implementasi opt-in unified customer HTTP audit source 645e7354bd80889a71a466e1ce23871621471326; 14 file GitHub identik dengan source lokal. Target tetap 3a5b/5434 PostgreSQL 18, lima pool restricted, marker eksplisit dan exact 1–12, ACL/security views, auth host/version, mode 3a4b tetap default, tanpa route piutang 013. Audit reuse fixture 14 gate: admin sandbox/cluster/manifest/synthetic-only guard, runtime dan legacy ACL/reconciliation preflight sebelum fixture, HTTP loopback port sementara, existing role passwords dilindungi dari ALTER/NULL dan diverifikasi ulang setelah cleanup; fixture audit tercatat dan user/partner dinonaktifkan. Node 24.24.0 backend 112/112 (7 baru), UI contract 23/23 PASS, syntax PASS; invalid CLI input stop tanpa credential echo. Unit/mock SQL dan HTTP loopback, bukan PostgreSQL nyata; PowerShell/Windows belum dijalankan. Menunggu operator PASS 14/14 dan cleanup, tidak live production, tidak mengubah migrasi atau ARUshop. Kode kandidat belum merge, catatan feature 8511e64d81b78d51396288837a9dfb6eb1ec2be5. | 🟠 |

| 2026-12-26 | 3A.5C.4A.7 | Screenshot operator Windows 26 Desember 2026 19:31–19:35: npm test 112/112 PASS, fail/cancelled/skipped/todo 0, lalu PASS KOPRA 3A.5C.4A.7 UNIFIED HTTP INTEGRATION 14/14. Lima restricted role login nyata, manifest 1–12, OWNER/ADMIN dan empat role denied, create/list/detail/profile/edit/status, validasi, idempotency/replay/conflict/concurrency, finance/status pending guard, katalog desa HTTP dan same-origin assets, token lifecycle, ACL laporan 11/11, reconciliation 9/9, synthetic users/partners inactive, runtime passwords reverified unchanged, audit retained. Source 645e7354bd80889a71a466e1ce23871621471326; exact checkout SHA tidak tampak. Kesalahan perintah PowerShell setelah final PASS bukan kegagalan audit. Server HTTP sementara sandbox saja; bukan browser acceptance, layanan persisten, piutang aktual/migrasi 013 atau produksi. Kode kandidat belum merge; ARUshop dan backend legacy tidak diubah. Catatan feature 55905469ab6c155fc8403937cdc19ecaa4f243b7. | ✅ (unified HTTP kandidat) |

| 2026-12-26 | 3A.5C.4A.8 | Source 27fc098e599214903d14a723b3da161d3fc1de4c; delapan file GitHub identik dengan source lokal. Mode --unified-candidate-browser menggunakan UI existing tanpa perubahan desain, backend 3a5b/5434, exact master 1–12, role/runtime dan synthetic fixture guard yang sudah lulus, demo browser gate sebelum akses DB, enam direct SQL READ ONLY checkpoint browser (create, duplicate rejected, edit, stale rejected, inactive/reactivate; ID/code, desa, exact bigint, versi, status, actual identity), role/login desktop/mobile, search/filter, demo/piutang control absent, HTTP 14/14 dan cleanup/revalidation wajib. Node 24.24.0 backend 117/117 (5 baru), UI contract 23/23 PASS, syntax PASS. Dua demo browser tests dicoba tetapi gagal pada launch executable Chromium tidak tersedia (desktop dan mobile); belum memverifikasi browser nyata/PostgreSQL/PowerShell Windows. Launcher menggunakan Playwright LOCALAPPDATA dan Chrome/Edge existing. Tidak ada data/credential/migration changes dari asisten, tidak aktivasi persistent server, produksi, ARUshop atau piutang 013. Menunggu operator PASS 2/2, 6/6 dan 14/14. Kode kandidat belum merge; catatan feature c7c90ee6931f3ad803d600ce03ee5405e75344d6. | 🟠 |

| 2026-12-26 | 3A.5C.4A.9 | Source 06414a4c0c691db3adc4168d9ab3a3c2e37aa32c; 10 file GitHub identik dengan source lokal. Launcher .8 -Review wajib lulus demo/browser live 2/2, SQL persistence dan HTTP 14/14 plus cleanup sebelum membuka review .9. Loopback http://127.0.0.1:3097/, PostgreSQL 18 kandidat 3a5b port 5434 manifest 1–12, lima runtime pool restricted, synthetic fixture guard dan lock; akun OWNER sementara, password UI terpisah, login/list/filter/detail/profile/logout; mutation POST/PATCH ditolak server sebelum write SQL dan tombol UI dinonaktifkan. Stop-file atau batas 30 menit; cleanup akun/partner inactive, runtime credentials reverified, audit retained. Backend 121/121, UI contract 24/24, syntax PASS, invalid input exit 1. Unit/mock SQL dan HTTP lokal, belum ada bukti Windows/Chrome/PostgreSQL live atau manual screenshot/cleanup .9. Port tetap lokal, tidak ada perubahan migrasi 013, backend legacy, ARUshop atau produksi. Kode kandidat belum merge; menunggu READY dan final cleanup PASS. Catatan feature 308ff31c9d66742898ac0e9c0d6b9b24c88915ae. | 🟠 |

| 2026-12-26 | 3A.5C.4A.8 | Screenshot operator Windows 26 Desember 2026 pukul 19:54 menunjukkan PASS 3A.5C.4A.8 browser and PostgreSQL acceptance 2/2, UNIFIED BROWSER AND HTTP INTEGRATION 14/14, PostgreSQL browser persistence 6/6; OWNER/ADMIN login, KASIR denied, desktop/mobile responsive, selected village create/edit, exact rupiah, duplicate/stale conflict, status dan logout; ACL 11/11, reconciliation 9/9, synthetic users/partners inactive, existing runtime passwords unchanged, audit retained, legacy backend unchanged. Source .8 27fc098e599214903d14a723b3da161d3fc1de4c, launcher review .9 06414a4c0c691db3adc4168d9ab3a3c2e37aa32c; exact checkout SHA tidak tampak. Verifikasi live Windows sandbox, bukan produksi. Catatan feature 823af8f2bb5f980c9b8709cb3ed8bd55e3721a1a. | ✅ (live browser PostgreSQL acceptance) |

| 2026-12-26 | 3A.5C.4A.9 | Screenshot operator yang sama menunjukkan READY: KOPRA 3A.5C.4A.9 sandbox read-only, loopback port 3097, temporary OWNER dibuat, setelah .8 2/2. Source 06414a4c0c691db3adc4168d9ab3a3c2e37aa32c. Server review berhasil startup; screenshot login/UI manual dan final shutdown/cleanup PASS masih menunggu; tidak menandai tahap .9 selesai. Tidak mencatat credential/username sementara. Catatan feature 823af8f2bb5f980c9b8709cb3ed8bd55e3721a1a. | 🟠 (server READY) |

| 2026-12-26 | 3A.5C.4A.9 | Screenshot operator Windows 26 Desember 2026 20:03 dan 20:05 menunjukkan login OWNER sukses di Chrome loopback 3097, badge SANDBOX HANYA BACA, daftar pelanggan berisi 10 pada halaman, modal detail kode/nama/jenis/desa/status/limit/telepon/rekening, tombol mutation dinonaktifkan. Manual list/detail terverifikasi; pencarian/filter/logout manual dan shutdown cleanup PASS belum dilaporkan, .9 tetap pending. | 🟠 (manual list/detail) |

| 2026-12-26 | 3A.5C.4A.10 | Source 4571632aef40944c6e38bea2c96c55508e8b100e; 10 file GitHub identik. Mode -Operational eksplisit setelah regresi browser .8 dan cleanup; shared advisory lock, synthetic-only gate, 3a5b/5434 manifest 1–12, restricted pools. Hanya OWNER sementara dan namespace sesi; prefix otomatis pada nama, dua desa synthetic/null, mutasi record lama ditolak sebelum write SQL, UI badge sandbox dan tombol scoped. Pre-READY live proof create/edit/deactivate/reactivate, direct PostgreSQL snapshot, restart HTTP server dan fresh session/token invalidation, persistence check. Stop file atau 30 menit; fixture inactive, audit retained, credentials reverified. Backend 124/124, UI contract 25/25, syntax PASS, invalid input exit 1. Unit/mock lokal bukan verifikasi live .10; Windows/manual browser/restart/cleanup belum dijalankan. Tidak mengubah 013, legacy backend, produksi atau ARUshop. Kode feature belum merge. Catatan feature 50f779bd0e864268ab048ada076fa583b542352c. | 🟠 |

| 2026-12-26 | 3A.5C.4A.9/.10 | Screenshot operator Windows 26 Desember 2026 pukul 20:15–20:25: percobaan .10 Gate 1 browser/contract 27/27 PASS, Gate 2 berhenti sebelum runtime karena PostgreSQL sandbox tidak berjalan (TCP 5434 false, psql connection refused, pg_ctl no server running). Operator mengaktifkan kembali cluster sandbox D:/PROJECT/kopra-audit-pg18 di loopback 5434; TCP true, psql database tepat. Pemeriksaan READ ONLY menemukan 1 OWNER dan 3 pelanggan synthetic dari sesi .9 terputus, audit lock 0. Cleanup pemulihan terkontrol dengan exact IDs/names, target/database/cluster/lock dan open advances guard, gateway update_partner, akun dinonaktifkan, COMMIT; screenshot 20:24 menunjukkan active_users=0 dan active_partners=0. Bukan final PASS cleanup otomatis .9; kredensial runtime, manifest, ACL/reconciliation akan diperiksa ulang oleh regression gate. Percobaan ulang .10 screenshot 20:25 menunjukkan Gate 1 27/27 PASS dan prompt admin Gate 2; belum READY/live operational PASS. Tidak ada reset password, migrasi, drop data atau perubahan produksi. Catatan feature af0ea8a29ddcb4edd90e3e227f683833e9656043. | 🟠 (recovery verified; operational pending) |

| 2026-12-26 | 3A.5C.4A.10A | Screenshot operator Windows 22:19–22:23: kegagalan autentikasi administrator sandbox (28P01), pemulihan password lokal postgres hanya pada cluster D:/PROJECT/kopra-audit-pg18, loopback 5434, database kopra_test_3a5b_20261226. Guard identitas cluster/database/role, backup HBA, aturan pemulihan lokal sementara, psql password prompt, lalu pesan DONE: Original authentication configuration restored. Koneksi baru psql -W berhasil dengan current_database=kopra_test_3a5b_20261226 dan current_user=postgres (1 row). Tidak ada password dicatat; tidak mengubah lima role runtime, migrasi atau kode aplikasi. Bukti screenshot operator, bukan CI; negative-auth dan runtime revalidation belum diuji ulang. Terkait source operasional 4571632aef40944c6e38bea2c96c55508e8b100e (bukan commit reset); .10 tetap pending hingga live operational dan cleanup PASS. | ✅ (pemulihan login administrator sandbox) |


## Pembangunan V1 — Build First / Final Audit Later (2026-12-27)
User menyetujui pembangunan semua modul tanpa jeda persetujuan setiap subtahap; uji otomatis dasar tetap dilakukan. Audit menyeluruh dilakukan setelah semua modul dibangun. Branch terpisah `build/kopra-v1` meneruskan kandidat 3A.5B/C; tidak mengubah ARUshop atau database lama.

| Tahap | Status build | Bukti / pekerjaan tersisa |
|---|---|---|
| 1 Fondasi | 🔵 | Arsitektur/schema KOPRA terpisah, replay 001–014 checksum/guard, UI kandidat dan runbook tersedia; verifikasi audit akhir pending. |
| 2 Backend/keamanan | 🔵 | Gateway restricted auth/ops, RBAC dan sesi, idempotency, role credentials dan startup fail-closed; ACL/HTTP/PostgreSQL live pending. |
| 3 Master data | 🔵 | CRUD pelanggan/pembeli, desa, gudang, harga, karyawan/role; pemilih referensi dan profile version, UI pelanggan lama dipertahankan; acceptance pending. |
| 4 Kasir pembelian | 🔵 | Draft/validasi/tolak/bayar, kg exact, susut 7%, koreksi OWNER terbatas stok utuh/tanpa pembayaran/perubahan HPP, nota dan histori; audit pending. |
| 5 Piutang/utang | 🔵 | Pengajuan/persetujuan/cair, potong/cicilan/pelunasan, saldo/aging/kartu, utang pembelian dan piutang pembeli, filter/ekspor; audit pending. |
| 6 Gudang | 🔵 | Stok fisik, transfer, shrink/opname, lot/kartu dan HPP; concurrency/rekonsiliasi live pending. |
| 7 Penjualan | 🔵 | Draft/batal/kirim/terima pembayaran, susut jual 7%, biaya draft/delivered, koreksi biaya, faktur/laba; retur delivered tidak otomatis; acceptance pending. |
| 8 Akuntansi | 🔵 | Kas/bank/shift, COA, jurnal, buku besar, laporan, tutup buku WIT dan koreksi append-only; audit keuangan pending. |
| 9 Dashboard/laporan | 🔵 | KPI/grafik pembelian/penjualan/laba, filter dan export CSV/Excel/PDF via print, nota/faktur; UAT dan browser/PDF live pending. |
| 10 Integrasi ARUshop | 🔵 (rencana) | Desain 10A–10J, preflight read-only metadata copy, deployment/rollback gates; belum ada backup/restore, migrasi integrasi, backend merge atau regresi nyata. ARUshop tidak diubah. |
| 11 Audit final | 🟠 | 11A/11K audit HTTP dengan DB tiruan sudah dilakukan; live PostgreSQL/browser dan seluruh audit finansial/regresi pending. |
| 12 Deployment | ⬜ | Hanya setelah audit/compatibility lulus dan approval aktivasi terpisah. |

Increment 1: 25 command, 30 read model, gateway SQL 014 rollback-only dan workbench kandidat. Uji backend 131/131 (7 baru) dan UI kontrak existing 25/25 PASS, 2026-12-27; bukan live PostgreSQL/browser. Tidak ada centang hijau baru untuk subtahap yang belum terverifikasi. Rincian: `docs/v1-build.md`.

Commit implementasi kandidat: [`0d58176`](https://github.com/tdjabumir-afk/kopra/commit/0d58176b156e334b1efc96f85ad78dd89fe3ef4c). Kode belum digabung ke `main`; branch utama mencatat status pembangunan.

Increment 2 (2026-12-27): susut jual 7% pada generated total kandidat 014, berat fisik tetap terpisah dari berat bayar; preview berat pembelian/penjualan exact bigint; preparer replay 007–014 checksum dan guard target. Uji ulang backend 133/133 PASS (9 tes build). Tidak ada migrasi dijalankan; bukan live PostgreSQL/browser acceptance. Commit [`3230651`](https://github.com/tdjabumir-afk/kopra/commit/32306514b61767715bdc015087c6f1778ff77c2a).

Increment 3 (2026-12-27): master data CRUD via gateway 009–011, desa/gudang, karyawan OWNER-only, biaya dan laba penjualan, tutup buku WIT, dashboard KPI/grafik, nota/faktur sandbox, native XLSX halaman aktif. Total 39 command, 40 read model. Backend 138/138 PASS (14 tes build), UI kontrak existing 25/25, workbook openpyxl PASS; bukan live PostgreSQL/browser. Commit [`fb9a75c`](https://github.com/tdjabumir-afk/kopra/commit/fb9a75c7c244db81648d660a529125816dbe955b). Tidak ada perubahan database atau ARUshop. Tahap berikut: guided workflow, per-partner/report filters/export, sandbox provisioning dan rancangan integrasi terisolasi.


Increment 4 (2026-12-27): pemilih referensi transaksi sesuai role, status, jenis mitra dan master data; versi profil otomatis; filter kartu piutang/laporan per mitra dan periode WIT, pencarian literal, ekspor Excel dan preview PDF seluruh filter maksimal 2.000 baris (ditolak bila lebih). Backend 141/141 PASS (17 tes build), UI kontrak existing 25/25 PASS, SQL generated dan syntax PASS. Bukan live PostgreSQL/browser/PDF audit. Commit [`3215c89`](https://github.com/tdjabumir-afk/kopra/commit/3215c8968d160f846862644c328464fff311abf0). Tidak ada migrasi yang dijalankan atau perubahan ARUshop. Berikutnya: sandbox provisioning, kebijakan/koreksi keuangan, integration/deployment plan.


Increment 5 (2026-12-27): provisioning kandidat baru 1–14 checksum/guard, marker database, role runtime SCRAM dan bootstrap Owner atomik, inspect read-only, launcher loopback, runbook audit dan CI source checks. Backend 146/146 PASS (5 tes provisioner dan 17 tes build), UI kontrak 25/25 PASS, syntax PASS. PostgreSQL/PowerShell nyata dan hasil GitHub CI belum diverifikasi; bukan audit final. Commit [`67c38d4`](https://github.com/tdjabumir-afk/kopra/commit/67c38d4f47d23467d951a777cda9cace455564c6). Runbook pada branch build: `docs/v1-sandbox-runbook.md`. Tidak mengubah database atau ARUshop. Berikutnya: koreksi transaksi keuangan dan rencana integrasi/deployment terisolasi.


Increment 6 (2026-12-27): OWNER-only koreksi nota pembelian sah (stok utuh, tanpa pembayaran atau aktivitas pool yang mengubah HPP, jurnal balik dan stock move immutable link), koreksi pengeluaran atas dana kembali/salah catat, biaya transport/tenaga kerja draft/delivered, status reversal, buku besar per akun, grafik pembelian bersih/penjualan, input kg exact. 41 operasi, 44 model baca. Backend 150/150 PASS (21 build + 5 provisioner), UI kontrak 25/25 PASS, syntax/generator PASS. Commit [`5f150af`](https://github.com/tdjabumir-afk/kopra/commit/5f150afbe4d70b10073016df847803bd28dfa7c0). Kebijakan V1 konservatif: kasus nota berbayar/stock movement atau retur delivered tidak diotomasi; review akuntansi manual diperlukan. SQL 014 rollback-only; belum uji PostgreSQL/browser nyata. Tidak mengubah database atau ARUshop. Berikutnya: rencana integrasi dan deployment terisolasi, audit harness/checklist.


Increment 7 — PENUTUP BUILD V1 (2026-12-27): desain integrasi/deployment 10A–10J, preflight inventaris metadata read-only copy port 5435 (bukan ARUshop asli), synthetic HTTP audit harness 10 kelompok, oracle finansial dan checklist 11A–11N. Backend 156/156 PASS (21 build + 5 provisioning + 3 preflight + 3 audit scenario source/mock), UI kontrak existing 25/25, syntax/generator PASS. Commit kandidat final [`f248e78`](https://github.com/tdjabumir-afk/kopra/commit/f248e78ff3fab216b801cb63b154e11b31655756), branch `build/kopra-v1`. Rincian: `docs/v1-build.md`, `docs/v1-sandbox-runbook.md`, `docs/v1-final-audit-checklist.md`, `docs/v1-integration-deployment.md`. Tahap 1–9 🔵 source kandidat siap audit; tahap 10 🔵 rencana/preflight siap, integrasi aktual membutuhkan approved copy dan review hak akses PUBLIC; belum ada backup/restore/migrasi integrasi/regresi ARUshop. Tahap 11 ⬜ belum dijalankan, 12 ⬜ tidak diaktivasi, tidak ada centang hijau baru bagi live audit. **Pembangunan source sesuai scope build-first selesai; next action: audit menyeluruh bersama user.** Kode build tidak merge ke main/ARUshop, tidak menjalankan transaksi atau mengubah database, tidak klaim siap produksi.


Tahap 11A/11K — audit increment 1 (2026-12-27): baseline f248e78 (156/156 backend PASS); actual loopback HTTP dengan DB tiruan menemukan pola route tidak menerima digit, v1_create_village 404. Commit [`878ee04`](https://github.com/tdjabumir-afk/kopra/commit/878ee04d4bbc0b721e7150ed83f16dddea873b72) memperbaiki router dan menambahkan regresi seluruh 41 operasi/44 baca/44 ekspor × 6 role: 129 anonim ditolak, 78 write dan 316 read/export diizinkan, 380 role denial; actor binding, validasi filter/key/body, host/origin, fail-closed marker, deactivation/logout PASS. Backend 157/157, UI kontrak 25/25 PASS. Browser demo 0/2 karena executable Chromium tidak tersedia (belum menguji aplikasi); PostgreSQL 18/PowerShell tidak tersedia. 11A/11K parsial, tidak hijau. Live audit tetap memerlukan sandbox Windows 5434 terpisah. Tidak mengubah database atau ARUshop.


Tahap 11 — readiness sandbox (2026-12-27): bukti screenshot operator Windows menunjukkan TCP loopback 5434 sukses, autentikasi postgres dengan transaksi READ ONLY berhasil, PostgreSQL 18.4, data_directory D:/PROJECT/kopra-audit-pg18, v1_db_exists=f. Target baru belum dibuat; tidak ada reset/password change atau migrasi. Bukti hanya readiness cluster, bukan ACL runtime atau audit transaksi. Langkah berikut: checkout kandidat 878ee04 di folder audit terpisah, provision fresh 001–014 dengan guard resmi.


Tahap 11 — provisioning live sandbox (2026-12-27): screenshot operator Windows membuktikan checkout 878ee04 (build/kopra-v1), npm ci 14 packages/0 vulnerabilities reported, folder D:/PROJECT/KOPRA-V1-AUDIT, replay 001–014 selesai pada kopra_test_v1_build/5434, pesan `Candidate provisioned; restricted roles and Owner verified. Not a final audit or production activation.`. Provisioner melakukan login role auth/ops restricted, manifest/ops ACL gate dan verifikasi hash Owner. ✅ provisioning/role startup readiness scope saja; belum HTTP synthetic, financial reconciliation setelah transaksi, browser atau integrasi ARUshop. Tidak ada password dicatat; tidak ada perubahan ARUshop/database lama. Berikutnya start loopback 3098 dan synthetic audit 10 kelompok pada fresh candidate.

- [x] ✅ 2026-12-27 — Tahap 11, pemulihan runtime V1: screenshot Windows 14:47–14:52 menunjukkan startup ditolak oleh validasi minimum 16 karakter/role terpisah (`Separate local role credentials required`), sebelum koneksi runtime. Perbaikan kandidat `9983f10930686a604719aec68501fd20f49c9e78` menambah rotasi atomik hanya dua role V1 pada sandbox kosong, pemeriksaan identitas/manifest/ACL/Owner, dan penyimpanan password acak dengan Windows DPAPI agar operator tidak perlu input password runtime. Admin dan Owner tetap. Backend unit/mock 158/158 PASS; Bukti live Windows 15:05: recovery -Resume awal gagal 28P01 (password admin tidak cocok), berikutnya berhasil; output `Sandbox runtime credentials rotated; both restricted connections verified. Owner unchanged.` dan `PASS: role auth dan ops berhasil diverifikasi.` Launcher memuat kredensial lokal Windows terenkripsi, startup sukses `KOPRA candidate: http://127.0.0.1:3098`. ✅ recovery runtime dan startup live lulus pada scope kandidat; database baru tidak diperlukan. Bukti screenshot 2026-12-27 15:05. Audit transaksi, login UI, rekonsiliasi dan gate lain masih pending. ARUshop tidak disentuh.

- [ ] 2026-12-27 — 11N/11K landing URL: screenshot operator 15:09 menunjukkan GET `/?utm_source=chatgpt.com` menghasilkan METHOD_NOT_ALLOWED. Kandidat `7450878c8e0696921c019becaf98186c82e508e1` mengalihkan hanya GET root dengan parameter persis tersebut ke `/`, tanpa mengubah validasi asset/API, host/origin atau ACL. HTTP regression mock DB PASS (redirect, HTML, penolakan query lain, POST, asset/API; matriks 129/78/316/380 tetap PASS). Verifikasi ulang browser Windows belum dilakukan; audit UI dan transaksi tetap pending. ARUshop tidak disentuh.

- [x] ✅ 2026-12-27 — Pemulihan startup kandidat 7450878: screenshot operator 15:38 menunjukkan `ECONNREFUSED`, `pg_ctl status` pada D:/PROJECT/kopra-audit-pg18 mengonfirmasi no server running; `pg_ctl start` dengan bind 127.0.0.1:5434 berhasil, kemudian launcher DPAPI berhasil menampilkan `KOPRA candidate: http://127.0.0.1:3098`. Tidak ada reset password, replay atau perubahan ARUshop. Bukti startup saja; browser URL regression live dan synthetic audit masih pending.

- [x] ✅ 2026-12-27 — 11N landing page live (scope tampilan login saja): screenshot operator Chrome 15:41 pada 127.0.0.1:3098 menunjukkan halaman KOPRA Terpadu / Masuk ke KOPRA dengan label SANDBOX · KANDIDAT pada checkout 7450878. URL bersih berhasil; redirect parameter tracking hanya teruji HTTP lokal mock sejauh ini. Login aplikasi, dashboard, transaksi dan audit penuh masih pending. Tidak mengubah ARUshop.

- [ ] 2026-12-27 — 11A/11N login Owner: screenshot Chrome 15:48 memperlihatkan `UNAUTHORIZED` ketika password 3 karakter dimasukkan pada akun owner; akun Owner menggunakan password aplikasi terpisah, bukan password PostgreSQL. Kandidat `7fe70f1fabe9f7bc7235c18733750e3dffb9f0be` menambah reset khusus Owner awal sandbox kosong, dengan guard identitas/manifest/no clients dan hash + catatan audit atomik, serta verifikasi role restricted. Tidak mengubah password postgres, runtime DPAPI, atau ARUshop. Backend suite PASS (ℹ tests 159; ℹ pass 159; ℹ fail 0); reset live Windows dan login Owner belum terverifikasi.

- [x] ✅ 2026-12-27 — 11A reset Owner kandidat 7fe70f1: screenshot operator Windows 16:08 membuktikan cluster D:/PROJECT/kopra-audit-pg18 berjalan pada 127.0.0.1:5434; `reset-kopra-v1-owner.ps1` pada D:/PROJECT/KOPRA-V1-AUDIT menghasilkan `PASS: Owner password reset and verified through restricted auth role. Runtime credentials unchanged.`. Verifikasi hash Owner melalui restricted role selesai; login browser dan server restart sesudah reset masih pending. Error preflight lama di folder D:/PROJECT/KOPRA terpisah bukan hasil gate V1 ini. Tidak mengubah ARUshop.

- [x] ✅ 2026-12-27 — 11A/11N verifikasi login Owner dan akses workbench (scope awal): screenshot Chrome operator 16:37 pada 127.0.0.1:3098 menunjukkan identitas `Pemilik KOPRA (sandbox) · OWNER`, menu Dashboard, Master data, Pembelian, Piutang, Kas & bank, Gudang, Penjualan, Akuntansi, serta formulir tambah pelanggan/pembeli. Login dan katalog UI lulus live pada kandidat 7fe70f1 setelah reset Owner terverifikasi. Belum membuktikan semua transaksi/role, ekspor, data laporan atau audit keuangan. Berikutnya synthetic HTTP audit pada sandbox dengan data uji saja, tanpa perubahan ARUshop.

- [ ] 🟠 2026-12-27 — Tahap 11 synthetic audit tertahan: screenshot operator Windows 18:55–19:01 menunjukkan `NOT_EMPTY_SUPPLIERS`, berikutnya `HTTP_STATUS_401` (titik penolakan autentikasi belum diisolasi). Inspect awal `28P01`, kemudian berhasil `MANIFEST_COMPLETE_ONLY`, target `kopra_test_v1_build` pada 127.0.0.1:5434, cluster audit D:/PROJECT/kopra-audit-pg18, manifest 1–14. SQL `BEGIN READ ONLY`/`ROLLBACK` membuktikan 1 partner, 1 user, 0 harga beli, 0 pembelian, 0 penjualan, 0 advance request, 0 jurnal. Guard fresh fixture menolak master yang sudah berisi data; belum membuktikan seluruh tabel kosong/rekonsiliasi, jenis data partner atau login Owner saat ini. Jangan bypass guard, menghapus data, reset password atau mengulang synthetic write; review data master dan rancang retest terisolasi. Tidak ada perubahan database/ARUshop; audit transaksi belum lulus. Bukti screenshot operator, bukan CI; SHA checkout tidak terlihat di screenshot.

- [ ] 🟠 2026-12-27 — Tahap 11 retest preflight: operator mengonfirmasi satu partner existing adalah DATA PERCOBAAN, bukan data bisnis. Kandidat `d06bbc1597dcc307ecb45b24fcd6b96d85f30cc0` pada build/kopra-v1 menambah `-Inspect` (login Owner, GET report counts dan singlePartnerId tanpa nama, status kegagalan login terpisah) serta `-PreserveTestPartnerId` hanya dengan konfirmasi TEST_ONLY dan exactly-one matching ID, guard default tetap ketat, semua syarat freshness lainnya tetap aktif. Snapshot profil partner lama dibandingkan sebelum/sesudah; partner sintetis baru harus berbeda. 10/10 targeted Node 24 tests PASS (7 baru + 3 lama), syntax PASS, 4/4 file GitHub identik; checkout penuh via git tidak tersedia (TLS), full suite, PowerShell/Windows, PostgreSQL live dan preservation acceptance belum dijalankan. Jalankan Inspect terlebih dahulu; jangan write jika blocker lain muncul. Tidak ada SQL migration, reset, data deletion, perubahan aplikasi legacy atau ARUshop. Audit tetap pending.

- [x] ✅ 2026-12-27 — Tahap 11 preflight retest (scope read-only saja): output PowerShell operator `audit-kopra-v1-synthetic.ps1 -Inspect` pada kandidat d06bbc1 menunjukkan `ownerLogin=true`, `singlePartnerId=1`, tepat 1 supplier tanpa pagination, satu-satunya blocker `NOT_EMPTY_SUPPLIERS`; 16 report lain masing-masing 0 dan hasMore=false, tidak ada blocker employee/warehouse/dashboard. Operator telah mengonfirmasi partner adalah data percobaan. Bukti output operator, exact SHA checkout tidak ditampilkan; autentikasi dan guard preflight live PASS, belum menjalankan synthetic write/preservation acceptance atau audit finansial. Berikutnya satu kali retest `-PreserveTestPartnerId 1` dengan konfirmasi TEST_ONLY; jangan ulang jika STOP. ARUshop tidak disentuh.

- [x] ✅ 2026-12-27 — Tahap 11 synthetic HTTP acceptance (scope skenario kandidat): screenshot operator Windows 22:59 menunjukkan PASS 03–10, termasuk master data, capital/advance, purchase/receivable/replay/race, sale/cost/receipt reversals, stock/shrink/void, cash/period close, reports/reconciliation, `10_PRESERVED_TEST_PARTNER_UNCHANGED`, `10_SESSION_REVOCATION`, `completed:true`, reconciliation 9. Gate 01–02 merupakan prerequisite berurutan pada source; tidak tampak di screenshot, completion mengindikasikan telah dilewati. Oracle yang diperiksa: pembelian fisik 980 kg/911,4 kg bayar/Rp9.114.000, penjualan 300 kg fisik/279 kg bayar/Rp3.348.000, HPP Rp2.790.000, stok 673 kg/Rp6.258.900, kulakan Rp300.000, utang pembelian Rp7.614.000, piutang penjualan Rp2.348.000, kas Rp2.100.000, bank Rp9.000.000, laba penjualan bersih Rp458.000, laba perusahaan Rp392.900; seluruh 9 rekonsiliasi nol dan trial balance seimbang via assertion HTTP. Partner test ID 1 dipertahankan (projected profile unchanged), data sintetis/audit retained, akun sintetis dinonaktifkan. Kandidat retest d06bbc1597dcc307ecb45b24fcd6b96d85f30cc0; checkout SHA tidak terlihat dalam screenshot, bukti operator bukan CI. Scope SYNTHETIC_HTTP_FLOW_ONLY, 11A–11N induk tetap belum hijau: audit SQL independen/ACL, browser UAT, concurrency tambahan, backup/restore dan ARUshop approved-copy regression masih pending. Jangan mengulang audit ini terhadap fixture yang sudah dihasilkan, jangan hapus data, tidak ada aktivasi produksi/ARUshop.

- [x] ✅ 2026-12-27 — Tahap 11G/11H dan rekonsiliasi SQL langsung (scope data fixture kandidat): screenshot operator Windows 23:01 menunjukkan dashboard PostgreSQL dengan kas 2.100.000, bank 9.000.000, stok 673.000 gram/nilai 6.258.900, kulakan 300.000, utang pembelian 7.614.000, piutang pembeli 2.348.000, pendapatan bulan 3.348.000, laba 392.900; 9/9 `v_reconciliation` differences=0 (KAS, BANK, PIUTANG_KULAKAN, UTANG_PEMBELIAN, PIUTANG_PEMBELI, NILAI_STOK, BERAT_STOK, KARTU_PIUTANG, NERACA). Query group by journal_lines entry_id HAVING SUM(debit)<>SUM(credit) menghasilkan 0 rows; BEGIN/ROLLBACK read-only. Cocok dengan oracle synthetic HTTP d06bbc1; bukti operator, actual SHA/connection header tidak tampak pada screenshot. Bukan audit seluruh jurnal tanpa baris, periode/ACL/financial edge cases atau produksi. Tahap induk 11G/11H masih pending untuk scope penuh. Berikut 11N browser UAT dengan fixture yang dipertahankan, mulai verifikasi tampilan harga beli, tanpa mengulang synthetic write. Tidak ada perubahan database atau ARUshop.

- [ ] 🟠 2026-12-27 — 11N UAT desktop (operator screenshot 23:03–23:12): dashboard browser cocok 9 KPI dengan PostgreSQL; daftar supplier 4 termasuk partner uji ID 1 dan tiga fixture sintetis, menu Atur harga harian terlihat. User meminta format ribuan input Harga Rp/kg. Kandidat `9671bc27cfbd2296f4ebb1abf94d964bd6b341b8` mengubah hanya frontend field set_price: auto grouping Indonesia 10000→10.000, caret berdasarkan digit, validasi paste/desimal ambigu/bigint, submit exact integer string 10000; kg, operasi lain, SQL, API dan data tidak berubah. Uji Node 14/14 PASS (4 baru + 10 audit yang tersedia pada checkout parsial), syntax PASS, 3/3 file GitHub identik. Browser executable Chromium tidak tersedia (wrapper gagal), full repo suite dan live Chrome/Windows pending. Screenshot harga tersimpan dan submit UI belum diverifikasi; tidak memberikan hijau 11N/3C. ARUshop tidak diubah.

- [x] ✅ 2026-12-27 — 11N UAT format input harga harian dan restart (scope terbatas): screenshot Windows 23:15 menunjukkan checkout fast-forward 9671bc2, startup EADDRINUSE karena PID lama 30068 listen 127.0.0.1:3098; screenshot 23:17 menunjukkan proses node kandidat yang tepat dihentikan setelah command-line guard, startup kandidat sukses dengan DPAPI dan port 3098. Operator 23:21 mengonfirmasi format angka harga sudah bisa (konfirmasi verbal; screenshot yang menyertai adalah dashboard, bukan field harga). Dashboard browser setelah restart memuat 9 KPI yang sama dengan oracle/SQL sebelumnya, indikasi data fixture persisten. Tidak ada migrasi/reset atau perubahan ARUshop. Ini bukan verifikasi submit harga baru, bukti nota, ekspor atau full 11N. Berikut UAT nota pembelian/faktur, PDF/Excel/filter hasil data yang ada; hindari transaksi tulis tambahan sampai audit terkontrol. 11N induk tetap pending.

- [x] ✅ 2026-12-27 — 11N UAT preview nota batal (scope desktop, data fixture): screenshot operator Chrome 23:33 menampilkan purchase receipts dua transaksi grade A/B dan gram fisik/susut/bayar; 23:37 membuka KPR-00002 grade B dengan label SANDBOX / DOKUMEN UJI, DIBATALKAN — BUKAN TAGIHAN, status DIBATALKAN/TIDAK BERLAKU, bruto/netto 100 kg, tara 0, susut 7 kg, berat bayar 93 kg (bagian bawah sebagian terlihat). Preview nota batal benar; total/sisa tagihan bawah layar, print/PDF, nota sah KPR-00001, faktur penjualan dan ekspor belum diverifikasi. Berikut periksa KPR-00001 grade A dan cetak PDF. Tidak melakukan transaksi tulis atau perubahan ARUshop. 11N induk tetap pending.

- [x] ✅ 2026-12-27 — 11N UAT cetak PDF nota batal KPR-00002 Grade B (scope khusus): PDF operator `KOPRA · Workspace V1.pdf` (70.389 byte, Chrome, 1 halaman Letter 612×792 pt, bukan A4) berhasil dibuka, teks diekstrak dan seluruh halaman dirender/diinspeksi; label SANDBOX/DOKUMEN UJI, DIBATALKAN — BUKAN TAGIHAN/status tidak berlaku, bruto/netto 100 kg, susut 7 kg, berat bayar 93 kg, harga Rp10.000/kg, total historis Rp930.000, dibayar/potong piutang/sisa utang Rp0. Tidak terpotong/overlap; header/footer Chrome masih aktif. PDF yang dikirim ternyata nota batal KPR-00002, bukan KPR-00001. Screenshot operator 23:43–23:44 menunjukkan tabel KPR-00001 VALIDATED paid 1.000.000/offset 500.000/outstanding 7.614.000 dan preview sah Grade A, bruto 1.000 kg/tara 20/netto 980/susut 68,6/berat bayar 911,4 kg. Harga/total dan PDF nota sah belum terverifikasi sebagai dokumen cetak; wajib cetak ulang KPR-00001 (A4, header/footer nonaktif) sebelum melanjutkan faktur. Tidak ada perubahan database/ARUshop; 11N induk tetap pending.

- [x] ✅ 2026-12-27 — 11N UAT cetak PDF nota sah KPR-00001 Grade A (scope fixture desktop): PDF operator `KOPRA · Workspace V1(1).pdf` (69.050 byte, Chrome, 1 halaman Letter 612×792 pt) berhasil dibuka, diekstrak dan dirender/diinspeksi visual. Nomor KPR-00001, status SAH, label SANDBOX / DOKUMEN UJI, bruto 1.000 kg, tara 20 kg, netto 980 kg, susut 68,6 kg (7%), berat bayar 911,4 kg, harga Rp10.000/kg, total Rp9.114.000, dibayar Rp1.000.000, offset Rp500.000 dan sisa utang Rp7.614.000 semua cocok oracle HTTP/SQL dan tabel browser; satu halaman lengkap, tanpa overlap/crop. Kertas masih Letter dan header/footer Chrome aktif, sehingga preferensi A4/header-footer nonaktif belum dibuktikan; kelulusan dokumen terbatas isi dan keterbacaan, bukan format final produksi. Berikut UAT faktur penjualan (sale invoices) dan PDF/ekspor. Tidak ada perubahan data/ARUshop, 11N induk belum selesai.

- [x] ✅ 2026-12-27 — 11N UAT cetak faktur penjualan SLS-00001 (scope fixture desktop): PDF operator `KOPRA · penjualan.pdf` (64.862 byte, Chrome, 1 halaman Letter 612×792 pt) berhasil dibuka, ekstraksi teks dan render visual menunjukkan pembeli/surat jalan/tanggal kirim/jatuh tempo, label SANDBOX/DOKUMEN UJI, berat fisik 300 kg, susut 21 kg, berat tagih 279 kg, harga Rp12.000/kg, total Rp3.348.000, dibayar Rp1.000.000, sisa tagihan Rp2.348.000 — semua cocok oracle HTTP/SQL, tidak clipping atau overlap. Header/footer Chrome aktif, Letter bukan A4; content/layout lulus, format produksi bukan scope. Berikut UAT Excel dan PDF laporan filter (bukan transaksi tulis), kemudian viewport HP. 11N induk masih pending; tidak ada perubahan ARUshop.

- [ ] 🟠 2026-12-28 — 11N UAT Excel purchase receipts (scope ekspor halaman 1): file operator `kopra-purchase-receipts-halaman-1.xlsx` dapat dibuka dan dibaca dengan openpyxl; 1 sheet `purchase-receipts`, 17 kolom, 2 baris data. KPR-00001 VALIDATED: bruto 1.000.000 g, tara 20.000 g, netto 980.000 g, susut 68.600 g, bayar 911.400 g, harga 10.000/kg, total 9.114.000, paid 1.000.000, offset 500.000, outstanding 7.614.000. KPR-00002 VOIDED: bruto/netto 100.000 g, susut 7.000 g, bayar 93.000 g, harga 10.000/kg, total historis 930.000, paid/offset/outstanding 0. Nilai cocok dengan oracle audit; tetapi seluruh sel, termasuk 22 sel angka berat/harga/nominal (11 per transaksi), bertipe string (`s`), sehingga SUM rentang tidak menghitung nominal tersebut secara normal. Header terpotong pada screenshot Excel, belum ada auto filter/freeze pane/lebar kolom khusus; ekspor semua hasil filter belum diuji karena file halaman 1. Status: konten PASS, tipe numerik FAIL, 11N tetap pending. Rekomendasi perbaikan exporter pada build/kopra-v1: numeric untuk field terukur dengan batas presisi Excel, ID/kode tetap teks, pertahankan gram serta nilai/status historis; retest file asli dan filter/paginasi. Kandidat sebelumnya 9671bc2, SHA checkout saat ekspor tidak ditampilkan. Tidak ada perubahan workbook, database, atau ARUshop.

- [ ] 🟠 2026-12-28 — Tahap 11N perbaikan exporter Excel (implementasi dan verifikasi lokal scope terbatas PASS, browser UAT pending): kandidat `c3b439aa1302e4c8ed3b7dc0d6b6f7b828a22703` pada build/kopra-v1 mengubah hanya workbook.js, dua handler Excel app.js (notifikasi jumlah baris dan fallback presisi), serta menambah v1-excel-format.test.js. Daftar eksplisit kolom ukuran/nominal dari seluruh read catalog menjadi numeric jika bentuk desimal kanonik dan maksimal 15 digit (konservatif, termasuk digit pecahan); nilai lain/terlalu panjang tetap inline text dengan notifikasi bila kolom ukuran tidak dapat diubah, ID/kode/referensi/teks tetap literal, tanpa formula injection. Gram/Rp, urutan kolom/baris, status VOIDED dan nilai historis dipertahankan; pemisah ribuan mengikuti locale Excel, header gelap, lebar kolom adaptif, freeze A2 dan autoFilter. Node 24 targeted 19/19 PASS (5 test baru, 14 sebelumnya), syntax PASS; 3/3 file pada commit GitHub terverifikasi identik, ref fast-forward terverifikasi. Regenerasi dari XLSX operator (bukan ekspor live) dibuka dengan openpyxl: ZIP CRC valid, 51 sel cocok, 20 sel berat/nominal bertipe numeric (koreksi catatan sebelumnya: 10 per transaksi, bukan 11), SUM ekuivalen outstanding 7.614.000, format dan filter/freeze valid; boundary 0/50/51/2.000 baris dan penolakan >2.000 di unit test. Full suite belum dijalankan (checkout parsial, pg tidak tersedia), Excel desktop/Chrome Windows + ekspor halaman & semua hasil filter dengan filter nyata belum diuji; 11N belum hijau. Berikut pull fast-forward, restart kandidat saja, Ctrl+F5, ekspor ulang purchase receipts halaman dan semua hasil filter (Grade A/VALIDATED), serta unggah kedua file; tidak mengulang synthetic write atau mengubah DB, API transaksi, ARUshop maupun produksi.

- [ ] 🟠 2026-12-28 — 11N UAT visual Excel dan PDF laporan (scope terbatas): screenshot Excel operator 11:07 WIT menunjukkan ekspor terbaru bernama `kopra-purchase-receipts-semu...`, header hijau, filter kolom, format ribuan dan dua nota A/B dengan nilai bruto/tara/netto/susut yang sesuai. Operator menyatakan sudah sesuai; file XLSX terbaru dan bukti SUM/freeze/hasil filter Grade A belum diterima, sehingga tipe sel dan UAT filter live belum dinyatakan lulus. PDF operator `KOPRA · Workspace V4.pdf` (65.970 byte, Chrome, 1 halaman Letter 612×792 pt) dibuka, diekstrak dan dirender; laporan `purchases` berisi 2 baris ID 2 Grade B VOIDED dan ID 1 Grade A VALIDATED, berat/harga/total/paid/offset yang tampil cocok oracle (total historis 930.000 dan 9.114.000; paid 0 dan 1.000.000; offset 0 dan 500.000). Label sandbox dan jumlah baris benar, tidak ada clipping yang terlihat, tetapi tabel rapat, timestamp/status terbungkus, nominal belum diformat; header/footer Chrome aktif. Ini bukan laporan `purchase-receipts` tersaring Grade A saja; tidak ada bukti filter diterapkan, tidak menyimpulkan bug filter. UAT PDF terfilter pending: pilih purchase receipts, Grade A, VALIDATED (bila tersedia), terapkan filter, pastikan satu baris KPR-00001 lalu cetak PDF semua hasil filter (disarankan A4 landscape) dan kirim file. SHA runtime tidak terlihat, kandidat terakhir c3b439a. Tidak ada perubahan data, kode atau ARUshop.

- [x] ✅ 2026-12-28 — 11N UAT PDF hasil filter Grade A (scope isi dan filter): PDF operator `KOPRA · Workspace V5.pdf` (64.308 byte; Chrome; 1 halaman Letter portrait 612×792 pt, bukan A4 landscape) berhasil dibuka, diekstrak dan dirender. Judul purchase receipts, `1 baris`, `Grade: A`, satu nota KPR-00001 VALIDATED; Grade B/VOIDED tidak tampil. Nilai bruto 1.000.000 g, tara 20.000 g, netto 980.000 g, susut 68.600 g, bayar 911.400 g, harga 10.000/kg, total 9.114.000, paid 1.000.000, offset 500.000, outstanding 7.614.000 cocok dengan oracle (angka panjang terbungkus antarbaris tetapi digit lengkap). Label SANDBOX/LAPORAN UJI dan waktu WIT ada. Filter dan isi PDF PASS untuk skenario ini saja; format cetak belum lulus: banyak angka, kode, nama, status dan heading terpecah, timestamp sulit dibaca, Chrome header/footer masih aktif. Disarankan uji ulang A4 landscape tanpa header/footer; jika masih terpecah, perbaiki layout PDF laporan saja sebelum UAT HP. Excel file terbaru/tipe data dan 11N induk tetap pending; tidak ada perubahan schema, data, kode atau ARUshop. SHA runtime tidak terlihat, kandidat terakhir c3b439a.
