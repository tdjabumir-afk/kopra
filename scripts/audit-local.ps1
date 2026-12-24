[CmdletBinding()]
param([switch]$Configure,[switch]$VerifyOwner,[switch]$VerifyRbac,[switch]$VerifyAll,[string]$Resume)
$ErrorActionPreference='Stop'
if(@(@($Configure.IsPresent,$VerifyOwner.IsPresent,$VerifyRbac.IsPresent,$VerifyAll.IsPresent,[bool]$Resume) | Where-Object {$_}).Count -gt 1){throw 'Choose one operation.'}
$Root=Split-Path -Parent $PSScriptRoot
$Node=(Get-Command node -ErrorAction Stop).Source
$Dir=Join-Path $env:LOCALAPPDATA 'KOPRA-Audit-5434'
$Vault=Join-Path $Dir 'credentials.xml'
$Target='kopra_test_audit_20261224@127.0.0.1:5434/3091'
function Reveal([Security.SecureString]$value){
    return [System.Net.NetworkCredential]::new('', $value).Password
}
function Read-Three([string]$label){
    $s=Read-Host "$label (3 huruf kecil a-z)" -AsSecureString
    $t=Read-Host "Ulangi $label" -AsSecureString
    try {
        $p=Reveal $s
        if($p -cnotmatch '^[a-z]{3}$' -or $p -cne (Reveal $t)){throw 'Password wajib tepat 3 huruf kecil dan konfirmasi harus sama.'}
        return $s
    } finally {$p=$null;$t.Dispose()}
}
function New-Three([string[]]$used){
    $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
    try{
        do{
            $word=''
            while($word.Length -lt 3){
                $b=New-Object byte[] 1
                $rng.GetBytes($b)
                if($b[0] -lt 234){$word += [char](97+($b[0] % 26))}
            }
        }while($used -contains $word)
        return (ConvertTo-SecureString $word -AsPlainText -Force)
    }finally{$word=$null;$rng.Dispose()}
}
function Load-Vault{
    if(-not(Test-Path -LiteralPath $Vault)){throw 'Encrypted credential file not found. Run -Configure first.'}
    $v=Import-Clixml -LiteralPath $Vault
    if($v.Target -cne $Target){throw 'Credential target mismatch.'}
    foreach($k in @('Admin','Api','Auth','Owner')){
        if($v.$k -isnot [Security.SecureString] -or (Reveal $v.$k) -cnotmatch '^[a-z]{3}$'){throw 'Invalid credential file.'}
    }
    return $v
}
function Assert-PortFree{
    if(Get-NetTCPConnection -LocalPort 3091 -State Listen -ErrorAction SilentlyContinue){throw 'Port 3091 active. Stop only the KOPRA audit backend with Ctrl+C in its own terminal.'}
}
function Ensure-AuditDatabase{
    if(Get-NetTCPConnection -LocalPort 5434 -State Listen -ErrorAction SilentlyContinue){return}
    $data='D:\PROJECT\KOPRA-AUDIT-PG18'
    $ctl='C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe'
    if(-not(Test-Path -LiteralPath "$data\PG_VERSION") -or (Get-Content -LiteralPath "$data\PG_VERSION" -Raw).Trim() -ne '18'){throw 'Expected audit cluster not found.'}
    & $ctl -D $data status
    if($LASTEXITCODE -ne 3){throw 'Audit cluster status unexpected; no restart attempted.'}
    & $ctl -D $data -l "$data\server.log" -o "-p 5434 -h 127.0.0.1" -w start
    if($LASTEXITCODE -ne 0){throw 'Audit PostgreSQL startup failed.'}
    Write-Host 'PASS: isolated PostgreSQL restarted on port 5434.' -ForegroundColor Green
}
if($Configure -or $Resume){
    Assert-PortFree
    Ensure-AuditDatabase
    $current=Read-Host 'Password postgres SAAT INI port 5434' -AsSecureString
    if($current.Length -eq 0){$current.Dispose();throw 'Password postgres saat ini tidak boleh kosong.'}
    if($Resume){
        if($Resume -cnotmatch '^pending-[a-f0-9]{32}\.xml$'){throw 'Invalid pending filename.'}
        $pending=Join-Path $Dir $Resume
        if(-not(Test-Path -LiteralPath $pending)){throw 'Pending encrypted credentials not found.'}
        $saved=Import-Clixml -LiteralPath $pending
        if($saved.Target -cne $Target){throw 'Pending credential target mismatch.'}
        foreach($k in @('Admin','Api','Auth','Owner')){
            if($saved.$k -isnot [Security.SecureString] -or (Reveal $saved.$k) -cnotmatch '^[a-z]{3}$'){throw 'Invalid pending credential.'}
        }
        $newAdmin=$saved.Admin;$newOwner=$saved.Owner;$api=$saved.Api;$auth=$saved.Auth
        Write-Host 'PASS: encrypted pending credentials loaded.' -ForegroundColor Green
    }else{
        $newAdmin=Read-Three 'Password postgres BARU'
        $newOwner=Read-Three 'Password Owner BARU'
        if((Reveal $newAdmin) -ceq (Reveal $newOwner)){throw 'Password postgres dan Owner harus berbeda.'}
        $api=New-Three @((Reveal $newAdmin),(Reveal $newOwner))
        $auth=New-Three @((Reveal $newAdmin),(Reveal $newOwner),(Reveal $api))
        New-Item -ItemType Directory -Path $Dir -Force | Out-Null
        $pending=Join-Path $Dir ("pending-"+[guid]::NewGuid().ToString("N")+".xml")
        [pscustomobject]@{Target=$Target;Admin=$newAdmin;Api=$api;Auth=$auth;Owner=$newOwner} | Export-Clixml -LiteralPath $pending
    }
    $keys=@('KOPRA_AUDIT_CURRENT_ADMIN','KOPRA_AUDIT_NEW_ADMIN','KOPRA_AUDIT_NEW_API','KOPRA_AUDIT_NEW_AUTH','KOPRA_AUDIT_NEW_OWNER')
    try{
        $env:KOPRA_AUDIT_CURRENT_ADMIN=Reveal $current
        $env:KOPRA_AUDIT_NEW_ADMIN=Reveal $newAdmin
        $env:KOPRA_AUDIT_NEW_API=Reveal $api
        $env:KOPRA_AUDIT_NEW_AUTH=Reveal $auth
        $env:KOPRA_AUDIT_NEW_OWNER=Reveal $newOwner
        & $Node (Join-Path $Root 'backend\src\configure-audit-local.js')
        if($LASTEXITCODE -ne 0){throw "Configuration did not finish. Encrypted recovery file retained: $pending"}
        if(Test-Path -LiteralPath $Vault){
            $backup=Join-Path $Dir ("previous-"+[guid]::NewGuid().ToString("N")+".xml")
            [IO.File]::Replace($pending,$Vault,$backup)
        } else {Move-Item -LiteralPath $pending -Destination $Vault}
        Write-Host 'PASS: local DPAPI credential file saved. No passwords printed.' -ForegroundColor Green
    }finally{
        foreach($k in $keys){Remove-Item "Env:$k" -ErrorAction SilentlyContinue}
        foreach($s in @($current,$newAdmin,$newOwner,$api,$auth)){$s.Dispose()}
    }
    return
}
$v=Load-Vault
if($VerifyAll){
    if(-not(Get-NetTCPConnection -LocalPort 3091 -State Listen -ErrorAction SilentlyContinue)){
        Write-Host 'Starting isolated backend in a separate PowerShell window...' -ForegroundColor Cyan
        Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -WorkingDirectory $Root -ArgumentList @('-NoProfile','-NoExit','-ExecutionPolicy','Bypass','-File',('"' + $PSCommandPath + '"'))
    }
    $ready=$false
    for($i=0;$i -lt 30;$i++){
        try{
            $h=Invoke-RestMethod 'http://127.0.0.1:3091/api/v1/health' -TimeoutSec 3
        }catch{$h=$null}
        if($h -and $h.status -eq 'ready'){
            if($h.database.database -ne 'kopra_test_audit_20261224' -or $h.database.port -ne 5434 -or $h.database.readOnly -ne $true -or $h.stage -ne '2B.3A'){throw 'Wrong backend target. No account tests run.'}
            $ready=$true
            break
        }
        Start-Sleep -Seconds 1
    }
    if(-not $ready){throw 'Audit backend did not become ready. See the separate backend window.'}
    & $PSCommandPath -VerifyOwner
    & $PSCommandPath -VerifyRbac
    Write-Host 'PASS: complete local Owner and role audit.' -ForegroundColor Green
    return
}
if($VerifyRbac){
    try{
        $env:KOPRA_AUDIT_ADMIN_PASSWORD=Reveal $v.Admin
        & $Node (Join-Path $Root 'backend\src\verify-audit-rbac.js')
        if($LASTEXITCODE -ne 0){throw 'RBAC audit failed. See diagnostics above.'}
    }finally{Remove-Item Env:KOPRA_AUDIT_ADMIN_PASSWORD -ErrorAction SilentlyContinue}
    return
}
if($VerifyOwner){
    $base='http://127.0.0.1:3091/api/v1'
    $headers=$null;$login=$null;$body=$null
    try{
        $h=Invoke-RestMethod "$base/health"
        if($h.status -ne 'ready' -or $h.database.database -ne 'kopra_test_audit_20261224' -or $h.database.port -ne 5434 -or $h.database.readOnly -ne $true){throw 'Unexpected HTTP target.'}
        $body=@{username='owner';password=(Reveal $v.Owner)} | ConvertTo-Json -Compress
        $login=Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body $body
        $body=$null
        if(-not $login.ok -or $login.user.role -ne 'OWNER' -or -not $login.token){throw 'Owner login failed.'}
        $headers=@{Authorization=("Bearer "+$login.token)}
        $me=Invoke-RestMethod "$base/auth/me" -Headers $headers
        if($me.user.role -ne 'OWNER'){throw 'Owner session failed.'}
        foreach($report in @('purchase-payables','kulakan-balances','kulakan-aging','kulakan-card','stock','stock-shrink','sale-receivables','trial-balance','profit-monthly','balance-sheet','cash-flow-monthly')){
            $r=Invoke-RestMethod "$base/reports/$($report)?limit=1" -Headers $headers
            if(-not $r.ok -or $r.report -ne $report -or $r.page.limit -ne 1){throw "Report failed: $report"}
        }
        $logout=Invoke-RestMethod "$base/auth/logout" -Method Post -Headers $headers
        if(-not $logout.ok){throw 'Logout failed.'}
        $denied=$false
        try{Invoke-RestMethod "$base/auth/me" -Headers $headers | Out-Null}catch{
            if($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 401){$denied=$true}else{throw}
        }
        if(-not $denied){throw 'Revocation failed.'}
        Write-Host 'PASS: Owner, 11/11 reports, logout, revoked 401.' -ForegroundColor Green
    }catch{throw 'Owner audit failed. Check the isolated backend; no password or token printed.'}finally{
        if($headers){try{Invoke-RestMethod "$base/auth/logout" -Method Post -Headers $headers | Out-Null}catch{}}
        $headers=$null;$login=$null;$body=$null
    }
    return
}
Assert-PortFree
Ensure-AuditDatabase
$keys=@('KOPRA_HTTP_HOST','KOPRA_HTTP_PORT','KOPRA_DB_HOST','KOPRA_DB_PORT','KOPRA_DB_NAME','KOPRA_DB_USER','KOPRA_DB_PASSWORD','KOPRA_AUTH_DB_PASSWORD','KOPRA_AUDIT_TEST_PASSWORD3')
try{
    $env:KOPRA_HTTP_HOST='127.0.0.1'
    $env:KOPRA_HTTP_PORT='3091'
    $env:KOPRA_DB_HOST='127.0.0.1'
    $env:KOPRA_DB_PORT='5434'
    $env:KOPRA_DB_NAME='kopra_test_audit_20261224'
    $env:KOPRA_DB_USER='kopra_test_audit_20261224_api'
    $env:KOPRA_DB_PASSWORD=Reveal $v.Api
    $env:KOPRA_AUTH_DB_PASSWORD=Reveal $v.Auth
    $env:KOPRA_AUDIT_TEST_PASSWORD3='1'
    & $Node (Join-Path $Root 'backend\src\index.js') --auto-report-token
    if($LASTEXITCODE -ne 0){throw 'Audit backend did not start; check output.'}
} finally {
    foreach($k in $keys){Remove-Item "Env:$k" -ErrorAction SilentlyContinue}
}
