# Registers the daily capital-area local DB ingest in Windows Task Scheduler for the current user (no admin needed).
#   powershell -ExecutionPolicy Bypass -File scripts\localdb-task-install.ps1
# Runs daily at 08:00; if the PC was off, it runs as soon as it is back on (StartWhenAvailable).
# Log: logs\localdb.log. Remove: Unregister-ScheduledTask -TaskName "BDS local DB ingest" -Confirm:$false
# ASCII only: Windows PowerShell 5.1 reads BOM-less script files as ANSI.
$script = Join-Path $PSScriptRoot "localdb-task.ps1"
$repo = Split-Path -Parent $PSScriptRoot
$action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`"" -WorkingDirectory $repo
$trigger = New-ScheduledTaskTrigger -Daily -At "08:00"
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit (New-TimeSpan -Hours 12) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "BDS local DB ingest" -Action $action -Trigger $trigger -Settings $settings -Force `
  -Description "BDS capital-area local DB: daily ingest + backfill resume. Log: logs\localdb.log" | Out-Null
Get-ScheduledTask -TaskName "BDS local DB ingest" | Select-Object TaskName, State | Format-Table -AutoSize
Write-Host "Registered. Run now: Start-ScheduledTask -TaskName 'BDS local DB ingest'"
