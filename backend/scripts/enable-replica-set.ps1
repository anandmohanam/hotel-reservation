<#
.SYNOPSIS
  Turns a locally installed MongoDB Windows service into a single-node replica set.

.DESCRIPTION
  The hotel API uses multi-document transactions (to prevent double-booking), and MongoDB
  only supports transactions on a replica set. A default MongoDB install runs standalone.

  This script:
    1. finds the service's mongod.cfg (from the service command line),
    2. backs it up and enables   replication: replSetName: rs0,
    3. restarts the service,
    4. initialises the replica set (rs.initiate) and waits until it is writable.

  Safe to run more than once. Run it from an *Administrator* PowerShell:

    powershell -ExecutionPolicy Bypass -File .\scripts\enable-replica-set.ps1
#>
#Requires -RunAsAdministrator
param(
  [string]$ServiceName = 'MongoDB',
  [string]$ReplSetName = 'rs0'
)
$ErrorActionPreference = 'Stop'

$svc = Get-CimInstance Win32_Service -Filter "Name='$ServiceName'"
if (-not $svc) { throw "Windows service '$ServiceName' not found. Is MongoDB installed as a service?" }
if ($svc.PathName -notmatch '--config\s+"?([^"]+\.cfg)"?') {
  throw "Could not find the --config file in the service command line: $($svc.PathName)"
}
$cfgPath = $Matches[1]
Write-Host "MongoDB config: $cfgPath"

$text = [IO.File]::ReadAllText($cfgPath)
if ($text -match '(?m)^replication:\s*$') {
  Write-Host 'Replication is already enabled in the config - skipping the edit.'
} else {
  $backup = "$cfgPath.bak-$(Get-Date -Format yyyyMMdd-HHmmss)"
  Copy-Item $cfgPath $backup
  Write-Host "Backup written to $backup"

  $block = "replication:`r`n  replSetName: $ReplSetName"
  $updated = [regex]::Replace($text, '(?m)^#replication:\s*$', $block)
  if ($updated -eq $text) { $updated = $text.TrimEnd() + "`r`n`r`n$block`r`n" }
  # mongod's YAML parser rejects a UTF-8 BOM, so write without one.
  [IO.File]::WriteAllText($cfgPath, $updated, (New-Object Text.UTF8Encoding $false))
  Write-Host "Enabled replication (replSetName: $ReplSetName)."

  Write-Host "Restarting service '$ServiceName'..."
  Restart-Service -Name $ServiceName
  (Get-Service -Name $ServiceName).WaitForStatus('Running', '00:00:30')
}

Write-Host 'Initialising the replica set...'
node (Join-Path $PSScriptRoot 'init-replica-set.js') $ReplSetName
if ($LASTEXITCODE -ne 0) { throw 'Replica set initialisation failed (see the message above).' }

Write-Host ''
Write-Host 'Done. Next steps (in the backend folder, a normal terminal is fine):' -ForegroundColor Green
Write-Host '  npm run seed     # creates the admin user, demo guest and room types'
Write-Host '  npm run dev      # starts the API'
