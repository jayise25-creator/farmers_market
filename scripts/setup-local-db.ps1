#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Farmer Marketplace – local development database bootstrap.

.DESCRIPTION
  Creates the development and test databases, a dedicated PostgreSQL user,
  and writes a .env file (from .env.example) with the correct connection
  strings. Run this once per machine.

  IMPORTANT:
  - This script reads credentials interactively. Nothing is written to chat,
    source code, or git history.
  - It never touches a production database.
  - If farmer_marketplace_dev already exists it will NOT be dropped.
    Re-run only sets grants and writes/updates the .env file.

.PARAMETER PostgresPassword
  Password for the postgres superuser. Prompted securely if not supplied.
#>

[CmdletBinding()]
param(
  [Parameter(Mandatory = $false)]
  [SecureString] $PostgresPassword
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$PgBin    = 'C:\Program Files\PostgreSQL\18\bin'
$PsqlExe  = Join-Path $PgBin 'psql.exe'
$CreateDb = Join-Path $PgBin 'createdb.exe'

if (-not (Test-Path $PsqlExe)) {
  Write-Error "psql not found at $PsqlExe. Adjust `$PgBin if your PostgreSQL is in a different location."
}

# ── Superuser credentials ────────────────────────────────────────────────────
if (-not $PostgresPassword) {
  $PostgresPassword = Read-Host -Prompt "Enter the postgres superuser password" -AsSecureString
}
$pgPass = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto(
  [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($PostgresPassword)
)

# ── Dev user credentials ─────────────────────────────────────────────────────
Write-Host ""
Write-Host "Choose a password for the dedicated 'fmdev' database user."
Write-Host "(This will be written into your .env file.)"
$devPass = Read-Host -Prompt "Enter a password for the 'fmdev' user" -AsSecureString
$devPassPlain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto(
  [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($devPass)
)

# ── Helper: run psql as postgres superuser ────────────────────────────────────
function Invoke-Psql {
  param([string] $Sql, [string] $Database = 'postgres')
  $env:PGPASSWORD = $pgPass
  $result = & $PsqlExe -U postgres -h 127.0.0.1 -d $Database -c $Sql 2>&1
  $env:PGPASSWORD = ''
  return $result
}

# ── Test superuser connection ─────────────────────────────────────────────────
Write-Host ""
Write-Host "Testing connection to PostgreSQL as postgres…"
$test = Invoke-Psql "SELECT 1 AS ok;"
if ($LASTEXITCODE -ne 0) {
  Write-Error "Cannot connect as postgres: $test"
}
Write-Host "Connected. ✔"

# ── Create user (idempotent) ──────────────────────────────────────────────────
Write-Host "Creating user 'fmdev' (skipped if already exists)…"
Invoke-Psql "DO `$`$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'fmdev') THEN
    CREATE USER fmdev WITH PASSWORD '$devPassPlain';
  ELSE
    ALTER USER fmdev WITH PASSWORD '$devPassPlain';
  END IF;
END `$`$;" | Out-Null
Write-Host "User 'fmdev' ready. ✔"

# ── Create databases (idempotent) ─────────────────────────────────────────────
foreach ($db in @('farmer_marketplace_dev', 'farmer_marketplace_test')) {
  $exists = Invoke-Psql "SELECT 1 FROM pg_database WHERE datname = '$db';"
  if ($exists -match '1 row') {
    Write-Host "Database '$db' already exists – skipping CREATE. ✔"
  } else {
    Write-Host "Creating database '$db'…"
    Invoke-Psql "CREATE DATABASE $db OWNER fmdev;" | Out-Null
    Write-Host "Created '$db'. ✔"
  }
  Invoke-Psql "GRANT ALL PRIVILEGES ON DATABASE $db TO fmdev;" | Out-Null

  # Grant schema-level privileges (PostgreSQL 15+ requires explicit schema grants)
  $env:PGPASSWORD = $pgPass
  & $PsqlExe -U postgres -h 127.0.0.1 -d $db -c "GRANT ALL ON SCHEMA public TO fmdev;" 2>&1 | Out-Null
  $env:PGPASSWORD = ''
}
Write-Host "Grants applied. ✔"

# ── Write .env file ───────────────────────────────────────────────────────────
$Root = Split-Path $PSScriptRoot -Parent
$envPath = Join-Path $Root '.env'
if (Test-Path $envPath) {
  $backup = $envPath + '.bak.' + (Get-Date -Format 'yyyyMMddHHmmss')
  Copy-Item $envPath $backup
  Write-Host "Backed up existing .env to $backup. ✔"
}

$example = Get-Content (Join-Path $Root '.env.example') -Raw

$filled = $example `
  -replace 'REPLACE_ME_LOCAL_DATABASE',  'farmer_marketplace_dev' `
  -replace 'REPLACE_ME_LOCAL_USER',      'fmdev' `
  -replace 'REPLACE_ME_LOCAL_PASSWORD',  $devPassPlain `
  -replace 'REPLACE_ME_TEST_USER',       'fmdev' `
  -replace 'REPLACE_ME_TEST_PASSWORD',   $devPassPlain `
  -replace 'REPLACE_ME_TEST_DATABASE',   'farmer_marketplace_test'

# Leave other REPLACE_ME placeholders (JWT secret, etc.) for the user to fill manually.
Set-Content -Path $envPath -Value $filled -NoNewline:$false
Write-Host ".env written to $envPath. ✔"

# Clear credential from memory
$devPassPlain = $null
$pgPass       = $null

Write-Host ""
Write-Host "════════════════════════════════════════════════════════"
Write-Host " Setup complete. Next steps:"
Write-Host ""
Write-Host " 1. Fill in the remaining placeholders in .env:"
Write-Host "    AUTH_JWT_SECRET, AUTH_PEPPER, and any provider keys."
Write-Host ""
Write-Host " 2. Run the migration setup script:"
Write-Host "    .\scripts\migrate-and-validate.ps1"
Write-Host "    (or tell the assistant you're ready and it will run it for you)"
Write-Host "════════════════════════════════════════════════════════"
