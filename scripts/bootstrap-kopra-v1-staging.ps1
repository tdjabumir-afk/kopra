[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
# Initial credentials only; preserve existing staging structure and all other targets.
$Root=Split-Path -Parent $PSScriptRoot
$Cluster='D:\PROJECT\kopra-staging-pg18'
$Bin='C:\Program Files\PostgreSQL\18\bin'
$Port=5437
$prior=@{}
$phase='PREFLIGHT'
function Plain([string]$Path,[bool]$Directory) {
    $item=Get-Item -LiteralPath $Path -Force
    if ([bool]$item.PSIsContainer -ne $Directory -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'PATH_NOT_PLAIN' }
}
function Confirm-Listener {
    foreach($d in @('D:\','D:\PROJECT',$Root,$Cluster,$Bin)) { Plain $d $true }
    $acl=Get-Acl -LiteralPath $Cluster
    $me=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $trusted=@($me,'S-1-5-18','S-1-5-32-544')
    $rules=@($acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]))
    if (!$acl.AreAccessRulesProtected -or $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $me -or
        $rules.Count -ne 3 -or @($rules | Where-Object {$_.IdentityReference.Value -notin $trusted -or $_.AccessControlType -ne 'Allow' -or $_.IsInherited}).Count -ne 0) { throw 'STAGING_ACL_CHANGED' }
    $l=@(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop)
    if ($l.Count -ne 1 -or $l[0].LocalAddress -cne '127.0.0.1') { throw 'STAGING_LISTENER_MISMATCH' }
    Plain (Join-Path $Cluster 'postmaster.pid') $false
    $lines=@(Get-Content -LiteralPath (Join-Path $Cluster 'postmaster.pid'))
    if ($lines.Count -lt 4 -or $lines[0] -notmatch '^\d+$' -or [int]$lines[0] -ne $l[0].OwningProcess -or
        $lines[1].Replace('/','\') -ine $Cluster -or $lines[3] -ne '5437') { throw 'STAGING_POSTMASTER_MISMATCH' }
    $proc=Get-CimInstance Win32_Process -Filter ('ProcessId='+$l[0].OwningProcess)
    if ($proc.ExecutablePath -ine (Join-Path $Bin 'postgres.exe')) { throw 'STAGING_PROCESS_MISMATCH' }
    if (@([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object {$_.Port -eq 3100}).Count -ne 0) { throw 'STAGING_HTTP_OCCUPIED' }
    return [int]$l[0].OwningProcess
}
try {
    if ($env:OS -ne 'Windows_NT' -or $Root -ine 'D:\PROJECT\KOPRA-V1-AUDIT') { throw 'WRONG_WINDOWS_CHECKOUT' }
    $pidBefore=Confirm-Listener
    $git=(Get-Command git -CommandType Application).Source
    $origin=& $git -C $Root remote get-url origin
    if ($LASTEXITCODE -ne 0 -or $origin -cnotmatch '^https://github\.com/tdjabumir-afk/kopra(?:\.git)?$') { throw 'WRONG_REPOSITORY' }
    $branch=& $git -C $Root branch --show-current
    if ($LASTEXITCODE -ne 0 -or $branch -cne 'build/kopra-v1') { throw 'WRONG_BRANCH' }
    $head=& $git -C $Root rev-parse HEAD
    if ($LASTEXITCODE -ne 0 -or $head -cnotmatch '^[0-9a-f]{40}$') { throw 'UNKNOWN_CHECKOUT' }
    $remote=& $git -C $Root rev-parse refs/remotes/origin/build/kopra-v1
    if ($LASTEXITCODE -ne 0 -or $remote -cne $head) { throw 'STALE_CHECKOUT' }
    $dirty=@(& $git -C $Root status --porcelain --untracked-files=no)
    if ($LASTEXITCODE -ne 0 -or $dirty.Count -ne 0) { throw 'TRACKED_CHECKOUT_NOT_CLEAN' }
    $psql=Join-Path $Bin 'psql.exe'
    Plain $psql $false
    $version=& $psql --version
    if ($LASTEXITCODE -ne 0 -or $version -notmatch '^psql \(PostgreSQL\) 18(?:\.|$)') { throw 'PSQL18_REQUIRED' }
    $node=(Get-Command node -CommandType Application).Source
    $adapter=Join-Path $PSScriptRoot 'bootstrap-kopra-v1-staging.mjs'
    Plain $adapter $false
    Write-Host '12C STAGING ONLY: create first Owner and two restricted runtime passwords on 5437.'
    Write-Host 'No production, sandbox, ARUshop, server start, existing credential reset or fixture data.'
    if ((Read-Host 'Type BOOTSTRAP_STAGING_ONLY to approve') -cne 'BOOTSTRAP_STAGING_ONLY') { throw 'CONFIRMATION_REQUIRED' }
    $names=@('KOPRA_STAGE_ADMIN_PASSWORD','KOPRA_STAGE_OWNER_PASSWORD','KOPRA_STAGE_AUTH_PASSWORD','KOPRA_STAGE_OPS_PASSWORD','KOPRA_STAGE_BOOTSTRAP_APPROVAL')
    foreach($name in $names) {
        if (Test-Path ("Env:"+$name)) { throw 'EXISTING_CREDENTIAL_ENVIRONMENT' }
    }
    function Read-LocalSecret([string]$Prompt,[bool]$Confirm) {
        $secret=Read-Host $Prompt -AsSecureString
        $bstr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
        try {
            $value=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
            if ($Confirm) {
                $again=Read-Host 'Repeat the same new password' -AsSecureString
                $b2=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($again)
                try {
                    if ($value -cne [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b2)) { throw 'PASSWORD_CONFIRMATION_MISMATCH' }
                } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b2); $again.Dispose() }
            }
            return $value
        } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr); $secret.Dispose() }
    }
    try {
        $env:KOPRA_STAGE_ADMIN_PASSWORD=Read-LocalSecret 'Existing staging postgres password' $false
        $env:KOPRA_STAGE_OWNER_PASSWORD=Read-LocalSecret 'New Owner login password (minimum 12 characters)' $true
        $env:KOPRA_STAGE_AUTH_PASSWORD=Read-LocalSecret 'New auth runtime password (minimum 16 printable ASCII, no spaces)' $true
        $env:KOPRA_STAGE_OPS_PASSWORD=Read-LocalSecret 'New ops runtime password (minimum 16 printable ASCII, no spaces)' $true
        $env:KOPRA_STAGE_BOOTSTRAP_APPROVAL='BOOTSTRAP_STAGING_ONLY'
        $phase='INITIAL_CREDENTIALS'
        if ((Confirm-Listener) -ne $pidBefore) { throw 'STAGING_LISTENER_CHANGED' }
        & $node $adapter
        if ($LASTEXITCODE -ne 0) { throw 'STAGING_BOOTSTRAP_FAILED' }
        if ((Confirm-Listener) -ne $pidBefore) { throw 'STAGING_LISTENER_CHANGED' }
        Write-Host "PASS STAGING_LISTENER_STABLE checkout=$head"
    } finally {
        foreach($name in $names) { Remove-Item ("Env:"+$name) -ErrorAction SilentlyContinue }
    }
} catch {
    $code=$_.Exception.Message
    if ($code -notmatch '^[A-Z][A-Z_0-9]+$') { $code='UNEXPECTED_ERROR' }
    Write-Host "STOP: $phase / $code. Preserve staging; no reset, retry or stop any server."
    exit 1
}
