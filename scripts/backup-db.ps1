param(
  [string]$PgBin = "C:\Program Files\PostgreSQL\17\bin",
  [string]$DatabaseUrl = "postgresql://agritrade@127.0.0.1:5433/agritrade",
  [string]$BackupDir = "$PSScriptRoot\..\backups"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$outFile = Join-Path $BackupDir "agritrade-$timestamp.dump"

& "$PgBin\pg_dump.exe" --format=custom --file="$outFile" "$DatabaseUrl"
if ($LASTEXITCODE -ne 0) {
  throw "pg_dump failed with exit code $LASTEXITCODE"
}

# Prune backups older than 30 days
Get-ChildItem $BackupDir -Filter "agritrade-*.dump" |
  Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } |
  Remove-Item -Force

Write-Host "Backup completed: $outFile"
