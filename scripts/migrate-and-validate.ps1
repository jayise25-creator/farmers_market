#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Runs prisma migrate status, applies migrations, regenerates Prisma Client,
  and runs both unit and integration tests.

.DESCRIPTION
  Reads DATABASE_URL and TEST_DATABASE_URL from the .env file in the project
  root. Never displays credentials. Runs all steps sequentially and reports
  results.

  Prerequisites: run .\scripts\setup-local-db.ps1 first.
#>

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$Root = $PSScriptRoot | Split-Path   # project root (scripts/ is one level down)
$Env:PATH = "C:\Program Files\PostgreSQL\18\bin;" + $Env:PATH

# ── Load .env into current process environment ────────────────────────────────
$envFile = Join-Path $Root '.env'
if (-not (Test-Path $envFile)) {
  Write-Error ".env not found at $envFile. Run .\scripts\setup-local-db.ps1 first."
}

Write-Host "Loading environment from .env…"
Get-Content $envFile | ForEach-Object {
  if ($_ -match '^\s*([^#=\s][^=]*?)\s*=\s*(.*)\s*$') {
    [System.Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim(), 'Process')
  }
}

if (-not $env:DATABASE_URL -or $env:DATABASE_URL -like '*REPLACE_ME*') {
  Write-Error "DATABASE_URL is not configured in .env. Run .\scripts\setup-local-db.ps1 first."
}
if (-not $env:TEST_DATABASE_URL -or $env:TEST_DATABASE_URL -like '*REPLACE_ME*') {
  Write-Error "TEST_DATABASE_URL is not configured in .env. Run .\scripts\setup-local-db.ps1 first."
}
Write-Host "Environment loaded. ✔"
Write-Host ""

# ── 1. prisma migrate status ──────────────────────────────────────────────────
Write-Host "════════════════════════════════════════════════════════"
Write-Host " STEP 1: prisma migrate status"
Write-Host "════════════════════════════════════════════════════════"
Push-Location $Root
npx prisma migrate status --schema prisma/schema.prisma
if ($LASTEXITCODE -ne 0) {
  Write-Warning "migrate status reported a non-zero exit code (unapplied migrations pending — this is expected before the next step)."
}
Write-Host ""

# ── 2. prisma migrate deploy (or dev) ────────────────────────────────────────
Write-Host "════════════════════════════════════════════════════════"
Write-Host " STEP 2: Apply migrations (prisma migrate deploy)"
Write-Host "════════════════════════════════════════════════════════"
npx prisma migrate deploy --schema prisma/schema.prisma
if ($LASTEXITCODE -ne 0) {
  Write-Error "Migration deploy failed. See output above."
}
Write-Host "Migrations applied. ✔"
Write-Host ""

# ── 3. prisma generate ────────────────────────────────────────────────────────
Write-Host "════════════════════════════════════════════════════════"
Write-Host " STEP 3: Regenerate Prisma Client"
Write-Host "════════════════════════════════════════════════════════"
npx prisma generate --schema prisma/schema.prisma
if ($LASTEXITCODE -ne 0) {
  Write-Error "prisma generate failed."
}
Write-Host "Prisma Client regenerated. ✔"
Write-Host ""

# ── 4. TypeScript check ───────────────────────────────────────────────────────
Write-Host "════════════════════════════════════════════════════════"
Write-Host " STEP 4: TypeScript compilation check"
Write-Host "════════════════════════════════════════════════════════"
Push-Location (Join-Path $Root 'apps\api')
npm run lint
if ($LASTEXITCODE -ne 0) {
  Write-Error "TypeScript check failed."
}
Write-Host "TypeScript: clean. ✔"
Write-Host ""

# ── 5. Unit tests ─────────────────────────────────────────────────────────────
Write-Host "════════════════════════════════════════════════════════"
Write-Host " STEP 5: Unit tests"
Write-Host "════════════════════════════════════════════════════════"
npm test
if ($LASTEXITCODE -ne 0) {
  Write-Error "Unit tests failed."
}
Write-Host "Unit tests: passed. ✔"
Write-Host ""

# ── 6. Integration tests ──────────────────────────────────────────────────────
Write-Host "════════════════════════════════════════════════════════"
Write-Host " STEP 6: Integration tests (TEST_DATABASE_URL)"
Write-Host "════════════════════════════════════════════════════════"
# Apply migrations to test DB first
$Env:DATABASE_URL = $Env:TEST_DATABASE_URL
npx prisma migrate deploy --schema (Join-Path $Root 'prisma\schema.prisma')
if ($LASTEXITCODE -ne 0) {
  Write-Error "Migration deploy to test database failed."
}
$Env:DATABASE_URL = (Get-Content $envFile | Where-Object { $_ -match '^DATABASE_URL=' } | ForEach-Object { ($_ -split '=', 2)[1] })
npm run test:integration
if ($LASTEXITCODE -ne 0) {
  Write-Error "Integration tests failed."
}
Write-Host "Integration tests: passed. ✔"
Pop-Location

Write-Host ""
Write-Host "════════════════════════════════════════════════════════"
Write-Host " All steps completed successfully."
Write-Host "════════════════════════════════════════════════════════"
