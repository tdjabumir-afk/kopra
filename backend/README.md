# Backend KOPRA — Tahap 2A

Node.js 24 + driver PostgreSQL `pg`, port HTTP default **3090**, database sandbox default **kopra_test_20261223**, port PostgreSQL **5433**. Hanya loopback dan koneksi read-only; tidak mengubah migration/DB ARUshop2.

## Windows (CMD dari root repository KOPRA)

```cmd
git pull --ff-only origin main
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-backend.ps1
```

Skrip menjalankan `npm ci` dengan lockfile, enam pengujian otomatis, menyiapkan `backend/.env` bila belum ada, lalu meminta password PostgreSQL satu kali secara tersembunyi. Password diberikan ke proses Node melalui environment sementara; jangan tulis password di GitHub atau chat. Database target harus sandbox KOPRA biasa, bukan ARUshop dan bukan database concurrency. Default akun postgres hanya untuk uji kesehatan lokal yang read-only; service role khusus akan dirancang sebelum endpoint tulis di tahap berikutnya.

Buka http://127.0.0.1:3090/api/v1/health di browser. Target `status: ready`, `readOnly: true`, migrasi [1, 2, 3], 9/9 rekonsiliasi. Server tidak dimulai jika koneksi awal gagal, target salah, versi selain 18 atau rekonsiliasi tidak seimbang. Setelah berjalan, endpoint health mengembalikan 503 jika database bermasalah. Endpoint `/health` hanya memeriksa proses HTTP.

Untuk penyesuaian, edit file lokal `backend/.env` (jangan commit). Host dibatasi localhost. Jika port 3090 sudah dipakai, jangan tutup aplikasi lain; pilih port KOPRA lain. Gunakan Ctrl+C untuk menghentikan server.

## Pengujian

`cd backend` lalu `npm ci` dan `npm test`. Pengujian otomatis memverifikasi konfigurasi, transaksi read-only, rollback, health API, 404/405/503, dan sanitasi pesan error dengan pool simulasi. Uji koneksi sungguhan dijalankan oleh skrip start pada komputer lokal. Tahap ini belum menyediakan login, CRUD, transaksi pembayaran atau UI.
