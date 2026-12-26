[CmdletBinding()]
param([switch]$Resume)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$db='kopra_test_3a5b_20261226'
$psql='C:\Program Files\PostgreSQL\18\bin\psql.exe'
$vault=Join-Path $env:LOCALAPPDATA 'KOPRA-Audit-5434\credentials.xml'
$git=(Get-Command git -ErrorAction Stop).Source
$node=(Get-Command node -ErrorAction Stop).Source
$candidateDir=Join-Path $root 'database\candidates'
$sqlTest=Join-Path $root 'database\candidates\013_receivables_read.sql'
$sourceHashes=[ordered]@{
 '007_partner_identity.sql'='30901f337e20417f8877c3f5da98b69adfc5f16dd27b255f7307b4a46ccc83da'
 '008_master_read.sql'='9ab328eb7442070f6c09cac1b34031bbc42fb8273306a71f1173e62e80253959'
 '009_master_create.sql'='475469454dde51ed3c3be66d7cdc7737689cf784a512f994c6922d4853b8081f'
 '010_master_edit.sql'='d264e1e2522c87b99022904217d96d7442cde2a6eebc0d8e470a9aca93902c99'
 '011_partner_status.sql'='fcb24af3059edc27e3676ccaf8d0b1c1ceeb4bd73d7e891bb9c60f9c999a4eea'
 '012_village_catalog.sql'='ebc906bf33d36643d4b44509d457de1d5a46a9fbc23da5f2057ab26cc08843ab'
}
foreach($file in @($psql,$vault,$sqlTest)){if(-not(Test-Path -LiteralPath $file -PathType Leaf)){throw "Required file missing: $file"}}
foreach($name in $sourceHashes.Keys){
 $file=Join-Path $candidateDir $name
 if(-not(Test-Path -LiteralPath $file -PathType Leaf) -or (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -cne $sourceHashes[$name]){throw "STOP: source checksum mismatch: $name"}
}
Push-Location $root
try{
 $head=& $git rev-parse HEAD
 if($LASTEXITCODE -ne 0){throw 'Cannot identify checkout.'}
 Write-Host "Checkout: $head"
 $dirty=& $git status --porcelain --untracked-files=no
 if($LASTEXITCODE -ne 0 -or $dirty){throw 'STOP: tracked working tree must be clean.'}
 & $node --test frontend/customer/customer.test.mjs
 if($LASTEXITCODE -ne 0){throw 'UI contract regression failed; no database setup attempted.'}
 Push-Location (Join-Path $root 'backend')
 try{& npm.cmd test;if($LASTEXITCODE -ne 0){throw 'Backend regression failed; no database setup attempted.'}}finally{Pop-Location}
}finally{Pop-Location}

$v=Import-Clixml -LiteralPath $vault
if($v.Target -cne 'kopra_test_audit_20261224@127.0.0.1:5434/3091' -or $v.Admin -isnot [Security.SecureString] -or $v.Admin.Length -eq 0){throw 'Existing credential target mismatch.'}
$common=@('-X','-w','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','5434','-U','postgres')
function Invoke-Pg([string[]]$PgArgs){
 & $psql @common @PgArgs
 if($LASTEXITCODE -ne 0){throw "STOP: finance audit candidate psql exit $LASTEXITCODE"}
}
function Manifest([int]$Count){return '{'+((1..$Count)-join ',')+'}'}
function Identity([string]$Name,[int]$Count){
 $versions=Manifest $Count
 $guard="BEGIN READ ONLY; SELECT CASE WHEN current_database()='$Name' AND current_user='postgres' AND inet_server_port()=5434 AND inet_server_addr()='127.0.0.1'::inet AND lower(replace(current_setting('data_directory'),chr(92),'/'))='d:/project/kopra-audit-pg18' AND current_setting('server_version_num')::int BETWEEN 180000 AND 189999 AND (SELECT array_agg(version ORDER BY version)::text FROM kopra.migrations)='$versions' THEN 'PASS' ELSE 'STOP' END; ROLLBACK;"
 $identity=(Invoke-Pg -PgArgs @('-d',$Name,'-Atq','-c',$guard)) -join ''
 if($identity.Trim() -cne 'PASS'){throw "STOP: database identity/manifest mismatch: $Name"}
}
$oldPassword=[Environment]::GetEnvironmentVariable('PGPASSWORD','Process')
$oldTimeout=[Environment]::GetEnvironmentVariable('PGCONNECT_TIMEOUT','Process')
$tempDir=Join-Path ([System.IO.Path]::GetTempPath()) ('kopra-3a5b-'+[Guid]::NewGuid().ToString('N'))
try{
 $env:PGPASSWORD=[System.Net.NetworkCredential]::new('', $v.Admin).Password
 $env:PGCONNECT_TIMEOUT='5'
 foreach($target in @(@{Name='kopra_test_audit_20261224';VersionCount=6},@{Name='kopra_test_3a2_20261225';VersionCount=7},@{Name='kopra_test_3a32_20261225';VersionCount=8},@{Name='kopra_test_3a33_20261225';VersionCount=9},@{Name='kopra_test_3a34_20261225';VersionCount=10},@{Name='kopra_test_3a35_20261225';VersionCount=11},@{Name='kopra_test_3a4b_20261226';VersionCount=12},@{Name='kopra_test_3a5a_20261226';VersionCount=12})){Identity $target.Name $target.VersionCount}
 Write-Host 'PASS: eight prior databases verified READ ONLY.' -ForegroundColor Green
 # Generate isolated replays from the verified exact original bytes. Only target guard changes.
 [void](New-Item -ItemType Directory -Path $tempDir -ErrorAction Stop)
 $pattern="(?m)^ IF current_database\(\)(?: NOT IN \([^\r\n]+\)|<>'kopra_test_3a35_20261225'|<>'kopra_test_3a4b_20261226') OR current_user<>'postgres'$"
 foreach($name in $sourceHashes.Keys){
  $source=[IO.File]::ReadAllText((Join-Path $candidateDir $name))
  $match=[regex]::Matches($source,$pattern)
  if($match.Count -ne 1 -or $match[0].Value -notmatch 'kopra_test_3a35_20261225|kopra_test_3a4b_20261226'){throw "STOP: original target guard not exact: $name"}
  $prepared=[regex]::Replace($source,$pattern," IF current_database()<>'$db' OR current_user<>'postgres'")
  [IO.File]::WriteAllText((Join-Path $tempDir $name),$prepared,([System.Text.UTF8Encoding]::new($false)))
 }
 $exists=(Invoke-Pg -PgArgs @('-d','postgres','-Atq','-c',"SELECT count(*) FROM pg_database WHERE datname='$db'")) -join ''
 if($exists.Trim() -eq '0'){
  if($Resume){throw 'No 3A.5B candidate to resume.'}
  & (Join-Path $root 'scripts\setup-local.ps1') -Database $db -PgHost '127.0.0.1' -Port 5434 -PgUser 'postgres' -Psql $psql
 }elseif($exists.Trim() -eq '1'){
  if(-not $Resume){throw 'STOP: candidate exists. Use -Resume only after reviewing the prior result. No overwrite.'}
 }else{throw 'Unexpected candidate database count.'}
 $version=((Invoke-Pg -PgArgs @('-d',$db,'-Atq','-c','SELECT array_agg(version ORDER BY version)::text FROM kopra.migrations')) -join '').Trim()
 $count=0
 foreach($n in 6..12){if($version -ceq (Manifest $n)){$count=$n}}
 if($count -eq 0){throw 'STOP: partial or invalid candidate baseline. No cleanup attempted.'}
 Identity $db $count
 $n=7
 foreach($name in $sourceHashes.Keys){
  if($count -eq ($n-1)){
   Invoke-Pg -PgArgs @('-d',$db,'-f',(Join-Path $tempDir $name))
   Identity $db $n
   $count=$n
  }
  $n++
 }
 if($count -ne 12){throw 'STOP: migration manifest incomplete.'}
 Identity $db 12
 Invoke-Pg -PgArgs @('-d',$db,'-f',$sqlTest)
 Identity $db 12
 $empty=(Invoke-Pg -PgArgs @('-d',$db,'-Atq','-c',"BEGIN READ ONLY; SELECT CASE WHEN NOT EXISTS(SELECT FROM kopra.users) AND NOT EXISTS(SELECT FROM kopra.partners) AND NOT EXISTS(SELECT FROM kopra.villages) AND NOT EXISTS(SELECT FROM kopra.advance_requests) AND NOT EXISTS(SELECT FROM kopra.receivable_entries) AND NOT EXISTS(SELECT FROM kopra.settlements) AND NOT EXISTS(SELECT FROM kopra.cash_transactions) AND NOT EXISTS(SELECT FROM kopra.purchases) AND NOT EXISTS(SELECT FROM kopra.sales) AND NOT EXISTS(SELECT FROM kopra.audit_logs) AND NOT EXISTS(SELECT FROM kopra.journal_entries) AND NOT EXISTS(SELECT FROM kopra.shifts) AND NOT EXISTS(SELECT FROM kopra.cash_accounts WHERE balance<>0) AND NOT EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0) THEN 'PASS' ELSE 'STOP' END; ROLLBACK;")) -join ''
 if($empty.Trim() -cne 'PASS'){throw 'STOP: fixture rollback verification failed.'}
 Write-Host 'PASS: zero fixture rows and zero reconciliation differences after rollback.' -ForegroundColor Green
 foreach($target in @(@{Name='kopra_test_audit_20261224';VersionCount=6},@{Name='kopra_test_3a2_20261225';VersionCount=7},@{Name='kopra_test_3a32_20261225';VersionCount=8},@{Name='kopra_test_3a33_20261225';VersionCount=9},@{Name='kopra_test_3a34_20261225';VersionCount=10},@{Name='kopra_test_3a35_20261225';VersionCount=11},@{Name='kopra_test_3a4b_20261226';VersionCount=12},@{Name='kopra_test_3a5a_20261226';VersionCount=12})){Identity $target.Name $target.VersionCount}
 Write-Host 'Draft 013 executed and rolled back; no functional gateway acceptance claimed.' -ForegroundColor Green
}finally{
 [Environment]::SetEnvironmentVariable('PGPASSWORD',$oldPassword,'Process')
 [Environment]::SetEnvironmentVariable('PGCONNECT_TIMEOUT',$oldTimeout,'Process')
 $v.Admin.Dispose();$v=$null
 if(Test-Path -LiteralPath $tempDir){Remove-Item -LiteralPath $tempDir -Recurse -Force}
}
