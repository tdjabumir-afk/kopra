[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$node=(Get-Command node -ErrorAction Stop).Source
$git=(Get-Command git -ErrorAction Stop).Source
$testDir=Join-Path $env:LOCALAPPDATA 'KOPRA-Browser-Test'
$moduleDir=Join-Path $testDir 'node_modules'
$keys=@('NODE_PATH','CHROMIUM_PATH','KOPRA_SCREENSHOT_DIR')
$old=@{}
foreach($k in $keys){$old[$k]=[Environment]::GetEnvironmentVariable($k,'Process')}
Push-Location $root
try {
    $head=& $git rev-parse HEAD
    if($LASTEXITCODE -ne 0){throw 'Cannot identify checkout.'}
    Write-Host "Checkout: $head"
    $dirty=& $git status --porcelain --untracked-files=no
    if($LASTEXITCODE -ne 0 -or $dirty){throw 'STOP: tracked working tree must be clean.'}
    if(-not(Test-Path -LiteralPath (Join-Path $moduleDir 'playwright\package.json') -PathType Leaf)){
        throw 'Playwright missing. Install in LOCALAPPDATA KOPRA-Browser-Test using documented command; no database opened.'
    }
    $env:NODE_PATH=$moduleDir
    if(-not $env:CHROMIUM_PATH){
        $paths=@(
            (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
            (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
            (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe'),
            (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'),
            (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe')
        )
        $env:CHROMIUM_PATH=$paths | Where-Object {Test-Path -LiteralPath $_ -PathType Leaf} | Select-Object -First 1
    }
    if(-not $env:CHROMIUM_PATH -or -not(Test-Path -LiteralPath $env:CHROMIUM_PATH -PathType Leaf)){throw 'Chrome/Edge not found; provide a valid CHROMIUM_PATH. No database opened.'}
    # Only demo browser tests may write screenshots; never capture the real login or credentials.
    $screens=Join-Path $testDir ('screenshots-'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+[Guid]::NewGuid().ToString('N').Substring(0,8))
    [void](New-Item -ItemType Directory -Path $screens)
    $env:KOPRA_SCREENSHOT_DIR=$screens
    Write-Host 'Gate 1/3: demo browser and UI contracts, no database'
    & $node --test frontend/customer/customer.test.mjs frontend/customer/customer.browser.test.mjs
    if($LASTEXITCODE -ne 0){throw 'STOP: browser/contract failed; PostgreSQL not opened.'}
    Write-Host "PASS 1/3: demo UI contract and browser; screenshots: $screens" -ForegroundColor Green
    Remove-Item Env:KOPRA_SCREENSHOT_DIR -ErrorAction SilentlyContinue
    Write-Host 'Gate 2/3: live isolated PostgreSQL browser, HTTP/SQL and cleanup'
    & (Join-Path $PSScriptRoot 'audit-master-security-3a36.ps1') -CustomerBrowser
    Write-Host 'PASS 2/3: live candidate browser + HTTP regression and cleanup' -ForegroundColor Green
    Write-Host 'Gate 3/3: existing isolated backend reports and RBAC'
    & (Join-Path $PSScriptRoot 'audit-local.ps1') -VerifyAll
    Write-Host 'PASS 3/3: legacy regression' -ForegroundColor Green
    Write-Host 'PASS: KOPRA 3A.4C browser and PostgreSQL acceptance 3/3; review demo screenshots before merge.' -ForegroundColor Green
}finally{
    foreach($k in $keys){[Environment]::SetEnvironmentVariable($k,$old[$k],'Process')}
    Pop-Location
}
