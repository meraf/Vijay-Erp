# Run as Administrator from the installation folder. Creates (or replaces) the nightly backup task.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
$node = (Get-Command node).Source
$action = New-ScheduledTaskAction -Execute $node -Argument "--env-file=`"$root\.env`" scripts\backup.mjs" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Daily -At '02:00'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable
Register-ScheduledTask -TaskName 'RebarBackup' -Action $action -Trigger $trigger -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
Write-Host 'RebarBackup runs every day at 02:00.'
