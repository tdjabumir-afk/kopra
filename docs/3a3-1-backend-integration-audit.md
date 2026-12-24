# KOPRA 3A.3.1 — audit integrasi backend dengan kandidat migrasi 007

## Batas tahap
Audit saja, tidak mengubah file backend yang menjalankan layanan, role, password, skema, data, atau migrasi normal. Existing database `kopra_test_audit_20261224` port 5434, HTTP 3091, versi 1–6. Kandidat `kopra_test_3a2_20261225` port 5434, versi 1–7. Keduanya di PostgreSQL 18 cluster D:\PROJECT\KOPRA-AUDIT-PG18; ARUshop/5433 tidak disentuh.

## Temuan review source
| Area | Kontrak sekarang | Implikasi |
|---|---|---|
| config.js / authConfig | Sandbox loopback, user <database>_api dan <database>_auth dengan password berbeda | Jangan gunakan postgres untuk backend aplikasi. Jangan aktifkan candidate role hanya untuk audit. |
| db.js / checkDatabase | BEGIN READ ONLY; persis versi 1–6 dengan auth, ACL 11/11, rekonsiliasi 9/9 | Kandidat versi 7 harus ditolak dengan KOPRA_MIGRATIONS_MISMATCH. Jangan ubah menjadi >=6. |
| auth.js | Auth gateway, session token, user ID dari lookup, cek ulang active, role, hash, expiry | Actor master data wajib berasal dari session server, tidak dari JSON body. Token laporan internal bukan token tulis. |
| http.js | GET-only di luar auth, non-GET 405; master endpoint belum ada | Jangan melewati guard method global tanpa route allowlist dan RBAC spesifik. |
| reports.js | 11 view allowlist, parameter pagination, decimal strings | Jangan memberi role laporan akses master table maupun memperluas view secara diam-diam. |
| Kandidat 007 | create_partner/update_partner invoker; PUBLIC/API/AUTH tidak diberi EXECUTE | Diperlukan gateway role terpisah dengan hak minimum, bukan membuka tabel langsung. |
| 002 idempotency | lookup_request dan record_request tersedia, key actor+UUID, transaksi atomic | Fungsi create/update 007 belum menerapkan idempotency HTTP. Harus dibungkus dalam satu transaksi bersama mutasi dan hasil. |
| check_actor | Lock transaksi dan cek user aktif/role | Saat write gateway dibuat, recheck role/user aktif secara transaksional (lock user row, standarisasi lock order); tentukan semantik revokasi in-flight. |

## Rekomendasi kontrak (belum diimplementasikan)
1. Versi eksplisit per profil: legacy report/auth tetap menerima tepat 1–6; profil master kandidat harus diikat ke nama DB sandbox, localhost, port, role, versi migrasi lengkap yang telah diuji dan ACL baru; fail closed pada versi tidak dikenal. Promosi 007 ke migration chain normal butuh review ulang guard serta kompatibilitas setup/test, tidak cukup memindahkan file.
2. Pisahkan role koneksi master read dan write dari _api/_auth. Non-superuser, NOINHERIT, tanpa direct table reads/writes/sequence access. Gateway SECURITY DEFINER spesifik dengan pemilik NOLOGIN yang bukan superuser, fixed safe search_path, objek dikualifikasi, EXECUTE hanya untuk role yang tepat, PUBLIC dicabut. Grant internal pemilik hanya objek/kolom/fungsi yang diperlukan. Tes negatif untuk akses langsung & fungsi bisnis lain. Tidak akan memakai postgres untuk layanan HTTP. Source 007 adalah invoker, jangan sekadar GRANT EXECUTE kepada role koneksi karena akan gagal atau memaksa grant tabel berlebihan.
3. Rancangan 3A.3.2: GET /api/v1/partners dengan kind, active, q, limit 1–100, offset terbatas, ordering stabil; query parameter terikat. GET detail hanya untuk identitas yang valid. Tahap awal OWNER/ADMIN saja; perlu keputusan bisnis sebelum memperluas ke KASIR/TIMBANG/AKUNTAN, terutama bank/telepon/limit. Daftar tidak mengembalikan nomor rekening/telepon secara default; detail minim.
4. POST /api/v1/partners; PATCH /api/v1/partners/:id; PATCH /api/v1/partners/:id/status. Tidak ada DELETE atau input code/kind pada edit. Tolak actorId, role, code buatan client. BIGINT ID/limit berupa string desimal (tanpa kehilangan presisi). Gunakan allowlist field, batas body, validasi kategori/limit dan FK, sanitasi error. Jangan mengambil saldo dari kolom edit manual.
5. Writes: session yang valid OWNER/ADMIN, transaksi READ WRITE terpisah, UUID Idempotency-Key dan hash payload kanonis; recheck actor sebelum replay; rollback semua perubahan bila gagal. Konflik key/payload atau kewajiban kredit harus ditangani tanpa data bocor. Uji logout/revocation, deaktivasi aktor, 401/403/400/404/409, query injection, concurrency, rollback, audit trail, 11 laporan dan rekonsiliasi. Tidak boleh ada jalur tulis sebelum tes sukses.

## Audit Windows
Jalankan dari root KOPRA:
~~~powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\audit-backend-integration-3a31.ps1
~~~
Memakai DPAPI existing (Admin/API/AUTH). Tidak memerlukan login manual. Audit SQL dalam transaksi READ ONLY. Kandidat: password role NULL diperiksa secara boolean; administrator hanya untuk audit dan SET SESSION AUTHORIZATION pada koneksi terpisah untuk mensimulasikan role kandidat tanpa merotasi password. Bukan login nyata role kandidat atau arsitektur produksi. HTTP self-test menjalankan server sementara hanya di loopback pada port dinamis, kemudian menutupnya; servis 3091 tidak dihentikan. Tidak ada data bisnis, token atau password dicetak.

Delapan kelompok: kedua target, pagar password dan fungsi, startup existing, regresi HTTP existing, ACL kandidat berdasarkan simulasi role, penolakan akses master, penolakan versi 007, dan HTTP fail-closed kandidat. Pada kandidat, 503 health/report adalah hasil yang *diharapkan*. Master API tetap 404/405. Target akhir: PASS: KOPRA 3A.3.1 INTEGRATION AUDIT 8/8 (READ ONLY; migration 007 not enabled).

3A.3.1 selesai hanya dalam lingkup audit jika bukti PASS dari operator. 3A.3.2 seterusnya tetap belum dikerjakan; tidak ada klaim bahwa HTTP versi 007 siap atau gateway write sudah tersedia.

## Bukti pemeriksaan sebelum commit
Node syntax check pada verifier: exit 0. Pengujian harness dengan source db.js/config.js/auth.js/http.js/reports.js/verify-reports.js yang diambil dari main serta pool SQL simulasi: 8/8 PASS (versi lama accepted, versi 7 ditolak, role postgres dan password API/AUTH sama ditolak, HTTP 11 laporan dan blok master, health/report kandidat 503). Ini bukan bukti PostgreSQL nyata; audit Windows 8/8 masih diperlukan.
