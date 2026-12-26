# 3A.5C.4A.9 — Local UI review (candidate only)
Status: implementation prepared; Windows live acceptance pending.
Run from D:\PROJECT\KOPRA on the feature branch after pulling the latest changes:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-unified-customer-browser-3a5c.ps1 -Review
```
The launcher runs the full .8 demo, live browser, SQL and cleanup gates first. It then asks for a separate strong temporary UI password (12+ characters, not a PostgreSQL credential). Existing runtime pool passwords are reused without changes; the admin password is used only for guarded fixture provisioning/cleanup.
After READY, open http://127.0.0.1:3097/ and use the printed temporary username with the separate password. The local server uses the actual candidate PostgreSQL database kopra_test_3a5b_20261226 on port 5434, exact manifest 1–12, and five restricted pools. It displays synthetic customer records; login, list, filter, detail, profile and logout are available. POST/PATCH customer mutations are deliberately disabled in this interactive review; .8 separately tests the write flows. No receivables gateway or migration 013 is enabled.
Manual checklist: correct review badge; login; search MS-AUDIT; filter all three kinds; view detail; verify Add/Edit/Status disabled; logout. Supply screenshot without passwords. Stop with the exact stop-file command printed in the launcher (second PowerShell window), or wait for the 30-minute limit. Do not force-close the process. Require final cleanup PASS, with no active test accounts and unchanged runtime credentials. If cleanup is incomplete or the process is killed, stop and inspect the sandbox; do not bypass the guard. No operational database, backend, ARUshop or production activation.
