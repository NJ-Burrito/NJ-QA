# The always-on toast watcher's per-user logon task (docs/NOTIFICATIONS.md section 10). setup.ps1 calls it; you can run it by hand:
#   powershell -File tools\notifier-task.ps1            register (or repair) the task and start it now
#   powershell -File tools\notifier-task.ps1 -Check     change nothing, say what a real run would do
#   powershell -File tools\notifier-task.ps1 -Remove    unregister the task and stop the notifier this tool started (add -Check for a dry run)
# One output line: <state><TAB><text>, state = ok | skip | warn | would. Idempotent. No admin needed: the task is the current user's, limited rights.
# The task = "<shortcut> notifier": triggers AT LOGON and EVERY 5 MINUTES (a notifier that ended, by a crash or after an update, is back within 5),
# action = wscript //B notifier.vbs <node> <cli.mjs> (hidden, waits), one instance, no time limit, runs on battery, restarts 3 times on failure.
param([switch]$Check, [switch]$Remove, [string]$Node = '')
$ErrorActionPreference = 'Stop'
$HomeDir = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'roots.ps1'); $R = Get-NjqaRoots $HomeDir
$TaskName = $R.shortcut + ' notifier'
$vbs = Join-Path $PSScriptRoot 'notifier.vbs'; $cli = Join-Path $HomeDir 'mcp\cli.mjs'
function Say([string]$state, [string]$text) { Write-Output ($state + "`t" + $text) }
$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue

# the notifier this tool started: LOCAL\notifier.lock holds its pid; only a process whose command line is `... cli.mjs notifier` of THIS copy is stopped
function Stop-Notifier {
  $lock = Join-Path (Get-NjqaPaths $R).local 'notifier.lock'
  if (-not (Test-Path -LiteralPath $lock)) { return $false }
  try { $procId = [int](([IO.File]::ReadAllText($lock) | ConvertFrom-Json).pid) } catch { return $false }
  $p = Get-CimInstance Win32_Process -Filter "ProcessId=$procId" -ErrorAction SilentlyContinue
  if (-not $p -or $p.CommandLine -notlike '*cli.mjs*notifier*' -or $p.CommandLine -notlike "*$HomeDir*") { return $false }
  Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
  return $true
}

if ($Remove) {
  if (-not $existing) { Say 'skip' ("task '" + $TaskName + "' not registered"); exit 0 }
  if ($Check) { Say 'would' ("remove the logon task '" + $TaskName + "' and stop its notifier"); exit 0 }
  try { Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue } catch {}
  [void](Stop-Notifier)
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
  Say 'ok' ("task '" + $TaskName + "' removed")
  exit 0
}

if (-not $Node) { $c = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { $Node = $c.Source } }
if (-not $Node -or -not [IO.Path]::IsPathRooted($Node)) { Say 'warn' 'node.exe not found: the always-on notifier is not registered (toasts then work only while NJ-QA is open)'; exit 0 }
if (-not (Test-Path -LiteralPath $vbs) -or -not (Test-Path -LiteralPath $cli)) { Say 'warn' 'tools\notifier.vbs or mcp\cli.mjs missing: notifier not registered'; exit 0 }

$argText = '//B //Nologo "' + $vbs + '" "' + $Node + '" "' + $cli + '"'
$ok = $false
if ($existing) {
  $a = $existing.Actions | Select-Object -First 1
  $ok = ($a.Execute -eq 'wscript.exe') -and ($a.Arguments -eq $argText) -and (@($existing.Triggers).Count -eq 2) -and ($existing.State -ne 'Disabled')
}
if ($ok) {
  if (-not $Check -and $existing.State -ne 'Running') { try { Start-ScheduledTask -TaskName $TaskName } catch {} }
  Say 'skip' ("logon task '" + $TaskName + "' already registered (" + $existing.State + ")"); exit 0
}
if ($Check) { Say 'would' ("register the logon task '" + $TaskName + "' (at logon + every 5 min, hidden): node mcp\cli.mjs notifier, so toasts and sounds arrive with the NJ-QA window closed"); exit 0 }

$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$act = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument $argText -WorkingDirectory $HomeDir
$logon = New-ScheduledTaskTrigger -AtLogOn -User $user
$every = New-ScheduledTaskTrigger -Once -At ((Get-Date).Date.AddMinutes(1)) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration ([TimeSpan]::FromDays(3650))
$set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
$pri = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
try {
  [void](Register-ScheduledTask -TaskName $TaskName -Action $act -Trigger @($logon, $every) -Settings $set -Principal $pri -Description 'NJ-QA: raises the Windows toasts and sounds with the app window closed (mcp/lib/notifier.mjs). Registered and removed by setup.' -Force)
  try { Start-ScheduledTask -TaskName $TaskName } catch {}
  Say 'ok' ("logon task '" + $TaskName + "' registered (at logon + every 5 min, hidden) and started")
} catch { Say 'warn' ("could not register the logon task: " + $_.Exception.Message + ". Toasts then work only while NJ-QA is open (launch starts the notifier too).") }
