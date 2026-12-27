# Windows toast for hub notifications (the watcher calls this; docs/NOTIFICATIONS.md). No install, no module.
#   powershell -NoProfile -File tools\toast.ps1 -Title "OTP needed" -Message "Type the OTP for ..." `
#     [-Sound brand\sounds\otp.wav] [-Volume 70] [-RespectDnd] [-Launch "njqa:go?h=%23%2Freview%2F..."] [-Tag id] [-Group njqa] [-Long] [-DryRun]
# -Text is kept as an alias of -Message. The toast itself is always silent: NJ-QA plays its own short sound (System.Media.SoundPlayer),
# and only when the hub is NOT the window in front (the hub plays it then, so never twice) and, with -RespectDnd, not while Windows Do
# Not Disturb / Focus is on. -Launch makes a click open the hub at that place (the njqa: protocol setup registers -> NJ-QA.exe).
# -DryRun prints the toast XML and shows nothing.
# Identity (2026-11-10): the toast comes from the app id NJ-QA.Hub (-AppId), registered for the user in HKCU\Software\Classes\AppUserModelId with the name
# "NJ-QA" and our icon, so it is attributed to NJ-QA (not Windows PowerShell) and STAYS in the Windows Action Center / notification history. -Tag/-Group make
# the same notification replace itself there instead of piling up (default Tag: a hash of title+message+target, so a repeat of one message is one entry).
param([string]$Title = 'NJ-QA', [Alias('Text')][string]$Message = '', [string]$Sound = '', [int]$Volume = 100,
      [switch]$RespectDnd, [string]$Launch = '', [string]$AppId = 'NJ-QA.Hub', [string]$Tag = '', [string]$Group = 'njqa', [switch]$Long, [switch]$DryRun)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$esc = { param($s) [System.Security.SecurityElement]::Escape($s) }
$act = ''
if ($Launch -match '^njqa:[A-Za-z0-9%._~:?=&/\-]+$') { $act = " activationType=`"protocol`" launch=`"$(& $esc $Launch)`"" }
$dur = if ($Long) { ' duration="long"' } else { '' }
if (-not $Tag) { $Tag = ([BitConverter]::ToString([Security.Cryptography.SHA1]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes("$Title|$Message|$Launch"))) -replace '-', '').Substring(0, 32).ToLower() }
$xml = "<toast$act$dur><visual><binding template=`"ToastGeneric`"><text>$(& $esc $Title)</text><text>$(& $esc $Message)</text>" +
       "<text placement=`"attribution`">NJ-QA</text></binding></visual><audio silent=`"true`"/></toast>"
if ($DryRun) { Write-Output $xml; Write-Output "tag=$Tag group=$Group app=$AppId"; exit 0 }

# ---- the app identity: a per-user registration, no install, idempotent
$icon = Join-Path (Split-Path $PSScriptRoot -Parent) 'brand\logo\app\icon-256.png'
$key = "HKCU:\Software\Classes\AppUserModelId\$AppId"
try {
  if (-not (Test-Path $key)) { [void](New-Item -Path $key -Force) }
  if ((Get-ItemProperty $key -ErrorAction SilentlyContinue).DisplayName -ne 'NJ-QA') { New-ItemProperty -Path $key -Name DisplayName -Value 'NJ-QA' -PropertyType String -Force | Out-Null }
  if ((Test-Path -LiteralPath $icon) -and (Get-ItemProperty $key -ErrorAction SilentlyContinue).IconUri -ne $icon) { New-ItemProperty -Path $key -Name IconUri -Value $icon -PropertyType String -Force | Out-Null }
} catch { $AppId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe' }  # registry not writable: fall back to the shell's identity

# ---- the sound, prepared before the toast shows so both land together
$player = $null
if ($Sound -and (Test-Path -LiteralPath $Sound)) {
  try {
    Add-Type -TypeDefinition @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class NjqaWin {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("ntdll.dll")] static extern int NtQueryWnfStateData(ref ulong name, IntPtr type, IntPtr scope, out uint stamp, byte[] buf, ref uint size);
  public static string FrontTitle() { var sb = new StringBuilder(256); GetWindowText(GetForegroundWindow(), sb, 256); return sb.ToString(); }
  // WNF_SHEL_QUIETHOURS_ACTIVE_PROFILE_CHANGED: 0 = off, otherwise Do Not Disturb / Focus (priority or alarms only). Best effort.
  public static bool Dnd() { try { ulong n = 0x0D83063EA3BF1C75UL; uint st; var b = new byte[4]; uint sz = 4;
    return NtQueryWnfStateData(ref n, IntPtr.Zero, IntPtr.Zero, out st, b, ref sz) == 0 && sz >= 4 && BitConverter.ToInt32(b, 0) != 0; } catch { return false; } }
  // 16-bit PCM WAV with a 44-byte header (tools/make-sounds.py writes exactly that): scale the samples by v (0..1)
  public static byte[] Scale(byte[] w, double v) { var o = (byte[])w.Clone(); for (int i = 44; i + 1 < o.Length; i += 2) {
    int s = (int)Math.Round(BitConverter.ToInt16(o, i) * v); if (s > 32767) s = 32767; if (s < -32768) s = -32768;
    o[i] = (byte)(s & 0xFF); o[i + 1] = (byte)((s >> 8) & 0xFF); } return o; }
}
'@
    $hubFront = [NjqaWin]::FrontTitle() -match '^(\(\d+\) )?NJ-QA'
    $dnd = $RespectDnd -and [NjqaWin]::Dnd()
    if (-not $hubFront -and -not $dnd -and $Volume -gt 0) {
      $bytes = [NjqaWin]::Scale([IO.File]::ReadAllBytes($Sound), [Math]::Min(100, $Volume) / 100.0)
      $player = New-Object System.Media.SoundPlayer (New-Object IO.MemoryStream (, $bytes))
      $player.Load()
    }
  } catch { $player = $null }
}

try {
  [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
  [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
  $doc = New-Object Windows.Data.Xml.Dom.XmlDocument; $doc.LoadXml($xml)
  $toast = New-Object Windows.UI.Notifications.ToastNotification $doc
  $toast.Tag = $Tag; $toast.Group = $Group
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($AppId).Show($toast)
} catch { Write-Error ("toast failed: " + $_.Exception.Message); exit 1 }
if ($player) { try { $player.PlaySync() } catch { } }
