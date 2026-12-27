# Windows DPAPI, current Windows account only; never stores postgres or Owner passwords.
$KopraCredentialFile=Join-Path $env:LOCALAPPDATA 'KOPRA-V1-AUDIT\runtime-credentials.json'
function ConvertFrom-KopraSecureString([Security.SecureString]$secret) {
  $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secret.Dispose() }
}
function Read-KopraSecret([string]$label) {
  ConvertFrom-KopraSecureString (Read-Host $label -AsSecureString)
}
function Read-KopraCredentials {
  $saved=Get-Content -LiteralPath $KopraCredentialFile -Raw | ConvertFrom-Json
  if ($saved.version -ne 1 -or !$saved.auth -or !$saved.ops) { throw 'File kredensial KOPRA V1 tidak valid.' }
  return @{ auth=(ConvertFrom-KopraSecureString (ConvertTo-SecureString $saved.auth)); ops=(ConvertFrom-KopraSecureString (ConvertTo-SecureString $saved.ops)) }
}
