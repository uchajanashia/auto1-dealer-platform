$ErrorActionPreference = 'Stop'
$destination = Join-Path (Split-Path $PSScriptRoot -Parent) '.env'
if (Test-Path -LiteralPath $destination) { throw '.env already exists; refusing to overwrite credentials.' }
$names = @(
 'MYSQL_ROOT_PASSWORD','CORE_DB_PASSWORD','MANHEIM_DB_PASSWORD',
 'COPART_DB_PASSWORD','IAA_DB_PASSWORD','ANALYTICS_DB_PASSWORD',
 'RABBITMQ_ADMIN_PASSWORD','CORE_BROKER_PASSWORD','MANHEIM_BROKER_PASSWORD',
 'COPART_BROKER_PASSWORD','IAA_BROKER_PASSWORD','ANALYTICS_BROKER_PASSWORD'
)
$lines = foreach ($name in $names) {
 $bytes = New-Object byte[] 32
 [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
 $name + '=' + [Convert]::ToHexString($bytes).ToLowerInvariant()
}
[IO.File]::WriteAllLines($destination, $lines, [Text.UTF8Encoding]::new($false))
Write-Output 'Created local .env with random credentials. Keep this file private; values are not printed.'
