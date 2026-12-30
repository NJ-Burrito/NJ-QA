# NJ-QA setup. Idempotent: every step checks first and prints one line (OK / already / action needed).
#   setup.cmd              install what is missing
#   setup.cmd /check       change nothing, say what a real run would do
#   setup.cmd /uninstall   send what setup added to the Recycle Bin (data folders stay)
#   setup.cmd /purge       with /uninstall: also recycle the local cache and your runs, decisions and saved credentials
#   setup.ps1 /quiet       after an update (toolsPdate.mjs): no dependency installs or unblock; exit 1 when a step the new version needs failed
# Windows PowerShell 5.1 compatible. Never writes a credential value to the console or the log.
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# options: /check, -check and --check are the same; an unknown option stops here, so a mistyped dry run never installs anything
$args = @($args | ForEach-Object { ([string]$_ -replace '^(--?|/)', '/').ToLowerInvariant() })
$unknown = @($args | Where-Object { @('/check', '/uninstall', '/purge', '/quiet', '/?', '/help') -notcontains $_ })
if ($unknown.Count) { Write-Host ('Unknown option(s): ' + ($unknown -join ' ') + '. Use /check (change nothing), /quiet, /uninstall, /purge or /help. Nothing was changed.'); exit 2 }
$Check     = $args -contains '/check'
$Uninstall = $args -contains '/uninstall'
$Purge     = $args -contains '/purge'
$Quiet     = $args -contains '/quiet'
if ($args -contains '/?' -or $args -contains '/help') { Get-Content $PSCommandPath -TotalCount 7 | Select-Object -Skip 1; exit 0 }

$HomeDir = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'roots.ps1'); $R = Get-NjqaRoots $HomeDir
$UserDir = $env:USERPROFILE
$NP = Get-NjqaPaths $R; $Local = $NP.local; $Data = $NP.data
$Claude  = Join-Path $UserDir '.claude'
$Version = '0.0.0'; try { $Version = (Get-Content (Join-Path $HomeDir 'VERSION') -TotalCount 1).Trim() } catch {}

$IcoOk = [char]::ConvertFromUtf32(0x2705); $IcoSkip = [char]::ConvertFromUtf32(0x23ED) + [char]::ConvertFromUtf32(0xFE0F); $IcoWarn = [char]::ConvertFromUtf32(0x26A0) + [char]::ConvertFromUtf32(0xFE0F)
$Rows = New-Object System.Collections.ArrayList
$LogFile = Join-Path $Local 'logs\setup.log'

function Log([string]$m) {
  if ($Check -or $Uninstall) { return }
  try { New-Item -ItemType Directory -Force (Split-Path $LogFile) | Out-Null; Add-Content -Path $LogFile -Value ("{0} {1}" -f (Get-Date -Format s), $m) -Encoding UTF8 } catch {}
}
function Row([string]$state, [string]$step, [string]$text) {
  $icon = switch ($state) { 'ok' { $IcoOk } 'skip' { $IcoSkip } 'would' { [char]::ConvertFromUtf32(0x1F539) } default { $IcoWarn } }
  Write-Host ("{0} {1,-22} {2}" -f $icon, $step, $text)
  [void]$Rows.Add([pscustomobject]@{ State = $state; Step = $step; Text = $text })
  Log "$state | $step | $text"
}
function Would([string]$step, [string]$text) { Row 'would' $step ("would: " + $text) }

function Refresh-Path {
  $m = [Environment]::GetEnvironmentVariable('Path', 'Machine'); $u = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = (@($m, $u) | Where-Object { $_ }) -join ';'
}
function Same-Path([string]$a, [string]$b) {
  if (-not $a -or -not $b) { return $false }
  return ($a.TrimEnd('\').ToLowerInvariant() -eq $b.TrimEnd('\').ToLowerInvariant())
}
# A team install below 2.0.62 has an updater that does not know the editions. This file is the first of the public edition's code it runs, after the swap: a failure here makes it put every
# file back. The updater's own backup.json says what it removed; engine/services/ exists in the team edition only.
if ($Quiet) {
  $last = @(if (Test-Path (Join-Path $Local 'backups')) { Get-ChildItem (Join-Path $Local 'backups') -Directory }) | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'backup.json') } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  $mixed = Test-Path -LiteralPath (Join-Path $HomeDir 'skills\nj-jira\SKILL.md')   # a copy merged by hand: the team's files are still here
  if ($last) {
    $bk = [IO.File]::ReadAllText((Join-Path $last.FullName 'backup.json')) | ConvertFrom-Json
    if ((Same-Path $bk.home $HomeDir) -and $bk.to -eq $Version -and ($mixed -or @($bk.removed -like 'engine/services/*').Count)) {
      Write-Host 'QUIET-FAIL edition: this is the public edition and this install is the team edition; its files are put back. Ask the owner for the team package.'
      exit 1
    }
  }
}
function Fwd([string]$p) { return $p.Replace('\', '/') }
function Recycle([string]$p) {
  Add-Type -AssemblyName Microsoft.VisualBasic
  $fs = [Microsoft.VisualBasic.FileIO.FileSystem]
  if (Test-Path -LiteralPath $p -PathType Container) { $fs::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin') }
  elseif (Test-Path -LiteralPath $p) { $fs::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin') }
}
function Run-Quiet([string]$exe, [string[]]$a) {
  try { $o = (& $exe @a 2>&1 | Out-String).Trim(); $script:LastCode = $LASTEXITCODE; return $o } catch { $script:LastCode = 1; return '' }
}
function Find-Claude {
  $c = Get-Command claude -ErrorAction SilentlyContinue
  if ($c) { return $c.Source }
  $ext = Get-ChildItem (Join-Path $UserDir '.vscode\extensions') -Directory -Filter 'anthropic.claude-code-*' -ErrorAction SilentlyContinue | Sort-Object Name -Descending
  foreach ($d in $ext) {
    $x = Get-ChildItem $d.FullName -Recurse -Filter 'claude.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($x) { return $x.FullName }
  }
  return $null
}
function Find-Chrome {
  foreach ($k in 'HKLM:', 'HKCU:') {
    $p = (Get-ItemProperty "$k\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" -ErrorAction SilentlyContinue).'(default)'
    if ($p -and (Test-Path $p)) { return $p }
  }
  foreach ($b in $env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA) {
    if (-not $b) { continue }
    $p = Join-Path $b 'Google\Chrome\Application\chrome.exe'; if (Test-Path $p) { return $p }
  }
  return $null
}
function Find-Python {
  foreach ($c in @(@('py', '-3'), @('python'))) {
    $cmd = Get-Command $c[0] -ErrorAction SilentlyContinue
    if (-not $cmd) { continue }
    $a = @(); if ($c.Count -gt 1) { $a = $c[1..($c.Count - 1)] }
    $o = Run-Quiet $cmd.Source ($a + '--version')
    if ($o -match 'Python (\d+)\.(\d+)') {
      $ver = [pscustomobject]@{ Major = [int]$Matches[1]; Minor = [int]$Matches[2]; Ver = "$($Matches[1]).$($Matches[2])"; Exe = $null }
      $exe = (Run-Quiet $cmd.Source ($a + @('-c', 'import sys; print(sys.executable)'))).Trim()   # a `py -3` launcher is asked for the real interpreter
      if ($exe -and [IO.Path]::IsPathRooted($exe) -and (Test-Path -LiteralPath $exe)) { $ver.Exe = $exe }
      return $ver
    }
  }
  return $null
}
function Sha256([string]$f) { $h = [Security.Cryptography.SHA256]::Create(); $s = [IO.File]::OpenRead($f); try { return [BitConverter]::ToString($h.ComputeHash($s)).Replace('-', '') } finally { $s.Dispose(); $h.Dispose() } }   # Get-FileHash fails in 5.1 started from pwsh 7 (inherited PSModulePath)
function Same-Tree([string]$a, [string]$b) {
  function Tree-Hashes($d) { Get-ChildItem $d -Recurse -File -Force | Where-Object { $_.Name -ne '.njqa-owned' } | ForEach-Object { $_.FullName.Substring($d.Length).ToLowerInvariant() + ':' + (Sha256 $_.FullName) } | Sort-Object }
  $x = @(Tree-Hashes $a); $y = @(Tree-Hashes $b)
  return (($x -join "`n") -eq ($y -join "`n"))
}

# What `{{NJQA_PYTHON}}` becomes inside an agent's frontmatter (a YAML double-quoted string): the absolute interpreter path, forward slashes. A path with a space is
# shortened (8.3) so the command needs no quotes in bash or PowerShell; if it still has a space the path is quoted (escaped for YAML).
function Get-PyHookCmd([string]$exe) {
  if (-not $exe) { return $null }
  $q = $exe
  if ($q.Contains(' ')) { try { $q = (New-Object -ComObject Scripting.FileSystemObject).GetFile($exe).ShortPath } catch { $q = $exe } }
  $q = Fwd $q
  if ($q.Contains(' ')) { return ([string][char]92 + [char]34 + $q + [char]92 + [char]34) }
  return $q
}
$script:PyHook = $null
$TextExt = '.md', '.txt', '.json', '.py', '.js', '.mjs', '.ts', '.ps1', '.cmd', '.html', '.css', '.yml', '.yaml', '.sh', '.toml'
function Render-Text([string]$s) {
  $s = $s.Replace('{{NJQA_HOME}}', (Fwd $HomeDir)).Replace('{{NJQA_DATA}}', (Fwd $Data)).Replace('{{HOME}}', (Fwd $UserDir))
  if ($script:PyHook) { $s = $s.Replace('{{NJQA_PYTHON}}', $script:PyHook) }
  if ($R.id -ne 'njqa') {   # another product line (dev 2.0): its own agent types, skill name and MCP tools, so 1.0's installed copies stay untouched
    $s = [regex]::Replace($s, '\bnj-qa-(leader|tester|harvester|scavenger|batch-monitor|data|judge|regression|scribe|security|automator)\b', ($R.agentPrefix + '-$1'))
    $s = $s.Replace('mcp__njqa__', ('mcp__' + $R.id + '__'))
    $s = [regex]::Replace($s, '(?m)^name:\s*nj-qa\s*$', ('name: ' + $R.skill))
  }
  return $s
}
function Render-Tree([string]$src, [string]$dst) {
  New-Item -ItemType Directory -Force $dst | Out-Null
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  foreach ($f in Get-ChildItem $src -Recurse -File -Force) {
    if ($f.FullName -match '\\(__pycache__|node_modules)\\') { continue }
    $rel = $f.FullName.Substring($src.Length).TrimStart('\')
    $to = Join-Path $dst $rel
    New-Item -ItemType Directory -Force (Split-Path $to) | Out-Null
    if ($TextExt -contains $f.Extension.ToLowerInvariant()) { [IO.File]::WriteAllText($to, (Render-Text ([IO.File]::ReadAllText($f.FullName, $utf8))), $utf8) }
    else { Copy-Item $f.FullName $to -Force }
  }
}

# ------------------------------------------------------------------ uninstall
if ($Uninstall) {
  Write-Host "NJ-QA uninstall$(if ($Check) { ' (check only)' })`n"
  $cl = Find-Claude
  if ($cl) { if ($Check) { Would 'mcp' "claude mcp remove $($R.id) -s user" } else { Run-Quiet $cl @('mcp', 'remove', $R.id, '-s', 'user') | Out-Null; Row 'ok' 'mcp' "$($R.id) removed from Claude Code (user scope)" } }
  else { Row 'warn' 'mcp' 'claude CLI not found; remove the server by hand: claude mcp remove ' + $R.id + ' -s user' }
  $targets = @()
  $targets += [Environment]::GetFolderPath('Desktop') + '\' + $R.shortcut + '.lnk'
  $targets += (Join-Path $env:APPDATA ('Microsoft\Windows\Start Menu\Programs\' + $R.shortcut + '.lnk'))
  $targets += (Join-Path $HomeDir 'NJ-QA.exe')
  foreach ($f in Get-ChildItem $HomeDir -Filter '*NJ-QA-data.lnk' -ErrorAction SilentlyContinue) { $targets += $f.FullName }   # the data-folder shortcut first-run made
  # a dev line installs only its own skill (step 5 skips the shared ones: «the installed release keeps it»), so it removes only that one;
  # shared skill names carry the release's marker and are never the dev line's to recycle
  foreach ($d in Get-ChildItem (Join-Path $Claude 'skills') -Directory -ErrorAction SilentlyContinue) { if (($R.id -eq 'njqa' -or $d.Name -eq $R.skill) -and (Test-Path (Join-Path $d.FullName '.njqa-owned'))) { $targets += $d.FullName } }
  foreach ($f in Get-ChildItem (Join-Path $Claude 'agents') -Filter ($R.agentPrefix + '-*.md') -ErrorAction SilentlyContinue) { if ((Get-Content $f.FullName -Tail 1) -match 'njqa-owned') { $targets += $f.FullName } }
  # folder icons: only desktop.ini files NJ-QA wrote (they carry Owner=njqa), in every folder (first run icons them all), then the folder's read-only flag
  $iconDirs = @(Get-Item $HomeDir) + @(Get-ChildItem $HomeDir -Directory -Recurse -Force -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '\\(node_modules|\.git)(\\|$)' })
  $iconsRemoved = 0
  foreach ($d in $iconDirs) {
    $ini = Join-Path $d.FullName 'desktop.ini'
    if (-not (Test-Path -LiteralPath $ini) -or -not ((Get-Content -LiteralPath $ini -Raw -Force) -match 'Owner=njqa')) { continue }
    if ($Check) { Would 'folder icon' $d.FullName; continue }
    $f = Get-Item -LiteralPath $ini -Force; $f.Attributes = 'Archive'; Recycle $ini
    $d.Attributes = $d.Attributes -band (-bnot [IO.FileAttributes]::ReadOnly)
    $iconsRemoved++
  }
  if ($iconsRemoved) { Row 'ok' 'folder icons' "removed: $iconsRemoved desktop.ini" }
  foreach ($t in $targets) {
    if (-not (Test-Path -LiteralPath $t)) { continue }
    if ($Check) { Would 'recycle' $t } else { Recycle $t; Row 'ok' 'recycle' $t }
  }
  # the always-on notifier: its logon task and the notifier process this copy started
  $ntk = Join-Path $PSScriptRoot 'notifier-task.ps1'
  if (Test-Path $ntk) {
    $o = (& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $ntk -Remove @($(if ($Check) { '-Check' })) 2>&1 | Out-String).Trim().Split("`n") | Select-Object -Last 1
    $p = $o -split "`t", 2
    if ($p.Count -eq 2 -and @('ok', 'skip', 'warn', 'would') -contains $p[0].Trim()) { Row $p[0].Trim() 'notifier task' $p[1].Trim() }
  }
  # the njqa: protocol (a toast click opens the hub at its target), only when it points at this copy
  $proto = 'HKCU:\Software\Classes\' + $R.proto
  if ((Test-Path $proto) -and ((Get-ItemProperty "$proto\shell\open\command" -ErrorAction SilentlyContinue).'(default)' -like "*$HomeDir*")) {
    if ($Check) { Would 'protocol' ('remove ' + $R.proto + ': (HKCU\Software\Classes\' + $R.proto + ')') } else { Remove-Item $proto -Recurse -Force; Row 'ok' 'protocol' ($R.proto + ': removed') }
  }
  foreach ($n in 'NJQA_HOME') {
    $cur = [Environment]::GetEnvironmentVariable($n, 'User')
    if ($cur -and ($cur.StartsWith($HomeDir, [StringComparison]::OrdinalIgnoreCase))) {
      if ($Check) { Would 'env' "remove $n" } else { [Environment]::SetEnvironmentVariable($n, $null, 'User'); Row 'ok' 'env' "$n removed" }
    }
  }
  if ($Purge) {
    $more = @($Local, (Join-Path $Data 'decisions'), (Join-Path $Data 'runs'), (Join-Path $Data 'credentials\local.json'))
    foreach ($t in $more) { if (Test-Path -LiteralPath $t) { if ($Check) { Would 'purge' $t } else { Recycle $t; Row 'ok' 'purge' $t } } }
  } else { Row 'skip' 'data' "kept: $Local and $Data (use /purge to recycle them)" }
  exit 0
}

# ------------------------------------------------------------------ install
Write-Host "NJ-QA setup $Version$(if ($Check) { ' (check only: nothing is changed)' })"
Write-Host "folder: $HomeDir`n"
Refresh-Path

# 1. Mark of the Web from a downloaded zip (an update writes bytes only, so /quiet has nothing to unblock)
if ($Quiet) { Row 'skip' 'unblock' 'not needed after an update' }
elseif ($Check) { Row 'skip' 'unblock' 'not touched in check mode' }
else { Get-ChildItem $HomeDir -Recurse -File -Force -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue; Row 'skip' 'unblock' 'files unblocked (Mark of the Web)' }   # -Force: desktop.ini is hidden+system; a desktop.ini that keeps its Zone.Identifier stream is ignored by Explorer, so the folder icons never appeared after unpacking a downloaded zip

# 2. Dependencies, only what is missing or too old
$winget = Get-Command winget -ErrorAction SilentlyContinue
function Ensure-Dep([string]$name, [string]$have, [string]$id, [string]$url) {
  if ($have) { Row 'skip' $name "already ($have)"; return }
  if ($Quiet) { Row 'warn' $name "missing: run setup.cmd once to install it"; return }
  if ($Check) { Would $name "winget install $id"; return }
  if (-not $winget) { Row 'warn' $name "winget not found: install it by hand from $url, then run setup again"; return }
  & winget install -e --id $id --silent --accept-package-agreements --accept-source-agreements 2>&1 | ForEach-Object { Log ("winget: " + $_) }
  Refresh-Path
  Row 'ok' $name "installed ($id)"
}
$nodeV = ''; $o = Run-Quiet 'node' @('-v'); if ($o -match '^v(\d+)\.' -and [int]$Matches[1] -ge 20) { $nodeV = $o }
Ensure-Dep 'Node.js (>= 20)' $nodeV 'OpenJS.NodeJS.LTS' 'https://nodejs.org'
$py = Find-Python; $pyV = ''; if ($py -and ($py.Major -gt 3 -or ($py.Major -eq 3 -and $py.Minor -ge 11))) { $pyV = $py.Ver }
Ensure-Dep 'Python (>= 3.11)' $pyV 'Python.Python.3.12' 'https://www.python.org/downloads/'
$uvV = ''; $o = Run-Quiet 'uv' @('--version'); if ($o -match 'uv (\S+)') { $uvV = $Matches[1] }
Ensure-Dep 'uv' $uvV 'astral-sh.uv' 'https://docs.astral.sh/uv/'
$chrome = Find-Chrome
Ensure-Dep 'Google Chrome' $(if ($chrome) { 'found' } else { '' }) 'Google.Chrome' 'https://www.google.com/chrome/'
$pdfV = ''; if (Get-Command pdftotext -ErrorAction SilentlyContinue) { $pdfV = 'pdftotext on PATH' }
Ensure-Dep 'Poppler (pdftotext)' $pdfV 'oschwartz10612.Poppler' 'https://github.com/oschwartz10612/poppler-windows'
$claudeExe = Find-Claude
if ($claudeExe) { Row 'skip' 'Claude Code' 'already' }
elseif ($Check -or $Quiet) { Row 'warn' 'Claude Code' 'not found: run setup.cmd once to install it' }
elseif (Get-Command npm -ErrorAction SilentlyContinue) { & npm i -g '@anthropic-ai/claude-code' 2>&1 | ForEach-Object { Log ("npm: " + $_) }; Refresh-Path; $claudeExe = Find-Claude; Row $(if ($claudeExe) { 'ok' } else { 'warn' }) 'Claude Code' $(if ($claudeExe) { 'installed' } else { 'install failed: run  npm i -g @anthropic-ai/claude-code' }) }
else { Row 'warn' 'Claude Code' 'needs Node.js first; then run  npm i -g @anthropic-ai/claude-code' }

# 3. Engine packages and Playwright Chrome
$engine = Join-Path $HomeDir 'engine'
$stateFile = Join-Path $Local '.setup-state.json'
$state = @{}; if (Test-Path $stateFile) { try { $j = Get-Content $stateFile -Raw | ConvertFrom-Json; $j.PSObject.Properties | ForEach-Object { $state[$_.Name] = $_.Value } } catch {} }
$lock = Join-Path $engine 'package-lock.json'
if (-not (Test-Path $lock)) { Row 'warn' 'engine packages' 'engine\package-lock.json is missing (re-extract the folder)' }
else {
  # the files decide, not a stamp: an emptied node_modules passed for installed (2026-12-30)
  $ep = Join-Path $PSScriptRoot 'engine-packages.mjs'
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Row 'warn' 'engine packages' 'Node.js not found: install it, then run setup again' }
  else {
    $rr = Run-Quiet 'node' @($ep, 'check'); $code = $script:LastCode
    if ($code -eq 0) { Row 'skip' 'engine packages' 'already (every package checked)' }
    elseif ($Check) { Would 'engine packages' 'install the packages in engine\' }
    else {
      Log "engine packages: $rr"
      $rr = Run-Quiet 'node' @($ep, 'install'); $code = $script:LastCode; Log "engine packages: $rr"
      if ($code -eq 0) { Row 'ok' 'engine packages' 'installed and checked' } else { Row 'warn' 'engine packages' "could not be installed (internet, or antivirus holding files): run setup.cmd again. Log: $LogFile" }
    }
  }
}
$pwOk = [bool](Find-Chrome)
if ($pwOk) { Row 'skip' 'Playwright Chrome' 'Google Chrome present, no download needed' }
elseif ($Check -or $Quiet) { Row 'warn' 'Playwright Chrome' 'not installed: run setup.cmd once' }
elseif (Test-Path (Join-Path $engine 'node_modules')) { Push-Location $engine; & npx playwright install chrome 2>&1 | ForEach-Object { Log ("pw: " + $_) }; Pop-Location; Row 'ok' 'Playwright Chrome' 'installed' }
else { Row 'warn' 'Playwright Chrome' 'engine packages first, then run setup again' }

# 4. Data folders and user environment variables
foreach ($d in $Local, (Join-Path $Local 'logs'), (Join-Path $Local 'live'), $Data, (Join-Path $Data 'credentials')) {
  if (-not (Test-Path $d)) { if ($Check) { Would 'folder' $d } else { New-Item -ItemType Directory -Force $d | Out-Null; Row 'ok' 'folder' $d } }
}
$marker = Join-Path $Data '.njqa-data'
if (-not (Test-Path $marker)) { if ($Check) { Would 'data marker' $marker } else { [IO.File]::WriteAllText($marker, "NJ-QA data folder`r`n"); Row 'ok' 'data marker' '.njqa-data written' } }
else { Row 'skip' 'data folder' $Data }
$envWant = [ordered]@{ NJQA_HOME = $HomeDir }
if ($env:NJQA_LOCAL) { $envWant['NJQA_LOCAL'] = $env:NJQA_LOCAL }
if ($env:NJQA_DATA) { $envWant['NJQA_DATA'] = $env:NJQA_DATA }
if ($R.channel -eq 'dev') { Row 'skip' 'env' ('dev line (' + $R.id + '): user variables are left to the installed release; paths come from roots.json'); $envWant = [ordered]@{} }
foreach ($k in $envWant.Keys) {
  $cur = [Environment]::GetEnvironmentVariable($k, 'User')
  if (Same-Path $cur $envWant[$k]) { Row 'skip' "env $k" 'already' }
  elseif ($Check) { Would "env $k" "set to $($envWant[$k])" }
  else { [Environment]::SetEnvironmentVariable($k, $envWant[$k], 'User'); Set-Item "env:$k" $envWant[$k]; Row 'ok' "env $k" $(if ($cur) { 're-pointed' } else { 'set' }) }
}

# 5. Skills and agents into ~/.claude, placeholders filled; only copies setup owns are ever replaced
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('njqa-' + [Guid]::NewGuid().ToString('N'))
foreach ($s in Get-ChildItem (Join-Path $HomeDir 'skills') -Directory -ErrorAction SilentlyContinue) {
  if ($R.id -ne 'njqa' -and $s.Name -ne 'nj-qa') { Row 'skip' "skill $($s.Name)" 'dev line: the installed release keeps it'; continue }
  $skillName = if ($s.Name -eq 'nj-qa') { $R.skill } else { $s.Name }
  $target = Join-Path $Claude "skills\$skillName"
  $owned = Test-Path (Join-Path $target '.njqa-owned')
  if ((Test-Path $target) -and -not $owned) { Row 'skip' "skill $($s.Name)" 'kept existing (not installed by NJ-QA setup)'; continue }
  $stage = Join-Path $tmp $s.Name
  Render-Tree $s.FullName $stage
  if ($owned -and (Same-Tree $stage $target)) { Row 'skip' "skill $($s.Name)" 'already up to date'; continue }
  if ($Check) { Would "skill $($s.Name)" "copy to $target"; continue }
  if (Test-Path $target) { Recycle $target }
  New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
  Copy-Item $stage $target -Recurse -Force
  [IO.File]::WriteAllText((Join-Path $target '.njqa-owned'), "installed by NJ-QA setup`r`n")
  Row 'ok' "skill $($s.Name)" 'installed'
}
$utf8 = New-Object System.Text.UTF8Encoding($false)
# the guard hook is how an agent is held to the rules: an agent that carries one is not installed without an interpreter to run it (it would run unguarded)
$pyFound = Find-Python
if ($pyFound -and $pyFound.Exe) { $script:PyHook = Get-PyHookCmd $pyFound.Exe }
$agentFiles = @(Get-ChildItem (Join-Path $HomeDir 'agents') -Filter '*.md' -ErrorAction SilentlyContinue)
if (-not $script:PyHook -and @($agentFiles | Where-Object { [IO.File]::ReadAllText($_.FullName, $utf8) -match '\{\{NJQA_PYTHON\}\}' }).Count) { Row 'warn' 'agents' 'no Python interpreter found: agents with a guard hook NOT installed. Install Python 3.11+ and run setup again'; $agentFiles = @($agentFiles | Where-Object { [IO.File]::ReadAllText($_.FullName, $utf8) -notmatch '\{\{NJQA_PYTHON\}\}' }) }
foreach ($a in $agentFiles) {
  $aName = [regex]::Replace($a.Name, '^nj-qa-', ($R.agentPrefix + '-'))
  $target = Join-Path $Claude "agents\$aName"
  $text = (Render-Text ([IO.File]::ReadAllText($a.FullName, $utf8))).TrimEnd() + "`r`n<!-- njqa-owned -->`r`n"
  if (Test-Path $target) {
    $cur = [IO.File]::ReadAllText($target, $utf8)
    $older = $cur -match ('(?m)^name:\s*' + [regex]::Escape([IO.Path]::GetFileNameWithoutExtension($aName)) + '\s*$')   # an earlier copy of this same NJ-QA role (this folder is canonical)
    if ($cur -notmatch 'njqa-owned' -and -not $older) { Row 'skip' "agent $([IO.Path]::GetFileNameWithoutExtension($aName))" 'kept existing (not installed by NJ-QA setup)'; continue }
    if ($cur.Replace("`r`n", "`n") -eq $text.Replace("`r`n", "`n")) { Row 'skip' "agent $([IO.Path]::GetFileNameWithoutExtension($aName))" 'already up to date'; continue }
  }
  if ($Check) { Would "agent $([IO.Path]::GetFileNameWithoutExtension($aName))" "write $target"; continue }
  $replaced = (Test-Path $target) -and ([IO.File]::ReadAllText($target, $utf8) -notmatch 'njqa-owned')
  if ($replaced) { Recycle $target }
  New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
  [IO.File]::WriteAllText($target, $text, $utf8)
  Row 'ok' "agent $([IO.Path]::GetFileNameWithoutExtension($aName))" $(if ($replaced) { 'installed (an older copy went to the Recycle Bin)' } else { 'installed' })
}
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }

# 6. MCP server for Claude Code (user scope)
$server = Join-Path $HomeDir 'mcp\server.mjs'
$nodeCmd = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$nodeExe = if ($nodeCmd -and [IO.Path]::IsPathRooted($nodeCmd.Source)) { $nodeCmd.Source } else { $null }
if (-not $nodeExe) { Row 'warn' 'node path' 'node.exe not found: the MCP server is registered with a bare `node` until Node.js is installed and setup runs again' }
$nodeRun = if ($nodeExe) { $nodeExe } else { 'node' }   # the later node steps run this: the resolved path when there is one
$mcpJson = '{"type":"stdio","command":"' + $(if ($nodeExe) { $nodeExe.Replace('\', '\\') } else { 'node' }) + '","args":["' + $server.Replace('\', '\\') + '"]}'
$cj = Join-Path $UserDir '.claude.json'
# text test on purpose: Windows PowerShell 5.1 ConvertFrom-Json chokes on ~/.claude.json (keys that differ only by case)
function Test-McpRegistered { if (-not (Test-Path $cj)) { return $false }; $t = [IO.File]::ReadAllText($cj); return ($t.Contains('"' + $R.id + '"') -and $t.Contains($server.Replace('\', '\\')) -and ((-not $nodeExe) -or $t.Contains('"command": "' + $nodeExe.Replace('\', '\\') + '"') -or $t.Contains('"command":"' + $nodeExe.Replace('\', '\\') + '"'))) }
$registered = Test-McpRegistered
if ($registered) { Row 'skip' ('MCP ' + $R.id) 'already registered (user scope)' }
elseif ($Check) { Would ('MCP ' + $R.id) ('claude mcp add-json ' + $R.id + ' ... -s user') }
elseif (-not $claudeExe) { Row 'warn' ('MCP ' + $R.id) ("claude CLI not found. After installing it run:  claude mcp add-json $($R.id) '" + $mcpJson + "' -s user") }
else {
  Run-Quiet $claudeExe @('mcp', 'remove', $R.id, '-s', 'user') | Out-Null
  $arg = $mcpJson.Replace('"', '\"')   # Windows PowerShell 5.1 drops inner quotes of native arguments
  $rr = Run-Quiet $claudeExe @('mcp', 'add-json', $R.id, $arg, '-s', 'user')
  Log "mcp add-json: $rr"
  $reg = Test-McpRegistered
  Row $(if ($reg) { 'ok' } else { 'warn' }) ('MCP ' + $R.id) $(if ($reg) { 'registered (user scope)' } else { "registration not confirmed; run:  claude mcp add-json $($R.id) '$mcpJson' -s user" })
}

# 7. Compile NJ-QA.exe on this machine
$exe = Join-Path $HomeDir 'NJ-QA.exe'; $cs = Join-Path $HomeDir 'launcher\NJQA.cs'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$icoFile = Join-Path $HomeDir 'brand\logo\nj-qa.ico'
# fresh = this very exe was built from exactly this source and icon (hashes, not times: an update can bring files older than the exe).
# exeBuilt replaces exeSrc, which was also stamped when the compile had failed because NJ-QA was open, so the old exe stayed for good (2026-12-30)
$exeSrc = (Sha256 $cs) + $(if (Test-Path $icoFile) { Sha256 $icoFile } else { '' })
$exeFresh = (Test-Path $exe) -and $state['exeBuilt'] -eq ($exeSrc + ':' + (Sha256 $exe))
if ($exeFresh) { Row 'skip' 'NJ-QA.exe' 'already compiled' }
elseif ($Check) { Would 'NJ-QA.exe' 'compile launcher\NJQA.cs with csc.exe' }
elseif (-not (Test-Path $csc)) { Row 'warn' 'NJ-QA.exe' 'csc.exe (.NET Framework 4) not found; use NJ-QA.cmd instead' }
else {
  $newExe = Join-Path $Local 'NJ-QA.new.exe'; $oldExe = Join-Path $HomeDir 'NJ-QA.old.exe'
  $out = & $csc /nologo /target:winexe /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Management.dll "/win32icon:$(Join-Path $HomeDir 'brand\logo\nj-qa.ico')" "/out:$newExe" $cs 2>&1 | Out-String; $rc = $LASTEXITCODE
  Log "csc: $out"
  if ($rc -ne 0) { Row 'warn' 'NJ-QA.exe' 'compile failed (see log); use NJ-QA.cmd' }
  else {
    # NJ-QA is usually open during an update: Windows refuses to overwrite a running exe but lets it be renamed
    try {
      if (Test-Path $oldExe) { Remove-Item $oldExe -Force -ErrorAction Stop }
      if (Test-Path $exe) { Move-Item $exe $oldExe -ErrorAction Stop }
      try { Move-Item $newExe $exe -ErrorAction Stop } catch { if (Test-Path $oldExe) { Move-Item $oldExe $exe }; throw }
      $state['exeBuilt'] = $exeSrc + ':' + (Sha256 $exe); $script:ExeCompiled = $true
      Row 'ok' 'NJ-QA.exe' 'compiled'
    } catch { Log "exe swap: $_"; if (Test-Path $exe) { Row 'skip' 'NJ-QA.exe' 'the present one stays (in use); the next setup replaces it' } else { Row 'warn' 'NJ-QA.exe' 'could not be put in place (see log); use NJ-QA.cmd' } }
  }
}
# installed browsers and the machine default, for Settings (NJ-QA.exe reads the registry and writes LOCAL\browsers.json)
if (-not $Check -and (Test-Path $exe)) {
  Start-Process $exe -ArgumentList '--browsers' -Wait
  try {
    $bj = Get-Content (Join-Path $Local 'browsers.json') -Raw | ConvertFrom-Json
    $names = ($bj.list | ForEach-Object { $_.id + $(if ($_.default) { ' (default)' } else { '' }) }) -join ', '
    Row 'skip' 'browsers' "$names; opens in $($bj.launch.used)"
  } catch { Row 'warn' 'browsers' 'could not list the installed browsers' }
}

# 7b. The njqa: protocol (docs/NOTIFICATIONS.md): clicking a Windows toast runs NJ-QA.exe "njqa:go?h=..." and the hub opens there
$protoKey = 'HKCU:\Software\Classes\' + $R.proto
$protoCmd = '"' + $exe + '" "%1"'
if ((Test-Path $exe) -and ((Get-ItemProperty "$protoKey\shell\open\command" -ErrorAction SilentlyContinue).'(default)' -eq $protoCmd)) { Row 'skip' 'protocol' ($R.proto + ': already') }
elseif ($Check) { Would 'protocol' ('register ' + $R.proto + ': -> NJ-QA.exe (HKCU\Software\Classes\' + $R.proto + ')') }
elseif (-not (Test-Path $exe)) { Row 'warn' 'protocol' 'NJ-QA.exe missing: a toast click will not open the hub' }
else {
  New-Item -Path "$protoKey\shell\open\command" -Force | Out-Null
  Set-Item -Path $protoKey -Value ('URL:' + $R.shortcut)
  New-ItemProperty -Path $protoKey -Name 'URL Protocol' -Value '' -PropertyType String -Force | Out-Null
  Set-Item -Path "$protoKey\shell\open\command" -Value $protoCmd
  Row 'ok' 'protocol' ($R.proto + ': -> NJ-QA.exe')
}

# 7c. The always-on notifier (docs/NOTIFICATIONS.md section 10): a per-user logon task runs `node mcp\cli.mjs notifier` hidden, so toasts and sounds
# arrive with the NJ-QA window closed (the hub's bridge and the Batch Monitor's watcher end by themselves; nothing else projected the runs)
function Invoke-NotifierTask([string[]]$extra) {
  $nt = Join-Path $PSScriptRoot 'notifier-task.ps1'
  if (-not (Test-Path $nt)) { return $null }
  $o = (& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $nt -Node $nodeRun @extra 2>&1 | Out-String).Trim().Split("`n") | Select-Object -Last 1
  $p = $o -split "`t", 2
  if ($p.Count -eq 2 -and @('ok', 'skip', 'warn', 'would') -contains $p[0].Trim()) { return @{ State = $p[0].Trim(); Text = $p[1].Trim() } }
  return @{ State = 'warn'; Text = 'notifier-task.ps1 gave no answer: ' + $o }
}
$nr = Invoke-NotifierTask $(if ($Check) { @('-Check') } else { @() })
if ($nr) { Row $nr.State 'notifier task' $nr.Text }

# 8. Shortcuts (Desktop from the shell folder, so OneDrive-redirected desktops work)
# the shortcuts wear the exe's own icon (embedded from brand/logo/nj-qa.ico by step 7), so a new icon reaches them with the next compile; no exe -> the .ico itself
$launch = if (Test-Path $exe) { $exe } else { Join-Path $HomeDir 'NJ-QA.cmd' }
$icon = if (Test-Path $exe) { $exe } else { Join-Path $HomeDir 'brand\logo\nj-qa.ico' }
$iconsTouched = [bool]$script:ExeCompiled
$links = @{ 'desktop' = ([Environment]::GetFolderPath('Desktop') + '\' + $R.shortcut + '.lnk'); 'start menu' = (Join-Path $env:APPDATA ('Microsoft\Windows\Start Menu\Programs\' + $R.shortcut + '.lnk')) }
foreach ($k in $links.Keys) {
  $lnk = $links[$k]; $sh = New-Object -ComObject WScript.Shell
  if (Test-Path $lnk) { $cur = $sh.CreateShortcut($lnk); if ((Same-Path $cur.TargetPath $launch) -and (Same-Path $cur.IconLocation.Split(',')[0] $icon)) { Row 'skip' "shortcut $k" 'already'; continue } }
  if ($Check) { Would "shortcut $k" $lnk; continue }
  $tmpLnk = $lnk -replace '\.lnk$', '.new.lnk'
  $l = $sh.CreateShortcut($tmpLnk); $l.TargetPath = $launch; $l.WorkingDirectory = $HomeDir; $l.IconLocation = $icon; $l.Description = 'NJ-QA hub'; $l.Save()
  Move-Item $tmpLnk $lnk -Force
  $iconsTouched = $true
  Row 'ok' "shortcut $k" $lnk
}
# Explorer keeps the icons it already drew: ask it to repaint after a new exe or a rewritten shortcut
if ($iconsTouched -and -not $Check) { try { Start-Process ie4uinit.exe -ArgumentList '-show' -WindowStyle Hidden } catch { } }

# 9. Personal files, created once, never overwritten
$cl = Join-Path $Data 'credentials\local.json'; $sl = Join-Path $Data 'settings.local.json'
if (-not (Test-Path $cl)) { if ($Check) { Would 'credentials file' $cl } else { [IO.File]::WriteAllText($cl, '{"v":1,"values":{}}', $utf8); Row 'ok' 'credentials file' 'empty local.json created (edit it in Settings)' } } else { Row 'skip' 'credentials file' 'already' }
if (-not (Test-Path $sl)) { if ($Check) { Would 'settings file' $sl } else { [IO.File]::WriteAllText($sl, '{"v":1}', $utf8); Row 'ok' 'settings file' 'settings.local.json created' } } else { Row 'skip' 'settings file' 'already' }

# 10. facts for the health checklist, first run of this copy, env.js, then the project self-tests
if ($Check) { Row 'skip' 'env.js + self-tests' 'not run in check mode' }
else {
  # `cli.mjs env` merges these facts into LOCAL\live\env.js
  $state['facts'] = [ordered]@{ python = $(if ($py) { $py.Ver } else { '' }); uv = $uvV; chrome = [bool](Find-Chrome); claude = [bool]$claudeExe }
  $state['version'] = $Version
  New-Item -ItemType Directory -Force $Local | Out-Null
  [IO.File]::WriteAllText($stateFile, ($state | ConvertTo-Json -Depth 4 -Compress), $utf8)
  $cli = Join-Path $HomeDir 'mcp\cli.mjs'
  if ((Test-Path $cli) -and (Get-Command node -ErrorAction SilentlyContinue)) {
    # first run of this folder copy + version: defaults.js, folder icons (mcp/lib/firstrun.mjs; NJ-QA.exe runs the same at launch)
    $done = @('skills', 'agents'); if (Test-McpRegistered) { $done += 'mcp' }; if (Test-Path ([Environment]::GetFolderPath('Desktop') + '\' + $R.shortcut + '.lnk')) { $done += 'shortcut' }
    $rr = Run-Quiet $nodeRun @($cli, 'first-run', '--done', ($done -join ',')); $code = $script:LastCode
    $fr = $null; try { $fr = $rr | ConvertFrom-Json } catch {}
    if ($code -ne 0 -or -not $fr) { Row 'warn' 'first run' 'failed: see log'; Log $rr }
    elseif ($fr.first) { Row 'ok' 'first run' ("done for v{0}: {1}" -f $fr.version, ($fr.ran -join ', ')) }
    elseif (@($fr.ran).Count) { Row 'ok' 'first run' ("repaired: " + ($fr.ran -join ', ')) }
    else { Row 'skip' 'first run' ("already done for v" + $fr.version) }
    # folder icons every time (setup.cmd and Update NJ-QA.cmd, which runs setup /quiet): first run only did them once per version
    $rr = Run-Quiet $nodeRun @($cli, 'folder-icons', '--auto'); $code = $script:LastCode   # --auto: follows Settings -> 'Restore default' when the owner chose the Windows icons
    $fi = $null; try { $fi = $rr | ConvertFrom-Json } catch {}
    if ($code -ne 0 -or -not $fi -or -not $fi.ok) { Row 'warn' 'folder icons' 'node mcp\cli.mjs folder-icons failed: see log'; Log $rr }
    elseif ($fi.skipped -eq 'default') { Row 'skip' 'folder icons' 'left at the Windows default (Settings -> Folder icons -> Apply to bring the custom ones back)' }
    else { Row 'ok' 'folder icons' ("{0} folders + data folder ({1} rewritten)" -f $fi.folders, $fi.changed) }
    # the test engine's shared files: a public package carries them beside the engine, because a team copy already holds them (tools\engine-share.mjs)
    $es = Run-Quiet $nodeRun @((Join-Path $HomeDir 'tools\engine-share.mjs')); $code = $script:LastCode; Log "engine share: $es"
    if ($code -ne 0) { Row 'warn' 'engine files' 'node tools\engine-share.mjs failed: see log' }
    # hub\build.js: the hash an open hub compares on its heartbeat to offer «Update ready — reload» (tools\stamp-hub.mjs)
    $rr = Run-Quiet $nodeRun @((Join-Path $HomeDir 'tools\stamp-hub.mjs')); $code = $script:LastCode
    $st = $null; try { $st = $rr | ConvertFrom-Json } catch {}
    if ($code -ne 0 -or -not $st) { Row 'warn' 'hub build stamp' 'node tools\stamp-hub.mjs failed: see log'; Log $rr }
    elseif ($st.changed) { Row 'ok' 'hub build stamp' ("hub\build.js = " + $st.hash) }
    else { Row 'skip' 'hub build stamp' ("current (" + $st.hash + ")") }
    $rr = Run-Quiet $nodeRun @($cli, 'env'); $code = $script:LastCode
    Row $(if ($code -eq 0) { 'skip' } else { 'warn' }) 'env.js' $(if ($code -eq 0) { 'health facts current (node mcp\cli.mjs env)' } else { 'node mcp\cli.mjs env failed: see log' })
    if ($code -ne 0) { Log $rr }
    $rr = Run-Quiet $nodeRun @($cli, 'selftest'); $code = $script:LastCode
    Row $(if ($code -eq 0) { 'skip' } else { 'warn' }) 'MCP self-test' $(if ($code -eq 0) { 'passed' } else { 'failed: see ' + $LogFile })
    if ($code -ne 0) { Log $rr }
  } else { Row 'warn' 'MCP self-test' 'skipped (node or mcp\cli.mjs missing)' }
  $pt = Join-Path $HomeDir 'skills\nj-qa\scripts\test_nj_qa.py'
  if ((Test-Path $pt) -and $py) {
    $env:PYTHONUTF8 = '1'; $rr = Run-Quiet 'python' @('-X', 'utf8', $pt); $code = $script:LastCode
    Row $(if ($code -eq 0) { 'skip' } else { 'warn' }) 'nj-qa self-test' $(if ($code -eq 0) { 'passed' } else { 'failed: see ' + $LogFile })
    if ($code -ne 0) { Log $rr }
  } else { Row 'warn' 'nj-qa self-test' 'skipped (python or test file missing)' }
}

# path gate
$chk = Join-Path $HomeDir 'tools\check-paths.mjs'
if ((Test-Path $chk) -and (Get-Command node -ErrorAction SilentlyContinue)) {
  $rr = Run-Quiet $nodeRun @($chk); $code = $script:LastCode
  Row $(if ($code -eq 0) { 'skip' } else { 'warn' }) 'path check' $(if ($code -eq 0) { 'no machine-specific paths' } else { 'machine-specific paths found: run  node tools\check-paths.mjs' })
}

# ------------------------------------------------------------------ summary
$n = @{ ok = 0; skip = 0; warn = 0; would = 0 }; foreach ($rr in $Rows) { $n[$rr.State]++ }
Write-Host ""
Write-Host ("Summary: {0} done, {1} already fine, {2} need attention, {3} would change." -f $n.ok, $n.skip, $n.warn, $n.would)
if ($Check) { Write-Host "Check mode: nothing was changed. Lines marked 'would:' are what a real run does." }
# /quiet (after an update): these steps prove the new version works; one failing makes the updater roll back
if ($Quiet) {
  $critical = 'engine packages', 'first run', 'hub build stamp', 'env.js', 'MCP self-test', 'nj-qa self-test', 'NJ-QA.exe'
  $bad = @($Rows | Where-Object { $_.State -eq 'warn' -and $critical -contains $_.Step -and $_.Text -notlike 'skipped*' -and $_.Text -notlike 'csc.exe*' })
  foreach ($rr in $bad) { Write-Host ("QUIET-FAIL {0}: {1}" -f $rr.Step, $rr.Text) }
  exit $(if ($bad.Count) { 1 } else { 0 })
}
foreach ($rr in $Rows) { if ($rr.State -eq 'warn' -and -not $Check) { Write-Host ("  - {0}: {1}" -f $rr.Step, $rr.Text) } }
if (-not $Check) { Write-Host "`nNext: open NJ-QA from the desktop icon. Log: $LogFile" }
