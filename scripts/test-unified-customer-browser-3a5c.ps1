# Isolated 3A.5C.4A.8; optional 3A.5C.4A.9 read-only review only after full acceptance.
param([switch]$Review, [switch]$Operational)
if ($Review -and $Operational) { throw "Choose Review or Operational, not both" }
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cli = Join-Path $root 'backend\src\verify-master-security.js'
if (-not (Test-Path -LiteralPath $cli)) { throw 'Candidate checker not found' }
if (-not (Test-Path -LiteralPath (Join-Path $root 'backend\node_modules\pg\package.json'))) { throw 'Run npm ci in backend before testing' }
$node = Get-Command node -CommandType Application -ErrorAction Stop
$git = Get-Command git -CommandType Application -ErrorAction Stop
$version = & $node.Source --version
if ($LASTEXITCODE -ne 0 -or $version -notmatch '^v24\.') { throw 'Node.js 24 required' }
$secrets = @{}
$oldEncoding = $OutputEncoding
$keys = @('NODE_PATH','CHROMIUM_PATH','KOPRA_SCREENSHOT_DIR')
$old = @{}
foreach ($key in $keys) { $old[$key] = [Environment]::GetEnvironmentVariable($key,'Process') }
Push-Location $root
try {
    $head = & $git.Source rev-parse HEAD
    if ($LASTEXITCODE -ne 0) { throw 'Cannot identify checkout' }
    Write-Host "Checkout: $head"
    $dirty = & $git.Source status --porcelain --untracked-files=no
    if ($LASTEXITCODE -ne 0 -or $dirty) { throw 'STOP: tracked working tree must be clean' }
    $moduleDir = Join-Path $env:LOCALAPPDATA 'KOPRA-Browser-Test\node_modules'
    if (-not (Test-Path -LiteralPath (Join-Path $moduleDir 'playwright\package.json'))) {
        throw 'Playwright missing from LOCALAPPDATA KOPRA-Browser-Test. No database opened.'
    }
    $env:NODE_PATH = $moduleDir
    if (-not $env:CHROMIUM_PATH) {
        $paths = @(
            (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
            (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
            (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe'),
            (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'),
            (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe')
        )
        $env:CHROMIUM_PATH = $paths | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    }
    if (-not $env:CHROMIUM_PATH -or -not (Test-Path -LiteralPath $env:CHROMIUM_PATH -PathType Leaf)) {
        throw 'Chrome/Edge not found. No database opened.'
    }
    # Do not capture real browser credentials or load persistent profiles.
    Remove-Item Env:KOPRA_SCREENSHOT_DIR -ErrorAction SilentlyContinue
    Write-Host 'Gate 1/2: demo desktop/mobile and contracts; no PostgreSQL'
    & $node.Source --test frontend/customer/customer.test.mjs frontend/customer/receivables-client.test.mjs frontend/customer/receivables-navigation.test.mjs frontend/customer/customer.browser.test.mjs
    if ($LASTEXITCODE -ne 0) { throw 'STOP: browser/contract failed; no PostgreSQL opened' }
    Write-Host 'PASS 1/2: isolated demo browser and contracts'
    Write-Host 'Gate 2/2: live sandbox browser, HTTP/SQL and fixture cleanup'
    foreach ($key in @('admin','read','create','edit','status','auth')) {
        $secure = Read-Host "Existing sandbox password ($key; admin is postgres)" -AsSecureString
        $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        try {
            $secrets[$key] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
            if ([string]::IsNullOrEmpty($secrets[$key])) { throw "Password missing ($key)" }
        } finally {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
            $secure.Dispose()
        }
    }
    $OutputEncoding = New-Object System.Text.UTF8Encoding($false)
    ($secrets | ConvertTo-Json -Compress) | & $node.Source $cli --unified-candidate-browser
    if ($LASTEXITCODE -ne 0) { throw 'Unified candidate browser audit failed' }
    Write-Host 'PASS 2/2: live browser, PostgreSQL persistence, HTTP regression and cleanup'
    Write-Host 'PASS: KOPRA 3A.5C.4A.8 browser and PostgreSQL acceptance 2/2'
    if ($Review -or $Operational) {
        $secure = Read-Host 'New temporary UI review password (at least 12 characters; not a database password)' -AsSecureString
        $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        try {
            $secrets['reviewPassword'] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
            if ($secrets['reviewPassword'].Length -lt 12 -or [Text.Encoding]::UTF8.GetByteCount($secrets['reviewPassword']) -gt 256) { throw 'Invalid review password' }
        } finally {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
            $secure.Dispose()
        }
        $reviewDir = Join-Path (Join-Path $env:LOCALAPPDATA 'KOPRA-Browser-Test') ('review-' + [Guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $reviewDir | Out-Null
        $stopFile = Join-Path $reviewDir 'stop'
        try {
            Write-Host 'Open http://127.0.0.1:3097/ after READY appears. Use the printed temporary username.'
            $quotedStop = $stopFile.Replace("'", "''")
            Write-Host "To stop normally, open a second PowerShell window and run: New-Item -ItemType File -Path '$quotedStop' -Force"
            $mode = if ($Operational) { '--unified-candidate-operational' } else { '--unified-candidate-review' }
            ($secrets | ConvertTo-Json -Compress) | & $node.Source $cli $mode $stopFile
            if ($LASTEXITCODE -ne 0) { throw 'Review failed; inspect STOP message before retrying' }
        } finally {
            if (Test-Path -LiteralPath $stopFile) { Remove-Item -LiteralPath $stopFile }
            Remove-Item -LiteralPath $reviewDir -ErrorAction SilentlyContinue
        }
    }
} finally {
    $secrets.Clear()
    $OutputEncoding = $oldEncoding
    foreach ($key in $keys) { [Environment]::SetEnvironmentVariable($key,$old[$key],'Process') }
    Pop-Location
}
