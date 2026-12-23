# Backend KOPRA — Tahap 2B.1

Node.js 24 + PostgreSQL 18, HTTP lokal port 3090, PostgreSQL port 5433. Backend masih hanya menyediakan health endpoint; login aplikasi dan transaksi tulis belum diaktifkan.

## Upgrade sandbox Windows yang sudah lulus tahap 2A

Hentikan **hanya** backend KOPRA dengan Ctrl+C. Di CMD:

```cmd
cd /d D:\PROJECT\KOPRA
git pull --ff-only origin main
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-security.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-backend.ps1
```

Setup keamanan difiksasi ke database `kopra_test_20261223`, 127.0.0.1:5433.
Masukkan password postgres lama, lalu buat password baru yang kuat dan unik untuk
`kopra_test_20261223_api` (dua kali). psql menggunakan perintah khusus
`\password` dengan SCRAM-SHA-256. Password tidak ditulis di source code, argumen
command line atau .env. Setup boleh diulang jika prompt password terputus:
migrasi 004 tidak diulang setelah tercatat, audit dijalankan lagi sebelum mengganti
password API. Jika ada error, berhenti dan simpan output tanpa password.

Start menjalankan npm ci dan npm test, lalu meminta **password API baru**, bukan
password postgres. Untuk kompatibilitas dengan .env lokal tahap 2A, skrip start
mengatur KOPRA_DB_USER khusus akun API default hanya selama prosesnya berlangsung.
File .env tidak ditimpa. Untuk menjalankan backend manual atau sandbox replay lain,
set KOPRA_DB_USER ke nama database ditambah _api (contoh:
kopra_test_replay_02_api), sesuaikan .env lokal, tetapkan password role tersebut
dengan psql \password dari koneksi admin yang sesuai, dan jalankan npm start
dengan KOPRA_DB_PASSWORD dalam environment lokal sementara.

Buka http://127.0.0.1:3090/api/v1/health setelah terminal menampilkan alamat.
Target: stage 2B.1, status ready, readOnly true, dbRole kopra_test_20261223_api,
migrations [1,2,3,4], security 10/10, reconciliation 9/9.
Server gagal startup atau health 503 jika verifikasi tidak lulus.

## Batas keamanan

Akun database unik per sandbox: tanpa superuser, create DB/role, replication,
bypass RLS atau membership. Hanya SELECT tiga objek health dan USAGE schema
kopra; tidak boleh membaca tabel bisnis/pengguna, melakukan DML, membuat objek,
akses sequence atau execute fungsi bisnis. TEMP PUBLIC dicabut hanya dari
database KOPRA target. Akun postgres lama tidak diubah. Default transaksi
read-only; ACL tetap menolak penulisan bila read-only dimatikan.
PostgreSQL role berlaku per cluster; database lain dapat memiliki CONNECT atau
izin PUBLIC bawaan. Tahap ini tidak mengubah database lain, pg_hba.conf, service
PostgreSQL, maupun firewall. Isolasi backend dijaga oleh konfigurasi target dan
hak objek KOPRA, bukan klaim isolasi akses seluruh cluster. Sebelum produksi,
gunakan cluster terpisah atau kebijakan koneksi khusus yang diaudit.

## Uji

`cd backend`, `npm ci`, `npm test`: pengujian Node dengan pool simulasi.
`database/tests/003_backend_security.sql` memeriksa role efektif di transaksi
READ WRITE, mencoba empat akses terlarang dan memastikan 9 rekonsiliasi nol.
Seluruh perubahan uji di-rollback. Startup backend menguji koneksi sungguhan
menggunakan akun API baru. CI replay tidak memberi password pada role API.
