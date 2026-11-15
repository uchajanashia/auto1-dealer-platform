$ErrorActionPreference = 'Stop'
$destination = Join-Path (Split-Path $PSScriptRoot -Parent) '.env'
if (-not (Test-Path -LiteralPath $destination)) { throw 'Generate .env with infra/new-local-env.ps1 first.' }
$username = Read-Host 'New AUTO1 owner username'
if ($username -notmatch '^[A-Za-z0-9_.@+-]{3,100}$') { throw 'Use 3-100 letters, digits, _, ., @, + or -.' }
$secret = Read-Host 'New AUTO1 owner password (at least 12 characters)' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
  $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  if ($password.Length -lt 12 -or [Text.Encoding]::UTF8.GetByteCount($password) -gt 72) { throw 'Password must contain at least 12 characters and at most 72 UTF-8 bytes.' }
  if ($password.Contains("'") -or $password.Contains([char]13) -or $password.Contains([char]10)) { throw 'For this .env helper avoid single quotes and newlines.' }
  $existing = @(Get-Content -LiteralPath $destination | Where-Object { $_ -notmatch '^AUTO1_BOOTSTRAP_(USERNAME|PASSWORD)=' })
  $existing += "AUTO1_BOOTSTRAP_USERNAME='$username'"
  $existing += "AUTO1_BOOTSTRAP_PASSWORD='$password'"
  [IO.File]::WriteAllLines($destination, $existing, [Text.UTF8Encoding]::new($false))
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  $password = $null
}
Write-Output 'Owner bootstrap saved privately. It only creates the first owner; it never resets an existing account. Remove these two lines after successful first login.'
