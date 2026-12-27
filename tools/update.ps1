# One-click NJ-QA update with NO dialog: no file picker, no confirmation box, no progress window.
# The work is tools\update.mjs (verify every hash, back up, swap, setup, roll back). This script only starts it and tells the person how it went
# with a Windows toast (a click opens the hub at Settings, where the update card shows the same result). Started by:
#   NJ-QA.exe --update <file|folder>   and a file or folder dropped on NJ-QA.exe  (the exe passes -Yes: handing it the file is the consent)
#   «تحديث NJ-QA.cmd» / «Update NJ-QA.cmd»   (drop the file on it; double-clicked with no file it opens the hub's update card)
#   powershell -File tools\update.ps1 -Source <path> -Yes [-AllowDowngrade] [-Open]
# Without -Yes nothing is changed: the plan is printed. An older package also needs -AllowDowngrade (the hub card has its own button).
# Progress goes to LOCAL\update-status.json (the hub card and the update_status MCP tool read it). Windows PowerShell 5.1.
param([string]$Source = '', [switch]$Open, [switch]$Yes, [switch]$AllowDowngrade)
$ErrorActionPreference = 'Stop'
$HomeDir = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'roots.ps1'); $R = Get-NjqaRoots $HomeDir
$NP = Get-NjqaPaths $R; $Local = $NP.local; $Data = $NP.data
$Exe = Join-Path $HomeDir 'NJ-QA.exe'
$Tool = Join-Path $HomeDir 'tools\update.mjs'

# the person's language (Settings saves it in the data folder); Arabic unless they chose English
$Ar = $true; try { $Ar = ((Get-Content (Join-Path $Data 'settings.local.json') -Raw -Encoding UTF8 | ConvertFrom-Json).lang -ne 'en') } catch {}
function Both($m) { if ($Ar) { return $m[0] } else { return $m[1] } }   # [arabic, english] -> the person's language
function Say([string]$text, [bool]$ok = $true) {
  # a toast: no dialog to dismiss. A click opens the hub at Settings (the njqa: protocol setup registers).
  try { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'toast.ps1') -Title 'NJ-QA' -Message $text -Launch ($R.proto + ':go?h=%23%2Fsettings') } catch { Write-Output $text }
}

# no file named: open the hub where the update card chooses it (with the in-app picker)
if (-not $Source) {
  if (Test-Path $Exe) { Start-Process $Exe -ArgumentList '--update' }
  exit 0
}
$Source = $Source.Trim('"')

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Say (Both @('يحتاج التحديث إلى Node.js. شغّل setup.cmd مرة واحدة ثم حاول مرة أخرى.', 'The update needs Node.js. Run setup.cmd once, then try again.')) $false; exit 1 }

function Run-Node([string[]]$a) {
  $out = & $node @a 2>$null
  $line = ($out | Where-Object { $_ -match '^\{' } | Select-Object -Last 1)
  try { return $line | ConvertFrom-Json } catch { return $null }
}

# what is it?
$info = Run-Node @($Tool, 'inspect', $Source)
if (-not $info) { Say (Both @('تعذّر فحص ملف التحديث.', 'The update file could not be checked.')) $false; exit 1 }
if (-not $info.ok) { Say (Both $info.message) $false; exit 1 }
if ($info.cmp -eq 'older' -and -not $AllowDowngrade) {
  Say ((Both $info.message) + ' ' + (Both @('للرجوع إلى نسخة أقدم استعمل بطاقة «تحديث الأداة» في الإعدادات.', 'To go back to an older version use the «Update NJ-QA» card in Settings.'))) $false; exit 1
}
if ($info.cmp -eq 'same' -and ($info.changed + $info.added + $info.removed) -eq 0) {
  Say (Both @("أنت على الإصدار $($info.to) أصلاً، وكل ملفاته سليمة.", "You already have version $($info.to) and all its files are intact.")); exit 0
}
if (-not $Yes) {
  Write-Output (ConvertTo-Json @{ ok = $false; code = 'confirm_required'; from = $info.from; to = $info.to; cmp = $info.cmp; changed = $info.changed; added = $info.added; removed = $info.removed } -Compress)
  exit 3
}

# update (the hub, if open, shows the progress from update-status.json and offers «reload» when the files change)
$a = @($Tool, 'apply', $Source, '--yes', '--status', (Join-Path $Local 'update-status.json'), '--job', ('ps' + [DateTime]::Now.Ticks))
if ($AllowDowngrade) { $a += '--allow-downgrade' }
$res = Run-Node $a
if ($res -and $res.ok) {
  Say (Both $res.message)
} elseif ($res) { Say (Both $res.message) $false }
else { Say (Both @('توقّف التحديث دون نتيجة. السجل: ' + (Join-Path $Local 'logs\update.log'), 'The update stopped without a result. Log: ' + (Join-Path $Local 'logs\update.log'))) $false }

# reopen the hub when asked (a pending start), on the new files; a running hub keeps its window and shows «Update ready — reload»
if ($Open -and (Test-Path $Exe)) { Start-Process $Exe }
exit $(if ($res -and $res.ok) { 0 } else { 1 })
