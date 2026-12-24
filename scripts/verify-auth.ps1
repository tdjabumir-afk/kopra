[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$base='http://127.0.0.1:3090/api/v1'
$health=Invoke-RestMethod "$base/health"
if ($health.stage -ne '2B.3A' -or $health.status -ne 'ready' -or $health.database.database -ne 'kopra_test_20261223' -or $health.database.port -ne 5433 -or $health.database.readOnly -ne $true) { throw 'STOP: health target tidak sesuai.' }
$secure=Read-Host 'Password login aplikasi owner (bukan password postgres/API/AUTH)' -AsSecureString
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
 $body=@{username='owner';password=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)} | ConvertTo-Json -Compress
 $login=Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body $body
 $body=$null
 if ($login.ok -ne $true -or $login.user.role -ne 'OWNER' -or -not $login.token) { throw 'Login owner gagal.' }
 $headers=@{Authorization=('Bearer '+$login.token)}
 $me=Invoke-RestMethod "$base/auth/me" -Headers $headers
 if ($me.user.role -ne 'OWNER') { throw 'Sesi owner gagal.' }
 $report=Invoke-RestMethod "$base/reports/stock?limit=1" -Headers $headers
 if ($report.ok -ne $true) { throw 'Akses laporan owner gagal.' }
 $logout=Invoke-RestMethod "$base/auth/logout" -Method Post -Headers $headers
 if ($logout.ok -ne $true) { throw 'Logout gagal.' }
 $denied=$false
 try { Invoke-RestMethod "$base/auth/me" -Headers $headers | Out-Null } catch {
  if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 401) { $denied=$true } else { throw }
 }
 if (-not $denied) { throw 'Sesi masih aktif setelah logout.' }
 Write-Host 'PASS: login OWNER, session, report, logout, token revoked 401.' -ForegroundColor Green
} catch { throw 'STOP: pengujian login gagal. Periksa server dan kredensial lokal; jangan kirim password/token.' }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$secure.Dispose();$body=$null;$login=$null;$headers=$null }
