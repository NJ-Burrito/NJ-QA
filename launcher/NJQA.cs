// NJ-QA launcher. C# 5, no NuGet. Setup compiles it:
//   csc /nologo /target:winexe /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Management.dll /win32icon:brand\logo\nj-qa.ico /out:NJ-QA.exe launcher\NJQA.cs
// Order (docs/ARCHITECTURE.md section 7): roots -> single instance -> browsers -> first run + freshen -> boot hash -> app window.
// Browser: the user's choice (DATA\settings.local.json "browser"), else the machine default (https UserChoice ProgId, http fallback),
// else the first installed Chromium browser in the order Chrome, Edge, Brave, others. The hub needs Chromium (--app window, File System
// Access), so a non-Chromium choice or default falls back and LOCAL\browsers.json says why (the hub shows it once).
//   NJ-QA.exe --dry        writes what it would do to LOCAL\logs\launch-dry.txt (and browsers.json) and exits
//   NJ-QA.exe --browsers   writes LOCAL\browsers.json only (setup calls it before `cli.mjs env`)
//   NJ-QA.exe "njqa:go?h=%23%2Freview%2F..."   a toast click (the njqa: protocol setup registers): opens the hub at that place;
//                          an open hub gets it through LOCAL\live\goto.js (`cli.mjs goto`), a new one through the boot hash "go"
//   NJ-QA.exe --update [file.zip|file.7z|folder]   updates the tool with NO dialog (tools\update.ps1 -> tools\update.mjs; docs/UPDATING.md).
//                          A file or folder dropped on NJ-QA.exe is the consent: it installs, and a toast tells how it went. Without a path
//                          it opens the hub at Settings, where the update card chooses the package with the in-app folder picker.
//                          The hub itself updates through the bridge (update_inspect / update_apply), not through this exe.
// Tray mode (Settings > Preferences > minimize to tray; settings.local.json "tray", default on): after it opens the window this exe stays resident with a
//                          notification-area icon (the app icon, 16/20/24/32 px by DPI). Minimizing keeps the window on the taskbar (Nader 2026-11-17); the window's own X
//                          closes it (a browser window cannot be intercepted from outside) and the tray icon stays; a left click shows the window again
//                          (or opens a new one); the right-click menu (always English, Lens Warden dress): Open NJ-QA, Restart window, Go to Live / Review /
//                          History / Settings, Open data folder, Open logs folder, Check for updates (opens Settings), Notifications on/off (the same
//                          "notify" setting as the hub's Settings, written by `cli.mjs set_settings`), About, Quit (closes only the window this exe opened).
//                          The tray icon is brand\logo\tray\tray*.ico (16-48 px, idle / a question waits / a code waits).
//                          With the setting off the exe exits right after launch, as before.
// The bridge (mcp\bridge.mjs, a local helper on 127.0.0.1 behind the hub's folder access) is started by `node mcp\cli.mjs launch` (Freshen)
// and ends by itself when no hub window is left. A second launch (focus) also makes sure it is running.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class NJQA
{
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr p);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    delegate bool EnumProc(IntPtr h, IntPtr p);

    class Browser { public string Id, Name, Exe; public bool Chromium; }

    // id by executable name; ids in this list can host the hub (Chromium, and --app opens a window). Opera and Opera GX are Chromium but ignore --app:
    // they open their own start page and the hub never shows (tested on 141, 2026-12-04), so they fall back like Firefox
    static readonly string[] Order = { "chrome", "edge", "brave", "vivaldi", "chromium" };
    static readonly Dictionary<string, string> Names = new Dictionary<string, string> {
        { "chrome", "Google Chrome" }, { "edge", "Microsoft Edge" }, { "brave", "Brave" }, { "vivaldi", "Vivaldi" },
        { "opera", "Opera" }, { "chromium", "Chromium" }, { "firefox", "Firefox" } };

    static string Env(string name, string fallback)
    {
        string v = Environment.GetEnvironmentVariable(name);
        return string.IsNullOrEmpty(v) ? fallback : v;
    }

    static string IdOfExe(string exe)
    {
        string n = Path.GetFileNameWithoutExtension(exe).ToLowerInvariant();
        string full = exe.ToLowerInvariant();
        if (n == "chrome") return full.Contains("chromium") ? "chromium" : "chrome";
        if (n == "msedge") return "edge";
        if (n == "launcher" && full.Contains("opera")) return "opera";
        return n;
    }

    static string IdOfProgId(string progId)
    {
        if (string.IsNullOrEmpty(progId)) return null;
        string p = progId.ToLowerInvariant();
        if (p.StartsWith("chromehtml")) return "chrome";
        if (p.StartsWith("msedgehtm")) return "edge";
        if (p.StartsWith("bravehtml")) return "brave";
        if (p.StartsWith("vivaldihtm")) return "vivaldi";
        if (p.StartsWith("opera")) return "opera";
        if (p.StartsWith("chromiumhtm")) return "chromium";
        if (p.StartsWith("firefox")) return "firefox";
        return p;
    }

    static string ExeOfCommand(string cmd)
    {
        if (string.IsNullOrEmpty(cmd)) return null;
        cmd = cmd.Trim();
        string exe = cmd.StartsWith("\"") ? cmd.Substring(1, Math.Max(0, cmd.IndexOf('"', 1) - 1)) : cmd.Split(' ')[0];
        return File.Exists(exe) ? exe : null;
    }

    static string RegDefault(RegistryKey root, string sub)
    {
        try { using (RegistryKey k = root.OpenSubKey(sub)) { return k == null ? null : k.GetValue("") as string; } } catch { return null; }
    }

    /** Installed browsers from StartMenuInternet and App Paths (HKLM, HKLM 32-bit, HKCU), plus the well-known Edge/Chrome folders. */
    static List<Browser> Detect()
    {
        Dictionary<string, Browser> found = new Dictionary<string, Browser>();
        Action<string> add = delegate (string exe)
        {
            if (string.IsNullOrEmpty(exe) || !File.Exists(exe)) return;
            string id = IdOfExe(exe);
            if (found.ContainsKey(id)) return;
            string name; if (!Names.TryGetValue(id, out name)) name = Path.GetFileNameWithoutExtension(exe);
            found[id] = new Browser { Id = id, Name = name, Exe = exe, Chromium = Array.IndexOf(Order, id) >= 0 };
        };
        foreach (RegistryKey root in new[] { Registry.CurrentUser, Registry.LocalMachine })
        {
            foreach (string smi in new[] { @"SOFTWARE\Clients\StartMenuInternet", @"SOFTWARE\WOW6432Node\Clients\StartMenuInternet" })
            {
                try
                {
                    using (RegistryKey k = root.OpenSubKey(smi))
                    {
                        if (k == null) continue;
                        foreach (string b in k.GetSubKeyNames()) add(ExeOfCommand(RegDefault(k, b + @"\shell\open\command")));
                    }
                }
                catch { }
            }
            foreach (string exe in new[] { "chrome.exe", "msedge.exe", "brave.exe", "vivaldi.exe", "opera.exe", "firefox.exe" })
                add(RegDefault(root, @"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exe));
        }
        foreach (string b in new[] { Environment.GetEnvironmentVariable("ProgramFiles(x86)"), Environment.GetEnvironmentVariable("ProgramFiles"), Environment.GetEnvironmentVariable("LOCALAPPDATA") })
        {
            if (string.IsNullOrEmpty(b)) continue;
            add(Path.Combine(b, @"Microsoft\Edge\Application\msedge.exe"));
            add(Path.Combine(b, @"Google\Chrome\Application\chrome.exe"));
        }
        List<Browser> list = new List<Browser>(found.Values);
        list.Sort(delegate (Browser a, Browser b)
        {
            int ia = Array.IndexOf(Order, a.Id), ib = Array.IndexOf(Order, b.Id);
            if (ia < 0) ia = 99; if (ib < 0) ib = 99;
            return ia != ib ? ia.CompareTo(ib) : string.CompareOrdinal(a.Id, b.Id);
        });
        return list;
    }

    static string DefaultBrowserId(out string progId)
    {
        progId = null;
        foreach (string proto in new[] { "https", "http" })
        {
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\" + proto + @"\UserChoice"))
                {
                    string p = k == null ? null : k.GetValue("ProgId") as string;
                    if (!string.IsNullOrEmpty(p)) { progId = p; return IdOfProgId(p); }
                }
            }
            catch { }
        }
        return null;
    }

    static string ChosenId(string data)
    {
        try
        {
            string t = File.ReadAllText(Path.Combine(data, "settings.local.json"));
            Match m = Regex.Match(t, "\"browser\"\\s*:\\s*\"([A-Za-z0-9_-]+)\"");
            return m.Success ? m.Groups[1].Value.ToLowerInvariant() : null;
        }
        catch { return null; }
    }

    /** Picks the browser; `reason` is set when the wanted one (choice, else default) could not be used. */
    static Browser Pick(List<Browser> list, string chosen, string def, out string wanted, out string reason)
    {
        reason = null; wanted = chosen ?? def;
        string want = wanted;
        if (want != null)
        {
            Browser w = list.Find(delegate (Browser b) { return b.Id == want; });
            if (w != null && w.Chromium) return w;
            reason = w == null ? "not-installed" : "not-chromium";
        }
        Browser first = list.Find(delegate (Browser b) { return b.Chromium; });
        if (first == null && reason == null) reason = "no-chromium";
        return first;
    }

    static string JsonStr(string s)
    {
        if (s == null) return "null";
        StringBuilder b = new StringBuilder("\"");
        foreach (char c in s)
        {
            if (c == '"' || c == '\\') b.Append('\\').Append(c);
            else if (c < 32) b.AppendFormat("\\u{0:x4}", (int)c);
            else b.Append(c);
        }
        return b.Append('"').ToString();
    }

    static void WriteBrowsers(string local, List<Browser> list, string def, string progId, string chosen, Browser used, string wanted, string reason)
    {
        StringBuilder j = new StringBuilder("{\"v\":1,\"at\":" + JsonStr(DateTime.Now.ToString("s")) + ",\"list\":[");
        for (int i = 0; i < list.Count; i++)
        {
            Browser b = list[i];
            if (i > 0) j.Append(',');
            j.Append("{\"id\":" + JsonStr(b.Id) + ",\"name\":" + JsonStr(b.Name) + ",\"exe\":" + JsonStr(b.Exe) + ",\"chromium\":" + (b.Chromium ? "true" : "false") + ",\"default\":" + (b.Id == def ? "true" : "false") + "}");
        }
        j.Append("],\"launch\":{\"default\":" + JsonStr(def) + ",\"progid\":" + JsonStr(progId) + ",\"chosen\":" + JsonStr(chosen) + ",\"used\":" + JsonStr(used == null ? null : used.Id)
            + ",\"fell_back\":" + (reason == null ? "null" : "{\"from\":" + JsonStr(wanted) + ",\"reason\":" + JsonStr(reason) + "}") + "}}");
        try
        {
            string p = Path.Combine(local, "browsers.json"), tmp = p + ".tmp";
            File.WriteAllText(tmp, j.ToString(), new UTF8Encoding(false));
            if (File.Exists(p)) File.Delete(p);
            File.Move(tmp, p);
        }
        catch { }
    }

    // Brings an existing "NJ-QA ..." (or "(n) NJ-QA ...") browser window to the front. True when one was found.
    static readonly Regex Title = new Regex(@"^(\(\d+\) )?NJ-QA");
    // A window counts only when its browser runs on NJ-QA's own profile (LOCAL\profile-<browser>): another tool's browser that happens to
    // show the hub (a test run, a Playwright window) is never focused instead of opening ours.
    static bool OurProfile(uint pid, string local)
    {
        try
        {
            using (var q = new System.Management.ManagementObjectSearcher("SELECT CommandLine FROM Win32_Process WHERE ProcessId=" + pid))
                foreach (System.Management.ManagementObject o in q.Get())
                {
                    string c = (o["CommandLine"] as string) ?? "";
                    return c.IndexOf(Path.Combine(local, "profile-"), StringComparison.OrdinalIgnoreCase) >= 0;
                }
        }
        catch { }
        return false;
    }

    static IntPtr LastHub = IntPtr.Zero;   // the window FindHub matched last (tray mode tracks it)
    static bool HubOpen(string local) { return FindHub(local, false); }
    static bool FocusExisting(string local) { return FindHub(local, true); }

    static bool FindHub(string local, bool focus)
    {
        bool found = false;
        int me = Process.GetCurrentProcess().Id;
        string[] procs = { "chrome", "msedge", "brave", "vivaldi", "opera", "launcher" };
        EnumWindows(delegate (IntPtr h, IntPtr p)
        {
            if (!IsWindowVisible(h)) return true;
            StringBuilder t = new StringBuilder(256);
            GetWindowText(h, t, 256);
            if (!Title.IsMatch(t.ToString())) return true;
            uint pid; GetWindowThreadProcessId(h, out pid);
            if (pid == me) return true;
            string name = "";
            try { name = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); } catch { return true; }
            if (Array.IndexOf(procs, name) < 0) return true;
            if (!OurProfile(pid, local)) return true;
            if (focus) { ShowWindow(h, IsIconic(h) ? 9 : 5); SetForegroundWindow(h); } // SW_RESTORE : SW_SHOW
            LastHub = h;
            found = true;
            return false;
        }, IntPtr.Zero);
        return found;
    }

    // first run of this copy + version, env.js, then the quick projection: one hidden node process, not awaited (Node missing is fine)
    static void Freshen(string home)
    {
        try
        {
            string cli = Path.Combine(home, @"mcp\cli.mjs");
            if (!File.Exists(cli)) return;
            ProcessStartInfo psi = new ProcessStartInfo("node", "\"" + cli + "\" launch");
            psi.WorkingDirectory = home;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process.Start(psi);
        }
        catch { }
    }

    // njqa:go?h=<encoded #/...> -> the hash, only when it is a plain hub route (docs/NOTIFICATIONS.md)
    static readonly Regex GoHash = new Regex(@"^#/[A-Za-z0-9%._:~\-/]+$");
    static string Proto = "njqa:";   // set from roots.json in Main (dev 2.0: njqa2:)
    static string GoOf(string[] args)
    {
        if (args.Length == 0 || !args[0].StartsWith(Proto, StringComparison.OrdinalIgnoreCase)) return null;
        Match m = Regex.Match(args[0], @"[?&]h=([^&]+)");
        if (!m.Success) return null;
        string h;
        try { h = Uri.UnescapeDataString(m.Groups[1].Value); } catch { return null; }
        return GoHash.IsMatch(h) ? h : null;
    }

    // an open hub follows the link through LOCAL\live\goto.js; wait for the write (<= 3 s) so its focus tick finds it
    static void SendGoto(string home, string hash)
    {
        try
        {
            string cli = Path.Combine(home, @"mcp\cli.mjs");
            if (!File.Exists(cli)) return;
            ProcessStartInfo psi = new ProcessStartInfo("node", "\"" + cli + "\" goto --hash \"" + hash + "\"");
            psi.WorkingDirectory = home; psi.UseShellExecute = false; psi.CreateNoWindow = true; psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process p = Process.Start(psi);
            if (p != null) p.WaitForExit(3000);
        }
        catch { }
    }

    // a name from roots.json next to NJ-QA.exe (dev 2.0 runs beside a live 1.0 under its own names); none = 1.0.x release names
    static string Root(string home, string key, string fallback)
    {
        try
        {
            Match m = Regex.Match(File.ReadAllText(Path.Combine(home, "roots.json")), "\"" + key + @"""\s*:\s*""([^""]+)""");
            return m.Success ? m.Groups[1].Value : fallback;
        }
        catch { return fallback; }
    }

    // the data folder the user assigned in the hub's folder picker (LOCAL\assigned.json {"data":"C:\\..."}); null when none
    static string AssignedData(string local)
    {
        try
        {
            Match m = Regex.Match(File.ReadAllText(Path.Combine(local, "assigned.json")), "\"data\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
            if (!m.Success) return null;
            string d = Regex.Unescape(m.Groups[1].Value);
            return Path.IsPathRooted(d) ? d : null;
        }
        catch { return null; }
    }

    // ---- updates (docs/UPDATING.md). null = not an update; "?" = no path: open the hub at Settings; else the package path
    static string UpdateOf(string[] args)
    {
        if (args.Length == 0) return null;
        if (args[0] == "--update") return args.Length > 1 && args[1].Length > 0 && !args[1].StartsWith("--") ? args[1].Trim('"') : "?";
        if (args[0].StartsWith("-") || args[0].StartsWith(Proto, StringComparison.OrdinalIgnoreCase)) return null;
        string a = args[0].Trim('"');
        if (Directory.Exists(a) || (File.Exists(a) && Regex.IsMatch(a, @"\.(zip|7z)$", RegexOptions.IgnoreCase))) return a;   // dropped on the exe
        return null;
    }

    // the update itself runs in a hidden PowerShell (no window, no dialog): consent = the file was handed to this exe on purpose
    static int StartUpdate(string home, string local, string src, bool dry)
    {
        if (dry)
        {
            File.WriteAllText(Path.Combine(local, @"logs\launch-dry.txt"), "update=" + src + "\r\n", new UTF8Encoding(false));
            return 0;
        }
        string ps1 = Path.Combine(home, @"tools\update.ps1");
        if (!File.Exists(ps1)) { MessageBox.Show("tools\\update.ps1 is missing. Re-extract the NJ-QA folder.", "NJ-QA", MessageBoxButtons.OK, MessageBoxIcon.Error); return 4; }
        string a = "-NoProfile -ExecutionPolicy Bypass -File \"" + ps1 + "\" -Source \"" + src.TrimEnd('\\') + "\" -Yes";
        try
        {
            ProcessStartInfo psi = new ProcessStartInfo("powershell.exe", a);
            psi.UseShellExecute = false; psi.CreateNoWindow = true; psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process.Start(psi);   // not awaited: this exe must be gone before setup may recompile it
        }
        catch (Exception e) { MessageBox.Show("Could not start the update:\n" + e.Message, "NJ-QA", MessageBoxButtons.OK, MessageBoxIcon.Error); return 3; }
        return 0;
    }

    // the bridge first, then the window: the hub looks for the bridge once when it loads, so it must already be announced (<= 6 s; a failure
    // never stops the launch: the hub says "bridge not running" in one line and keeps reading live data)
    static void WaitBridge(string home)
    {
        try
        {
            string cli = Path.Combine(home, @"mcp\cli.mjs");
            if (!File.Exists(cli)) return;
            ProcessStartInfo psi = new ProcessStartInfo("node", "\"" + cli + "\" bridge");
            psi.WorkingDirectory = home; psi.UseShellExecute = false; psi.CreateNoWindow = true; psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process p = Process.Start(psi);
            if (p != null) p.WaitForExit(6000);
        }
        catch { }
    }

    // the bridge outlives this exe but not the hub: a second launch (focus) makes sure one is running
    static void EnsureBridge(string home)
    {
        try
        {
            string cli = Path.Combine(home, @"mcp\cli.mjs");
            if (!File.Exists(cli)) return;
            ProcessStartInfo psi = new ProcessStartInfo("node", "\"" + cli + "\" bridge");
            psi.WorkingDirectory = home; psi.UseShellExecute = false; psi.CreateNoWindow = true; psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process.Start(psi);
        }
        catch { }
    }

    // ------------------------------------------------------------------ tray mode
    static string SettingsText(string data) { try { return File.ReadAllText(Path.Combine(data, "settings.local.json")); } catch { return ""; } }
    static bool TrayOn(string data) { return !Regex.IsMatch(SettingsText(data), "\"tray\"\\s*:\\s*false"); }
    static bool NotifyOn(string data) { return !Regex.IsMatch(SettingsText(data), "\"notify\"\\s*:\\s*false"); }

    /** Run `node mcp\cli.mjs <args>` hidden; wait up to waitMs. A failure never reaches the tray. */
    static void RunCli(string home, string args, int waitMs)
    {
        try
        {
            string cli = Path.Combine(home, @"mcp\cli.mjs");
            if (!File.Exists(cli)) return;
            ProcessStartInfo psi = new ProcessStartInfo("node", "\"" + cli + "\" " + args);
            psi.WorkingDirectory = home; psi.UseShellExecute = false; psi.CreateNoWindow = true; psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process p = Process.Start(psi);
            if (p != null) p.WaitForExit(waitMs);
        }
        catch { }
    }

    // ------------------------------------------------------------------ tray menu dress (Lens Warden: night glass, pearl text, champagne hairline)
    static readonly Color NightGlass = Color.FromArgb(0x0F, 0x1A, 0x38), NightHover = Color.FromArgb(0x24, 0x38, 0x70), NightLine = Color.FromArgb(0x27, 0x36, 0x5F),
        Pearl = Color.FromArgb(0xEC, 0xEA, 0xE3), PearlMuted = Color.FromArgb(0xB7, 0xBF, 0xD6), Champagne = Color.FromArgb(0xE6, 0xB4, 0x63), ChampagneInk = Color.FromArgb(0xF1, 0xCF, 0x92),
        ChampagneLine = Color.FromArgb(0x71, 0x61, 0x4C);   // the champagne at 45 % over the night glass

    class LensColors : ProfessionalColorTable
    {
        public override Color ToolStripDropDownBackground { get { return NightGlass; } }
        public override Color ImageMarginGradientBegin { get { return NightGlass; } }
        public override Color ImageMarginGradientMiddle { get { return NightGlass; } }
        public override Color ImageMarginGradientEnd { get { return NightGlass; } }
        public override Color MenuBorder { get { return ChampagneLine; } }
        public override Color MenuItemBorder { get { return NightHover; } }
        public override Color MenuItemSelected { get { return NightHover; } }
        public override Color SeparatorDark { get { return NightLine; } }
        public override Color SeparatorLight { get { return NightGlass; } }
    }

    class LensRenderer : ToolStripProfessionalRenderer
    {
        readonly float k;   // the screen's scale (1.0 at 96 dpi): hairlines and radii stay crisp at 125 %
        public LensRenderer(float scale) : base(new LensColors()) { RoundedEdges = false; k = scale; }
        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e) { using (Brush b = new SolidBrush(NightGlass)) e.Graphics.FillRectangle(b, e.AffectedBounds); }
        protected override void OnRenderImageMargin(ToolStripRenderEventArgs e) { }
        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
        {
            using (Pen p = new Pen(ChampagneLine)) e.Graphics.DrawRectangle(p, 0, 0, e.ToolStrip.Width - 1, e.ToolStrip.Height - 1);
        }
        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
        {
            if (!e.Item.Selected || !e.Item.Enabled) return;
            Rectangle r = new Rectangle((int)(5 * k), 0, e.ToolStrip.Width - e.Item.Bounds.X - (int)(10 * k) - 1, e.Item.Height - 1);   // inset from the strip, not from the item: its bounds run to the border
            Graphics g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias;
            using (GraphicsPath gp = Round(r, (int)(6 * k)))
            {
                using (Brush b = new SolidBrush(NightHover)) g.FillPath(b, gp);
                using (Pen p = new Pen(Color.FromArgb(0x70, Champagne), 1f)) g.DrawPath(p, gp);   // the champagne hairline round the hovered row
            }
        }
        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
        {
            string tag = e.Item.Tag as string;
            Color c = tag == "head" ? ChampagneInk : tag == "label" || !e.Item.Enabled ? PearlMuted : Pearl;
            TextRenderer.DrawText(e.Graphics, e.Text, e.TextFont, e.TextRectangle, c, e.TextFormat);   // drawn here: the base class greys a disabled row whatever TextColor says
        }
        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
            int y = e.Item.Height / 2;
            using (Pen p = new Pen(NightLine)) e.Graphics.DrawLine(p, (int)(10 * k), y, e.Item.Width - (int)(10 * k), y);
        }
        protected override void OnRenderItemCheck(ToolStripItemImageRenderEventArgs e)
        {
            Graphics g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias;
            Rectangle r = e.ImageRectangle; float cx = r.X + r.Width / 2f, cy = r.Y + r.Height / 2f, s = 4.2f * k;
            using (Pen p = new Pen(Champagne, 2f * k) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
                g.DrawLines(p, new[] { new PointF(cx - s, cy), new PointF(cx - s / 3f, cy + s * 0.75f), new PointF(cx + s, cy - s * 0.7f) });
        }
        static GraphicsPath Round(Rectangle r, int d)
        {
            GraphicsPath gp = new GraphicsPath(); if (d < 2) { gp.AddRectangle(r); return gp; }
            gp.AddArc(r.X, r.Y, d, d, 180, 90); gp.AddArc(r.Right - d, r.Y, d, d, 270, 90); gp.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); gp.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            gp.CloseFigure(); return gp;
        }
    }
    static string KeyOf(string home) { return Regex.Replace(home.ToLowerInvariant(), "[^a-z0-9]", "_"); }
    static Mutex TrayMutex;   // held while this exe is the resident one

    /** Open needs from LOCAL\live\notifications.js (scalar fields come before "params", so [^{}] stays inside one item). */
    static void CountNeeds(string local, out int needs, out int otps)
    {
        needs = 0; otps = 0;
        try
        {
            string t = File.ReadAllText(Path.Combine(local, @"live\notifications.js"));
            foreach (Match m in Regex.Matches(t, "\"type\":\"(otp|question)\"[^{}]*?\"open\":true")) { needs++; if (m.Groups[1].Value == "otp") otps++; }
        }
        catch { }
    }

    class TrayApp : ApplicationContext
    {
        readonly string home, local, data, ver; readonly Func<bool> reopen; readonly EventWaitHandle showEv;
        NotifyIcon ni; ContextMenuStrip menu; System.Windows.Forms.Timer timer; IntPtr hwnd; bool trayOn = true, restartPending; int tick, needs, otps, badgeFor = -1; DateTime restartBy;
        ToolStripMenuItem headItem, notifyItem;
        DateTime openingUntil; string lastTip = "";

        public TrayApp(string home, string local, string data, EventWaitHandle showEv, Func<bool> reopen)
        {
            this.home = home; this.local = local; this.data = data; this.showEv = showEv; this.reopen = reopen;
            string v = ""; try { v = File.ReadAllText(Path.Combine(home, "VERSION")).Trim(); } catch { }
            ver = v;
            menu = new ContextMenuStrip();
            menu.Opening += delegate { try { SyncMenu(); } catch { } };
            BuildMenu();
            ni = new NotifyIcon();
            ni.ContextMenuStrip = menu;
            ni.MouseClick += delegate (object o, MouseEventArgs e) { if (e.Button == MouseButtons.Left) ShowHub(); };
            Refresh(true);
            ni.Visible = true;
            openingUntil = DateTime.UtcNow.AddSeconds(25);   // the window was just started: look for it for a while
            timer = new System.Windows.Forms.Timer();
            timer.Interval = 400;
            timer.Tick += delegate { try { Tick(); } catch { } };
            timer.Start();
        }

        static Font MenuFont()
        {
            try { foreach (string pick in new[] { "NJ Sans" }) foreach (FontFamily f in FontFamily.Families) if (f.Name.StartsWith(pick, StringComparison.OrdinalIgnoreCase)) return new Font(f, 10f); } catch { }
            return null;
        }

        float Scale() { try { using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) return g.DpiX / 96f; } catch { return 1f; } }

        // The menu is always English (Nader 2026-12-01), whatever the hub's language. Rows are grouped by separators:
        // open / restart, the hub's four tabs, the folders and updates, the notification switch, about / quit.
        void BuildMenu()
        {
            menu.Items.Clear();
            float k = Scale();
            Font f = MenuFont(); menu.Font = f != null ? f : new Font("Segoe UI", 10f);
            menu.RightToLeft = RightToLeft.No;
            menu.Renderer = new LensRenderer(k);
            menu.ShowImageMargin = false; menu.ShowCheckMargin = true;
            menu.Padding = new Padding((int)(4 * k), (int)(6 * k), (int)(4 * k), (int)(6 * k));
            Func<string, string, Action, ToolStripMenuItem> add = delegate (string text, string tag, Action a)
            {
                ToolStripMenuItem it = new ToolStripMenuItem(text);
                it.Padding = new Padding((int)(4 * k), (int)(5 * k), (int)(10 * k), (int)(5 * k));
                if (tag != null) it.Tag = tag;
                if (a != null) it.Click += delegate { try { a(); } catch { } }; else it.Enabled = false;
                menu.Items.Add(it);
                return it;
            };
            headItem = add("NJ-QA" + (ver.Length > 0 ? "  v" + ver : ""), "head", null);
            headItem.Font = new Font(menu.Font, FontStyle.Bold);
            menu.Items.Add(new ToolStripSeparator());
            ToolStripMenuItem open = add("Open NJ-QA", null, ShowHub); open.Font = new Font(menu.Font, FontStyle.Bold);
            add("Restart window", null, RestartHub);
            menu.Items.Add(new ToolStripSeparator());
            add("Go to", "label", null);
            add("Live", null, delegate { GoTo("#/live"); });
            add("Review", null, delegate { GoTo("#/review"); });
            add("History", null, delegate { GoTo("#/history"); });
            add("Settings", null, delegate { GoTo("#/settings"); });
            menu.Items.Add(new ToolStripSeparator());
            add("Open data folder", null, delegate { OpenFolder(data); });
            add("Open logs folder", null, delegate { OpenFolder(Path.Combine(local, "logs")); });
            add("Check for updates", null, delegate { GoTo("#/settings"); });   // Settings holds the update card (the watched folder, the package, the install)
            menu.Items.Add(new ToolStripSeparator());
            notifyItem = add("Notifications", null, ToggleNotify);
            menu.Items.Add(new ToolStripSeparator());
            add("About NJ-QA", null, About);
            add("Quit NJ-QA", null, Quit);
            SyncMenu();
        }

        // refreshed each time the menu opens: the waiting count and the real "notify" setting
        void SyncMenu()
        {
            if (notifyItem != null) notifyItem.Checked = NotifyOn(data);
            if (headItem != null) headItem.Text = "NJ-QA" + (ver.Length > 0 ? "  v" + ver : "") + (needs > 0 ? "  \u00B7  " + needs + " waiting for you" : "");
        }

        void ToggleNotify()
        {
            bool on = !NotifyOn(data);
            if (notifyItem != null) notifyItem.Checked = on;
            ThreadPool.QueueUserWorkItem(delegate { RunCli(home, "set_settings --json \"{\\\"notify\\\":" + (on ? "true" : "false") + "}\"", 8000); });
        }

        static void OpenFolder(string path)
        {
            try { if (Directory.Exists(path)) Process.Start(new ProcessStartInfo("explorer.exe", "\"" + path + "\"") { UseShellExecute = false }); } catch { }
        }

        void About()
        {
            MessageBox.Show("NJ-QA" + (ver.Length > 0 ? " v" + ver : "") + "\nThe watcher that never misses a defect.\n\nTool folder:\n" + home + "\n\nData folder:\n" + data,
                "About NJ-QA", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        // closes the window this exe opened and opens a fresh one (the tick does the second half once the old window is gone)
        void RestartHub()
        {
            if (hwnd != IntPtr.Zero && IsWindow(hwnd)) { PostMessage(hwnd, 0x0010, IntPtr.Zero, IntPtr.Zero); restartPending = true; restartBy = DateTime.UtcNow.AddSeconds(10); }
            else ShowHub();
        }

        // the tray icon set (brand\logo\tray, 16-48 px, drawn for the notification area), by state: 0 idle, 1 a question waits, 2 a code (OTP) waits.
        // Falls back to the app icon with a GDI dot when the set is missing.
        Icon MakeIcon(int state)
        {
            Size sz = SystemInformation.SmallIconSize; if (sz.Width < 16) sz = new Size(16, 16);
            try
            {
                string ico = Path.Combine(home, @"brand\logo\tray\" + (state == 2 ? "tray-otp.ico" : state == 1 ? "tray-need.ico" : "tray.ico"));
                if (File.Exists(ico)) return new Icon(ico, sz);
            }
            catch { }
            return MakeFallbackIcon(state > 0);
        }

        Icon MakeFallbackIcon(bool badge)
        {
            Size sz = SystemInformation.SmallIconSize; if (sz.Width < 16) sz = new Size(16, 16);
            Icon baseIcon = null;
            try { string ico = Path.Combine(home, @"brand\logo\nj-qa.ico"); if (File.Exists(ico)) baseIcon = new Icon(ico, sz); } catch { }
            if (baseIcon == null) { try { baseIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { } }
            if (baseIcon == null) return SystemIcons.Application;
            if (!badge) return baseIcon;
            using (Bitmap bmp = baseIcon.ToBitmap())
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality;   // crisp badge on the exact-size frame (2026-11-17 HD icons)
                int d = Math.Max(6, bmp.Width * 5 / 12);
                using (Brush ring = new SolidBrush(Color.FromArgb(31, 35, 40))) g.FillEllipse(ring, bmp.Width - d - 2, -1, d + 2, d + 2);
                using (Brush dot = new SolidBrush(Color.FromArgb(255, 122, 24))) g.FillEllipse(dot, bmp.Width - d - 1, 0, d, d);
                IntPtr h = bmp.GetHicon();
                Icon made = (Icon)Icon.FromHandle(h).Clone();
                DestroyIcon(h);
                return made;
            }
        }

        void Refresh(bool force)
        {
            trayOn = TrayOn(data);
            CountNeeds(local, out needs, out otps);
            int badge = otps > 0 ? 2 : needs > 0 ? 1 : 0;
            if (force || badge != badgeFor) { badgeFor = badge; ni.Icon = MakeIcon(badge); }
            string tip = "NJ-QA" + (ver.Length > 0 ? " · v" + ver : "");
            if (needs > 0) tip += " · " + needs + " waiting";
            if (tip.Length > 63) tip = tip.Substring(0, 63);
            if (tip != lastTip) { ni.Text = tip; lastTip = tip; }
        }

        // 2026-11-15: Chrome gives an --app window its small favicon, stretched (blurry) on the taskbar. Hand the hub window
        // the .ico at the screen's exact icon sizes (SM_CXICON / SM_CXSMICON follow the DPI); Chrome may reset it, so repeat.
        Icon bigIco, smallIco; IntPtr iconFor = IntPtr.Zero;
        void SetWindowIcon(bool force)
        {
            if (hwnd == IntPtr.Zero || (!force && hwnd == iconFor && tick % 10 != 0)) return;
            try
            {
                string ico = Path.Combine(home, @"brand\logo\nj-qa.ico"); if (!File.Exists(ico)) return;
                if (bigIco == null) bigIco = new Icon(ico, GetSystemMetrics(11), GetSystemMetrics(12));      // SM_CXICON, SM_CYICON
                if (smallIco == null) smallIco = new Icon(ico, GetSystemMetrics(49), GetSystemMetrics(50));  // SM_CXSMICON, SM_CYSMICON
                SendMessage(hwnd, 0x80, (IntPtr)1, bigIco.Handle);    // WM_SETICON, ICON_BIG
                SendMessage(hwnd, 0x80, (IntPtr)0, smallIco.Handle);  // ICON_SMALL
                iconFor = hwnd;
            }
            catch { }
        }

        // 2026-11-17 (Nader: "open in maximum mode"): Chrome ignores --start-maximized once its profile saved a window size, so the window
        // this exe just opened is maximized here, once, when it is first found. A window the user restores later stays as the user left it.
        void Find() { LastHub = IntPtr.Zero; if (FindHub(local, false) && LastHub != IntPtr.Zero) { hwnd = LastHub; openingUntil = DateTime.MinValue; ShowWindow(hwnd, 3); SetForegroundWindow(hwnd); } }   // SW_MAXIMIZE

        void Tick()
        {
            tick++;
            if (tick % 6 == 0) Refresh(false);
            if (showEv.WaitOne(0)) ShowHub();
            if (hwnd == IntPtr.Zero)
            {
                if (DateTime.UtcNow < openingUntil) Find();
                else if (!trayOn) { Done(); return; }
            }
            else if (!IsWindow(hwnd)) { hwnd = IntPtr.Zero; if (!trayOn) { Done(); return; } }
            if (restartPending && (hwnd == IntPtr.Zero || !IsWindow(hwnd) || DateTime.UtcNow > restartBy)) { restartPending = false; if (hwnd == IntPtr.Zero || !IsWindow(hwnd)) { hwnd = IntPtr.Zero; ShowHub(); } }
            // 2026-11-17 (Nader): minimizing keeps the window on the taskbar like any app; only the window's X takes it off (the tray stays)
            SetWindowIcon(false);
        }

        void ShowHub()
        {
            if (hwnd != IntPtr.Zero && IsWindow(hwnd)) { ShowWindow(hwnd, 9); SetForegroundWindow(hwnd); return; }   // SW_RESTORE
            hwnd = IntPtr.Zero;
            if (reopen()) openingUntil = DateTime.UtcNow.AddSeconds(25);
        }

        void GoTo(string hash)
        {
            ShowHub();
            ThreadPool.QueueUserWorkItem(delegate { SendGoto(home, hash); });
        }

        void Quit()
        {
            if (hwnd != IntPtr.Zero && IsWindow(hwnd)) PostMessage(hwnd, 0x0010, IntPtr.Zero, IntPtr.Zero);   // WM_CLOSE: only the window this exe opened
            Done();
        }

        void Done()
        {
            timer.Stop(); ni.Visible = false; ni.Dispose(); menu.Dispose();
            if (TrayMutex != null) { try { TrayMutex.ReleaseMutex(); } catch { } }
            ExitThread();
        }
    }

    static int RunTray(string home, string local, string data, Func<bool> reopen)
    {
        string key = KeyOf(home);
        bool created;
        TrayMutex = new Mutex(true, @"Local\NJQA-tray-" + key, out created);
        if (!created) return 0;   // another exe is already resident for this folder
        EventWaitHandle ev = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\NJQA-show-" + key);
        try { SetProcessDPIAware(); } catch { }   // the tray icon is then drawn at the real size (20/24/32 px on a scaled screen)
        Application.EnableVisualStyles();
        Application.Run(new TrayApp(home, local, data, ev, reopen));
        return 0;
    }

    /** A resident exe for this folder exists: ask it to show the window (a hidden window is invisible to FindHub). */
    static bool SignalResident(string home)
    {
        try
        {
            Mutex m;
            if (!Mutex.TryOpenExisting(@"Local\NJQA-tray-" + KeyOf(home), out m)) return false;
            m.Dispose();
            EventWaitHandle ev = EventWaitHandle.OpenExisting(@"Local\NJQA-show-" + KeyOf(home));
            ev.Set(); ev.Dispose();
            return true;
        }
        catch { return false; }
    }

    [STAThread]
    static int Main(string[] args)
    {
        string go = GoOf(args);
        bool dry = Array.IndexOf(args, "--dry") >= 0;
        bool onlyBrowsers = args.Length > 0 && args[0] == "--browsers";
        string home = Path.GetDirectoryName(Application.ExecutablePath);
        Proto = Root(home, "proto", "njqa") + ":";
        string userProfile = Env("USERPROFILE", Environment.GetFolderPath(Environment.SpecialFolder.UserProfile));
        string local = Env("NJQA_LOCAL", Path.Combine(Env("LOCALAPPDATA", Path.Combine(userProfile, @"AppData\Local")), Root(home, "local", "NJ-QA")));
        string data = Env("NJQA_DATA", AssignedData(local) ?? Path.Combine(userProfile, Root(home, "data", "NJ-QA-data")));
        string hubPage = Path.Combine(home, @"hub\index.html");
        try { Directory.CreateDirectory(Path.Combine(local, "logs")); Directory.CreateDirectory(Path.Combine(local, "live")); } catch { }

        string upd = UpdateOf(args);
        if (upd == "?") { go = "#/settings"; upd = null; }   // no file named: the hub's update card chooses it (in-app picker), no dialog
        if (upd != null) return StartUpdate(home, local, upd, dry);

        if (!onlyBrowsers && !dry && SignalResident(home)) { if (go != null) SendGoto(home, go); EnsureBridge(home); return 0; }   // tray mode: the resident exe shows the window (even a hidden one)
        if (!onlyBrowsers && !dry && go != null && HubOpen(local)) { SendGoto(home, go); FocusExisting(local); EnsureBridge(home); return 0; }
        if (!onlyBrowsers && !dry && FocusExisting(local)) { EnsureBridge(home); return 0; }
        List<Browser> list = Detect();
        string progId, def = DefaultBrowserId(out progId), chosen = ChosenId(data), wanted, reason;
        Browser use = Pick(list, chosen, def, out wanted, out reason);
        WriteBrowsers(local, list, def, progId, chosen, use, wanted, reason);
        if (onlyBrowsers) return 0;

        // a page being rewritten (an update, an editor's save) can be absent for a moment: wait up to 3 s before calling it missing
        for (int i = 0; i < 30 && !File.Exists(hubPage); i++) System.Threading.Thread.Sleep(100);
        if (!File.Exists(hubPage))
        {
            MessageBox.Show("NJ-QA could not find its page (hub\\index.html) next to NJ-QA.exe.\nIf you just updated or unzipped the folder, try again in a moment; otherwise re-extract the NJ-QA folder and run setup.cmd.", "NJ-QA", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 2;
        }
        if (!dry) { WaitBridge(home); Freshen(home); }

        string json = "{\"v\":1,\"live\":" + JsonStr(new Uri(Path.Combine(local, "live") + "\\").AbsoluteUri)
                    + ",\"data\":" + JsonStr(data) + ",\"user\":" + JsonStr(Environment.UserName) + (go != null ? ",\"go\":" + JsonStr(go) : "") + "}";
        string url = new Uri(hubPage).AbsoluteUri + "#boot=" + Uri.EscapeDataString(json);
        string profile = use == null ? "" : Path.Combine(local, "profile-" + use.Id);
        string flags = " --no-first-run --no-default-browser-check --start-maximized --autoplay-policy=no-user-gesture-required";

        if (dry)
        {
            File.WriteAllText(Path.Combine(local, @"logs\launch-dry.txt"),
                "browser=" + (use == null ? "default" : use.Id) + "\r\nexe=" + (use == null ? "" : use.Exe) + "\r\nprofile=" + profile
                + "\r\ntray=" + (TrayOn(data) ? "on" : "off") + "\r\nfell_back=" + (reason ?? "") + "\r\nurl=" + url + "\r\n", new UTF8Encoding(false));
            return 0;
        }

        Func<string, bool> launch = delegate (string g)
        {
            string u = g == go ? url : new Uri(hubPage).AbsoluteUri + "#boot=" + Uri.EscapeDataString(json.Replace(",\"go\":" + JsonStr(go), ""));
            try
            {
                if (use != null)
                    Process.Start(use.Exe, "--app=\"" + u + "\" --user-data-dir=\"" + profile + "\"" + flags);
                else
                    Process.Start(new ProcessStartInfo(u) { UseShellExecute = true }); // no Chromium browser at all: default browser, no app window
                return true;
            }
            catch (Exception e)
            {
                MessageBox.Show("Could not start the browser:\n" + e.Message, "NJ-QA", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return false;
            }
        };
        if (!launch(go)) return 3;
        if (use != null && !TrayOn(data))   // without the tray this exe exits now: maximize the new window first (up to 15 s)
            for (int i = 0; i < 75; i++) { System.Threading.Thread.Sleep(200); LastHub = IntPtr.Zero; if (FindHub(local, false) && LastHub != IntPtr.Zero) { ShowWindow(LastHub, 3); break; } }
        // tray mode (Settings, default on; only with an app window, i.e. a Chromium browser): stay resident with the tray icon
        if (use != null && TrayOn(data))
        {
            try { return RunTray(home, local, data, delegate { WaitBridge(home); Freshen(home); return launch(null); }); }
            catch (Exception ex) { try { File.WriteAllText(Path.Combine(local, @"logs\tray-error.txt"), ex.ToString(), new UTF8Encoding(false)); } catch { } return 0; }   // the window is open already: a tray failure never stops NJ-QA
        }
        return 0;
    }
}
