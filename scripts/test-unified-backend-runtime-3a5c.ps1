# Sandbox only, 3A.5C.4A.6. Prompts for existing runtime passwords; never changes them.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cli = Join-Path $root 'backend\src\verify-unified-candidate-runtime.js'
if (-not (Test-Path -LiteralPath $cli)) { throw 'Candidate checker not found' }
if (-not (Test-Path -LiteralPath (Join-Path $root 'backend\node_modules\pg\package.json'))) { throw 'Run npm ci in backend before testing' }
$node = Get-Command node -CommandType Application -ErrorAction Stop
$version = & $node.Source --version
if ($LASTEXITCODE -ne 0 -or $version -notmatch '^v24\.') { throw 'Node.js 24 required' }
$secrets = @{}
$oldEncoding = $OutputEncoding
try {
    foreach ($key in @('read','create','edit','status','auth')) {
        $secure = Read-Host "Existing runtime password ($key)" -AsSecureString
        $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        try {
            $secrets[$key] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
            if ([string]::IsNullOrEmpty($secrets[$key])) { throw "Password missing ($key)" }
        } finally {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
            $secure.Dispose()
        }
    }
    # No passwords in arguments, environment, files, or terminal output.
    $OutputEncoding = New-Object System.Text.UTF8Encoding($false)
    ($secrets | ConvertTo-Json -Compress) | & $node.Source $cli
    if ($LASTEXITCODE -ne 0) { throw 'Backend runtime preflight failed' }
} finally {
    $secrets.Clear()
    $OutputEncoding = $oldEncoding
}
