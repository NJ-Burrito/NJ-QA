# Fallback for NJ-QA.exe (no single-instance check): opens the hub as an app window of the chosen browser, else the machine default,
# else the first installed Chromium browser (Chrome, Edge, Brave, Vivaldi; Opera ignores --app), with the boot hash. A non-Chromium browser cannot
# host the hub (--app window, folder access), so it is skipped. Profile per browser: LOCAL\profile-<id>.
$ErrorActionPreference = 'Stop'
$home_ = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'roots.ps1'); $R = Get-NjqaRoots $home_
$NP = Get-NjqaPaths $R; $local = $NP.local; $data = $NP.data
New-Item -ItemType Directory -Force (Join-Path $local 'live'), (Join-Path $local 'logs') | Out-Null
$page = Join-Path $home_ 'hub\index.html'
for ($i = 0; $i -lt 30 -and -not (Test-Path $page); $i++) { Start-Sleep -Milliseconds 100 }   # a page being rewritten can be absent for a moment
if (-not (Test-Path $page)) { Write-Error "hub\index.html is missing: re-extract the NJ-QA folder"; exit 2 }

$cli = Join-Path $home_ 'mcp\cli.mjs'
if ((Test-Path $cli) -and (Get-Command node -ErrorAction SilentlyContinue)) {
  # the bridge first (the hub looks for it once when it loads), then the first-run / projection step
  $bp = Start-Process node -ArgumentList "`"$cli`" bridge" -WindowStyle Hidden -WorkingDirectory $home_ -PassThru
  [void]$bp.WaitForExit(6000)
  Start-Process node -ArgumentList "`"$cli`" launch" -WindowStyle Hidden -WorkingDirectory $home_
}

$boot = [ordered]@{ v = 1; live = ([Uri]((Join-Path $local 'live') + '\')).AbsoluteUri; data = $data; user = $env:USERNAME } | ConvertTo-Json -Compress
$url = ([Uri]$page).AbsoluteUri + '#boot=' + [Uri]::EscapeDataString($boot)

$exes = [ordered]@{ chrome = 'chrome.exe'; edge = 'msedge.exe'; brave = 'brave.exe'; vivaldi = 'vivaldi.exe' }
function Find-Exe([string]$id) {
  if (-not $exes.Contains($id)) { return $null }
  foreach ($k in 'HKCU:', 'HKLM:') {
    $p = (Get-ItemProperty "$k\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$($exes[$id])" -ErrorAction SilentlyContinue).'(default)'
    if ($p -and (Test-Path $p)) { return $p }
  }
  if ($id -eq 'edge') { foreach ($b in ${env:ProgramFiles(x86)}, $env:ProgramFiles) { $p = Join-Path $b 'Microsoft\Edge\Application\msedge.exe'; if (Test-Path $p) { return $p } } }
  return $null
}
$want = @()
try { $c = (Get-Content (Join-Path $data 'settings.local.json') -Raw | ConvertFrom-Json).browser; if ($c) { $want += $c } } catch {}
foreach ($proto in 'https', 'http') {
  $pid_ = (Get-ItemProperty "HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\$proto\UserChoice" -ErrorAction SilentlyContinue).ProgId
  if ($pid_) {
    $map = @{ chromehtml = 'chrome'; msedgehtm = 'edge'; bravehtml = 'brave'; vivaldihtm = 'vivaldi' }
    foreach ($k in $map.Keys) { if ($pid_.ToLowerInvariant().StartsWith($k)) { $want += $map[$k] } }
    break
  }
}
$want += $exes.Keys
$id = $null; $exe = $null
foreach ($w in $want) { $exe = Find-Exe $w; if ($exe) { $id = $w; break } }
if ($exe) {
  $profile_ = Join-Path $local "profile-$id"
  Start-Process $exe -ArgumentList "--app=`"$url`"", "--user-data-dir=`"$profile_`"", '--no-first-run', '--no-default-browser-check', '--start-maximized', '--window-size=1440,900', '--autoplay-policy=no-user-gesture-required'   # the intro's sound: Chrome blocks it without this (same flag as NJQA.cs)
} else {
  Start-Process $url
}
