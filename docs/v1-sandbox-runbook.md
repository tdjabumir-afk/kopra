# KOPRA V1 — persiapan sandbox audit final (belum dieksekusi)

## Batas tegas
- Hanya repository KOPRA dan branch `build/kopra-v1`. PostgreSQL 18, TCP **127.0.0.1:5434**, cluster Windows **D:/PROJECT/kopra-audit-pg18**, database baru **kopra_test_v1_build**. HTTP loopback **127.0.0.1:3098**.
- Jangan menggunakan PostgreSQL utama ARUshop, port 5432/5433, database lama, data bisnis asli, service produksi, HBA reset, DROP DATABASE, atau role lama di luar dua role V1 yang diverifikasi. Tidak menyentuh source ARUshop.
- Provisioner hanya membuat database baru menggunakan template0; tidak menyalin data. Terdapat pemeriksaan database/cluster/port/admin/versi/marker dan manifest setiap langkah. Role dibuat unik untuk target. Hak akses PUBLIC pada database V1 saja dicabut; tidak mengubah ACL database lain. Role global PostgreSQL masih dapat memiliki akses CONNECT via PUBLIC ke database lain apabila cluster mengizinkan; ini sebabnya cluster audit harus independen dan tidak berisi database produksi. Tidak boleh memakai ulang password runtime.
- Jalankan langkah berikut **saat audit final disepakati**, bukan selama build. Simpan password di password manager lokal. Jangan tempel di chat, skrip, Git atau command line. App Owner minimal 12 karakter; dua password role runtime masing-masing 16–128 karakter ASCII printable tanpa spasi, berbeda satu sama lain, dari Owner, dan admin. Password tiga karakter tidak digunakan untuk kandidat write ini.

## 1 — Sumber dan lingkungan
1. Checkout exact commit V1 yang akan diaudit; cocokkan SHA dengan roadmap. Pastikan working tree bersih, Node 24, PostgreSQL 18, PowerShell, dan client psql 18 terpasang.
2. Gunakan cluster **audit terpisah yang sudah ada**, jangan menjalankan/reset cluster lain. Pastikan port 5434 hanya bind loopback. Administrator memasukkan password sandbox yang sudah ada; provisioner tidak mengubahnya. Jika tidak dapat login, berhenti dan perbaiki *hanya* koneksi cluster audit dalam sesi final.
3. Jalankan `npm ci --prefix backend`, `npm test --prefix backend`, dan tes UI contract. Catat SHA, jumlah PASS dan versi tools; bukan bukti DB live.

## 2 — Provisioning terkendali
Dari root checkout, pada PowerShell:

```powershell
.\scripts\provision-kopra-v1.ps1 -Mode Provision
```

Bila psql berada di tempat lain, parameter `-PsqlPath` harus path absolut executable PostgreSQL 18; tidak mengubah lokasi cluster target. Prompt rahasia dibatasi proses dan dipulihkan saat selesai. Semua file 001–006 dibaca dari checkout checksum-pinned, 007–013 dari kandidat checksum-pinned serta 014 dari generator yang cocok dengan SQL tersimpan. Guard tambahan sebelum setiap file mencegah salah database, cluster, marker atau urutan. Setelah manifest 14 lengkap, bootstrap Owner dan set verifier SCRAM dua role runtime *hanya jika kosong*, atomik. Verifikasi login restricted auth/ops dan keaslian Owner. Tidak ada startup server otomatis.

Jika terputus/STOP, **jangan ulangi Provision atau reset manual**. Jalankan:

```powershell
.\scripts\provision-kopra-v1.ps1 -Mode Inspect
```

Inspect read-only menampilkan manifest/target marker saja, bukan password. Manifest parsial memerlukan review operator sebelum pemulihan; tidak ada auto-resume atau auto-drop. Jika semua migrasi 1–14 sudah ada tetapi transaksi bootstrap belum commit, mode `Initialize` hanya bisa mengisi role runtime **ber-password NULL**, belum memiliki membership, dan tabel user/transaksi utama kosong. Ia menolak akun/credential lama; jika koneksi verification gagal setelah commit, jangan rerun Initialize dengan password baru. Periksa target dan pemulihan terkontrol pada audit. Semua langkah harus berhenti bila port atau cluster tidak sesuai.

## 2B — Pemulihan password runtime setelah provision sukses (Windows)
Jika startup berhenti pada `Separate local role credentials required`, jangan ulangi migrasi. Untuk sandbox V1 yang masih kosong (hanya Owner, belum ada transaksi), tutup server kandidat dan jalankan:

```powershell
.\scripts\recover-kopra-v1-runtime.ps1
```

Masukkan password postgres **sandbox 5434 yang sudah ada**, bukan password Owner. Script membuat dua password independen acak 32 byte, menyimpan dalam Windows DPAPI pengguna saat ini di `%LOCALAPPDATA%\KOPRA-V1-AUDIT\runtime-credentials.json`, kemudian mengganti hanya verifier SCRAM dua role V1 dalam satu transaksi. File terenkripsi dibuat dan dibaca kembali sebelum perubahan DB. Target, manifest, role flags, membership, Owner tunggal, tabel utama kosong dan tidak ada koneksi client lain diperiksa. Admin, Owner, data dan role lain tidak diubah. Jangan kirim file kredensial atau password ke chat/Git. DPAPI tidak melindungi dari kompromi akun Windows yang sama. Bila gagal, jangan provision ulang; simpan file dan laporkan kode STOP. `-Resume` menggunakan kredensial terenkripsi yang sama setelah penyebab diperiksa; tidak membuat password lain. Tidak untuk database berisi data bisnis atau produksi.

## 2C — Reset Owner jika password aplikasi lupa (sandbox kosong saja)
Tutup backend kandidat (Ctrl+C), pastikan cluster audit 5434 masih berjalan. Setelah recovery runtime 2B berhasil, jalankan:

```powershell
.\scripts\reset-kopra-v1-owner.ps1
```

Masukkan password postgres sandbox lama, password Owner baru minimal 12 karakter dan konfirmasi. Tool memakai role runtime DPAPI yang sudah ada. Guard target/marker/manifest, tidak ada koneksi lain, satu Owner aktif dan tabel utama kosong, lalu update hash Owner dan catatan audit admin secara atomik; verifikasi melalui role restricted. Tidak mengganti password PostgreSQL, role runtime atau data transaksi. Restart backend sebelum login. Jika STOP, periksa kode sebelum mencoba lagi; bila verifikasi setelah commit gagal, password mungkin sudah berubah. Jangan gunakan untuk database berisi data bisnis.

## 3 — Menjalankan kandidat setelah provisioning
```powershell
.\scripts\start-kopra-v1.ps1
```

Jika recovery selesai, launcher memuat kredensial lokal DPAPI tanpa prompt. Jika file belum ada atau memakai opsi `-Manual`, prompt hanya meminta auth dan ops, bukan admin/Owner. Server startup dan setiap query ops memeriksa marker database, owner DB, versi, port, role, read-only/read-write transaction, migration manifest dan ACL minimal. UI: http://127.0.0.1:3098/ . Login `owner` dengan password aplikasi yang dibuat. Ctrl+C untuk menghentikan server; sesi token di memori hilang ketika restart. Jangan membuka port ke jaringan atau menjalankan secara persistent. Password tidak ditampilkan di output. Belum ada pengujian nyata terhadap PowerShell provisioning, PostgreSQL atau browser pada lingkungan build.

## 4 — Bukti audit yang akan dikerjakan terakhir
- Identitas target, seluruh migrasi, pemeriksaan role/ACL auth dan ops, sembilan rekonsiliasi, schema/trigger/sequence, akun pertama, autentikasi negatif, lifecycle token.
- Fixture sintetis: satu alur lengkap pembelian hingga pembayaran, kulakan hingga pelunasan, stok transfer/opname, penjualan hingga penerimaan dan biaya, kas/shift, tutup buku, jurnal dan laporan. Uji rollback/error/idempotency/race; bandingkan saldo, gram, HPP, laba, jurnal debit-kredit dan aktivitas audit terhadap perhitungan independen.
- Uji browser desktop dan HP: semua role, filter dan pemilih, transaksi dan penolakan, nota/faktur PDF, laporan Excel/PDF, data panjang dan pagination. Uji restart/persistence dan restore cadangan sandbox ke target **audit berbeda** setelah menentukan target guard terpisah; tidak ada restore ke database utama.
- Semua hasil harus tercatat SHA, tanggal, jumlah skenario lulus/gagal, database target, bukti tanpa rahasia, rekonsiliasi dan catatan temuan. Kegagalan memblokir audit penuh/aktivasi. Data synthetic di sandbox dapat dipertahankan sebagai audit trail; jangan menonaktifkan/menghapus transaksi bisnis.
- Integrasi ARUshop hanya rencana kompatibilitas dan rehearsal pada salinan terpisah setelah backup/scope disetujui; bukan aktivasi. Deployment adalah tahap 12 dan menunggu hasil audit 11 serta approval terpisah.
