# Windows Task Scheduler entry point for the capital-area local DB (install: scripts\localdb-task-install.ps1).
#   1. starts Docker Desktop and the local Supabase if they are not running
#   2. daily ingest (last 3 months, new-high/drop events) - first, so the API daily quota is not used up by the backfill
#   3. backfill resume: trades from 2006-01 and rents from 2011-01, skipping (region, month) already done.
#      Each stops by itself when the API daily quota runs out and the next run continues. When all is done they do nothing.
# -BackfillOnly skips step 2 (first run on an empty DB: daily would judge new highs with no history yet).
# Output goes to logs\localdb.log (UTF-8).
# ASCII only: Windows PowerShell 5.1 reads BOM-less script files as ANSI.
param([switch]$BackfillOnly)
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8  # node prints UTF-8
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo
New-Item -ItemType Directory -Force (Join-Path $repo "logs") | Out-Null
$log = Join-Path $repo "logs\localdb.log"

function Log([string]$s) { $s | Out-File -Append -Encoding utf8 $log }
function Run([string[]]$npmArgs) {
  $ErrorActionPreference = "Continue"  # npm and the supabase CLI write notices to stderr
  Log "--- npm $($npmArgs -join ' ')  $(Get-Date -Format 'HH:mm:ss')"
  & npm.cmd @npmArgs 2>&1 | ForEach-Object { "$_" } | Out-File -Append -Encoding utf8 $log
  return $LASTEXITCODE
}

Log "=== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
$docker = "C:\Program Files\Docker\Docker\resources\bin\docker.exe"
function DockerUp { & $docker info --format '{{.ServerVersion}}' 2>$null | Out-Null; return $LASTEXITCODE -eq 0 }
if (-not (DockerUp)) {
  Log "starting Docker Desktop"
  Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe"
  for ($i = 0; $i -lt 60 -and -not (DockerUp); $i++) { Start-Sleep 5 }
  if (-not (DockerUp)) { Log "Docker engine did not start"; exit 1 }
}
$code = Run @("run", "localdb:start")
if ($code -ne 0) { Log "local Supabase failed: exit $code"; exit $code }

$to = Get-Date -Format "yyyyMM"
$failed = 0
$jobs = @(
    @("backfill", "--from", "200601", "--to", $to, "--kind", "trade", "--resume"),
    @("backfill", "--from", "201101", "--to", $to, "--kind", "rent", "--resume"))
if (-not $BackfillOnly) { $jobs = @(,@("daily")) + $jobs }
foreach ($a in $jobs) {
  $code = Run (@("run", "ingest:localdb", "--") + $a)
  if ($code -ne 0) { Log "exit $code (backfill stops here when the daily API quota is used up)"; $failed = $code }
}
Log "done $(Get-Date -Format 'HH:mm:ss')"
exit $failed
