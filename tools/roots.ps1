# roots.json: the product line's names (dev 2.0 has its own so it runs beside a live 1.0); a folder without it = 1.0.x release names
function Get-NjqaRoots([string]$h) {
  $r = @{ id = 'njqa'; data = 'NJ-QA-data'; local = 'NJ-QA'; proto = 'njqa'; agentPrefix = 'nj-qa'; skill = 'nj-qa'; shortcut = 'NJ-QA'; channel = 'release' }
  try { $j = [IO.File]::ReadAllText((Join-Path $h 'roots.json')) | ConvertFrom-Json; foreach ($p in $j.PSObject.Properties) { $r[$p.Name] = [string]$p.Value } } catch {}
  return $r
}
# LOCAL and DATA, the same answer as mcp/lib/paths.mjs roots(): env, else LOCALssigned.json (the folder picked in the hub) for data, else the release names
function Get-NjqaPaths($r) {
  $local = if ($env:NJQA_LOCAL) { $env:NJQA_LOCAL } else { Join-Path $env:LOCALAPPDATA $r.local }
  $data = if ($env:NJQA_DATA) { $env:NJQA_DATA } else { Join-Path $env:USERPROFILE $r.data }
  if (-not $env:NJQA_DATA) { try { $asg = (Get-Content (Join-Path $local 'assigned.json') -Raw -Encoding UTF8 | ConvertFrom-Json).data; if ($asg -and [IO.Path]::IsPathRooted($asg)) { $data = $asg } } catch {} }   # sabotage-ok: no assigned.json is the normal case, the default data folder stands
  return @{ local = $local; data = $data }
}
