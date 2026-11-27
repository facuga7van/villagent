# Task 20b: the live gate of the transparent overlay window (plan Chunk 5, "Notebook flow").
# Runs in the interactive session of the notebook (schtasks /it), never over ssh alone and never on the author's PC.
# Opens a maximized text window of its own as the window below (Notepad in the plan, see the setup comment), seeds %APPDATA%\aldea with two shells, starts the app with
# ALDEA_LOG=1 ALDEA_GATE=1 (never ALDEA_AUTO, never DevTools) and drives it with real input: SetCursorPos + mouse_event,
# keybd_event / SendKeys, GetForegroundWindow, GetWindowLongPtr and CopyFromScreen. Everything lands in -Out:
# probe.log (timeline), results.json (one entry per gate item), PNG evidence, events.log (the app's own log).
#   -Gates layout   only boots and saves layout.png with the click points (check them before a full run)
#   -Gates FS       Task 29: a borderless fullscreen window hides the island, closing it brings it back
#   -Gates all      every item, in an order that keeps the destructive ones last (G12 hides, G4 kills the renderer)
# Since Task 23b the app has no ALDEA_GATE (F6-F10): G8's F9, G10, G12 and G13 need a build that still has it (the G12
# re-test ran on a throwaway WIP build of 23b, see the gate doc), or a new trigger (Task 28b's tray for G12).
# ponytail: the click points come from app.css's gate layout (title 24 px, gap 15vh, village 30vh); Task 31 replaces them
param(
  [string]$Repo = 'C:\aldea-gate',
  [string]$Out = 'C:\aldea-gate\out',
  [string[]]$Gates = @('all'),
  # where on the window's width the gap / strip / outside clicks land (the notebook has stuck Docker frames over the left 80%)
  [double]$XFrac = 0.86
)
$ErrorActionPreference = 'Stop'
$Gates = $Gates -split ',' # powershell -File passes 'G1,G2' as one string

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging;
using System.Runtime.InteropServices; using System.Text;
public static class W {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtrW(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool GetLayeredWindowAttributes(IntPtr h, out uint key, out byte alpha, out uint flags);
  // the layered alpha Electron's setOpacity sets (LWA_ALPHA = 2); 255 without one; -1 before the first setOpacity
  // (a transparent Electron window isn't alpha-layered until then: the call fails)
  public static int Alpha(IntPtr h) { uint k, f; byte a; if (!GetLayeredWindowAttributes(h, out k, out a, out f)) return -1; return (f & 2) != 0 ? a : 255; }
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int s);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
  public static string Cls(IntPtr h) { var s = new StringBuilder(256); GetClassNameW(h, s, 256); return s.ToString(); }
  public static string Title(IntPtr h) { var s = new StringBuilder(256); GetWindowTextW(h, s, 256); return s.ToString(); }
  public static int Cloaked(IntPtr h) { int v; return DwmGetWindowAttribute(h, 14, out v, 4) == 0 ? v : -1; }
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT v, int s);
  // the visible bounds (GetWindowRect adds an opaque window's invisible resize borders)
  public static RECT Frame(IntPtr h) { RECT r; DwmGetWindowAttribute(h, 9, out r, 16); return r; }
  public static List<IntPtr> Wins(uint pid, string cls) {
    var r = new List<IntPtr>();
    EnumWindows((h, l) => { if (IsWindowVisible(h) && (pid == 0 || Pid(h) == pid) && (string.IsNullOrEmpty(cls) || Cls(h) == cls)) r.Add(h); return true; }, IntPtr.Zero);
    return r;
  }
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
  [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr d, int x, int y, int w, int h, IntPtr s, int sx, int sy, uint op);
  // SRCCOPY | CAPTUREBLT: layered / composited windows are in the capture too (CopyFromScreen refuses the flag)
  public static Bitmap Shot(int x, int y, int w, int h) {
    var b = new Bitmap(w, h, PixelFormat.Format32bppArgb);
    using (var g = Graphics.FromImage(b)) {
      var dst = g.GetHdc(); var src = GetDC(IntPtr.Zero);
      BitBlt(dst, 0, 0, w, h, src, x, y, 0x40CC0020);
      ReleaseDC(IntPtr.Zero, src); g.ReleaseHdc(dst);
    }
    return b;
  }
  public static int[] Px(Bitmap b) {
    var d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    var a = new int[b.Width * b.Height]; Marshal.Copy(d.Scan0, a, 0, a.Length); b.UnlockBits(d); return a;
  }
  static int D(int a, int c) { return Math.Abs(((a >> 16) & 255) - ((c >> 16) & 255)) + Math.Abs(((a >> 8) & 255) - ((c >> 8) & 255)) + Math.Abs((a & 255) - (c & 255)); }
  public static double MeanDiff(Bitmap a, Bitmap b) { var x = Px(a); var y = Px(b); long s = 0; for (int i = 0; i < x.Length; i++) s += D(x[i], y[i]); return s / (3.0 * x.Length); }
  // the smallest mean difference of b shifted by up to r px against a (the two windows' crops are never pixel-aligned)
  public static string BestDiff(Bitmap a, Bitmap b, int r) {
    var x = Px(a); var y = Px(b); int w = Math.Min(a.Width, b.Width) - 2 * r, h = Math.Min(a.Height, b.Height) - 2 * r;
    double best = 1e9; int bx = 0, by = 0;
    for (int dy = -r; dy <= r; dy++) for (int dx = -r; dx <= r; dx++) {
      long s = 0;
      for (int j = 0; j < h; j++) for (int i = 0; i < w; i++) s += D(x[(j + r) * a.Width + i + r], y[(j + r + dy) * b.Width + i + r + dx]);
      double m = s / (3.0 * w * h); if (m < best) { best = m; bx = dx; by = dy; }
    }
    return Math.Round(best, 3) + " at " + bx + "," + by;
  }
  public static int Distinct(Bitmap b) { var h = new HashSet<int>(); foreach (var p in Px(b)) h.Add(p & 0xFFFFFF); return h.Count; }
  // pixels whose channels spread more than thr: ClearType fringes on white-on-dark text (grayscale AA stays near-gray)
  public static int Chroma(Bitmap b, int thr) { int n = 0; foreach (var p in Px(b)) { int r = (p >> 16) & 255, g = (p >> 8) & 255, c = p & 255; if (Math.Max(r, Math.Max(g, c)) - Math.Min(r, Math.Min(g, c)) > thr) n++; } return n; }
  public static double Near(Bitmap b, int rgb, int tol) { var a = Px(b); int n = 0; foreach (var p in a) if (D(p, rgb) <= tol) n++; return (double)n / a.Length; }
  // column runs that differ from bg (the strip's name and marks), split where the gap is wider than `gap`
  public static List<int[]> Clusters(Bitmap b, int bg, int tol, int gap) {
    var a = Px(b); var r = new List<int[]>(); int start = -1, last = -1000;
    for (int x = 0; x < b.Width; x++) {
      bool ink = false; for (int y = 0; y < b.Height && !ink; y++) ink = D(a[y * b.Width + x], bg) > tol;
      if (!ink) continue;
      if (x - last > gap) { if (start >= 0) r.Add(new[] { start, last }); start = x; }
      last = x;
    }
    if (start >= 0) r.Add(new[] { start, last });
    return r;
  }
  public static Bitmap Zoom(Bitmap b, int k) {
    var z = new Bitmap(b.Width * k, b.Height * k);
    using (var g = Graphics.FromImage(z)) { g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor; g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half; g.DrawImage(b, 0, 0, z.Width, z.Height); }
    return z;
  }
}
'@
[W]::SetProcessDpiAwarenessContext([IntPtr]-4) | Out-Null # per-monitor v2: every coordinate below is a physical pixel
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
try { Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes } catch {}

New-Item -ItemType Directory -Force $Out | Out-Null
$LogF = "$Out\events.log"; $ProbeLog = "$Out\probe.log"
$G = [ordered]@{}
$Z = [UIntPtr]::Zero
$BG = 0x181425; $BORDER = 0x3a4466 # theme.css --bg, --border
$scr = [Windows.Forms.Screen]::PrimaryScreen.Bounds
$Full = @{ x = $scr.X; y = $scr.Y; w = $scr.Width; h = $scr.Height }
$work = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$Taskbar = @{ x = 0; y = $work.Bottom; w = $scr.Width; h = $scr.Bottom - $work.Bottom }
$el = $null; $ref = $null; $myNotepad = @(); $npPid = 0; $ud = "$env:APPDATA\aldea"

function Now { [DateTimeOffset]::Now.ToUnixTimeMilliseconds() }
function Say($s) { $l = "$(Now) $s"; Add-Content $ProbeLog $l; Write-Output $l }
function On($g) { ($Gates -contains 'all') -or ($Gates -contains $g) }
function Rec($k, $v, $ev) { $G[$k] = [ordered]@{ result = $v; evidence = $ev }; Say "$k $v $($ev | ConvertTo-Json -Compress -Depth 6)" }
function Ms($n) { Start-Sleep -Milliseconds $n }
function Box($x, $y, $w, $h) { @{ x = [int]$x; y = [int]$y; w = [int]$w; h = [int]$h } }
function Pt($x, $y) { @{ x = [int]$x; y = [int]$y } }
function Snap($name, $b) { $bmp = [W]::Shot($b.x, $b.y, [math]::Min($b.w, $scr.Right - $b.x), [math]::Min($b.h, $scr.Bottom - $b.y)); if ($name) { $bmp.Save("$Out\$name.png") }; $bmp }
function Crop($bmp, $b) { # clamped: the window is 2 px wider than the screen
  $rc = [Drawing.Rectangle]::Intersect((New-Object Drawing.Rectangle $b.x, $b.y, $b.w, $b.h), (New-Object Drawing.Rectangle 0, 0, $bmp.Width, $bmp.Height))
  $bmp.Clone($rc, $bmp.PixelFormat)
}
function R2($n) { [math]::Round($n, 2) }

# input: an absolute mouse_event move (the low-level hook `forward` depends on sees it), then SetCursorPos for the exact pixel
function MouseTo($p) {
  [W]::mouse_event(0x8001, [int][math]::Round($p.x * 65535 / ($scr.Width - 1)), [int][math]::Round($p.y * 65535 / ($scr.Height - 1)), 0, $Z)
  [W]::SetCursorPos($p.x, $p.y) | Out-Null
}
function Click($p, $wait = 400) { MouseTo $p; Ms $wait; [W]::mouse_event(2, 0, 0, 0, $Z); Ms 40; [W]::mouse_event(4, 0, 0, 0, $Z) }
function RClick($p, $wait = 400) { MouseTo $p; Ms $wait; [W]::mouse_event(8, 0, 0, 0, $Z); Ms 40; [W]::mouse_event(0x10, 0, 0, 0, $Z) }
# keys go only to the window we mean: a stray Enter in someone else's dialog is how the first run opened the Store
function Keys($s, $to) { $f = Fg; if ($f.who -ne $to) { Say "keys-skipped $s (fg $($f.who) $($f.title), wanted $to)"; return }; [Windows.Forms.SendKeys]::SendWait($s) }
function Vk([byte[]]$down) { foreach ($k in $down) { [W]::keybd_event($k, 0, 0, $Z); Ms 30 }; [array]::Reverse($down); foreach ($k in $down) { [W]::keybd_event($k, 0, 2, $Z); Ms 30 } }
function Fg() {
  $h = [W]::GetForegroundWindow(); $p = [W]::Pid($h)
  $n = (Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName
  $who = if ($el -and $p -eq $el.Id) { 'ours' } elseif ($p -eq $npPid) { 'below' } else { $n }
  [ordered]@{ who = $who; pid = $p; cls = [W]::Cls($h); title = [W]::Title($h) }
}
function Ex($h) {
  $v = [W]::GetWindowLongPtrW($h, -20).ToInt64(); $f = @()
  $bits = [ordered]@{ TOPMOST = 0x8; TRANSPARENT = 0x20; TOOLWINDOW = 0x80; NOREDIRECTIONBITMAP = 0x200000; APPWINDOW = 0x40000; LAYERED = 0x80000; NOACTIVATE = 0x8000000 }
  foreach ($k in $bits.GetEnumerator()) { if ($v -band $k.Value) { $f += $k.Key } }
  '0x{0:X} {1}' -f $v, ($f -join '|')
}
function LogSince($t) {
  if (!(Test-Path $LogF)) { return @() }
  @(Get-Content $LogF | ForEach-Object { if ($_ -match '^(\d+) (.*)$' -and [int64]$Matches[1] -ge $t) { [pscustomobject]@{ t = [int64]$Matches[1]; s = $Matches[2] } } })
}
function LogHas($t, $re) { @(LogSince $t | Where-Object { $_.s -match $re }) }
function WaitLog($t, $re, $ms = 5000) { $end = (Now) + $ms; while ((Now) -lt $end) { $m = @(LogHas $t $re); if ($m.Count) { return $m }; Ms 100 }; @() }
# the keys a PTY got since t, decoded from `input <id> <json>`
function Typed($t) { -join (LogSince $t | ForEach-Object { if ($_.s -match '^input \S+ (".*")$') { $Matches[1] | ConvertFrom-Json } }) }
# the below window's text (mirrored to a file every 200 ms)
function NoteText() { Ms 600; [IO.File]::ReadAllText($below) }
function RowOf($text, $m) { $i = 0; foreach ($l in $text -split "`n") { $i++; if ($l.Contains($m)) { return $i } }; 0 }
function TaskbarNames() {
  try {
    $ae = [Windows.Automation.AutomationElement]
    $tb = $ae::RootElement.FindFirst([Windows.Automation.TreeScope]::Children, (New-Object Windows.Automation.PropertyCondition($ae::ClassNameProperty, 'Shell_TrayWnd')))
    @($tb.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition) | ForEach-Object { $_.Current.Name } | Where-Object { $_ -match 'Aldea|Electron|Villagent' })
  } catch { @("uia-error: $($_.Exception.Message)") }
}
function AltTab($name) { [W]::keybd_event(0x12, 0, 0, $Z); Ms 80; Vk 0x09; Ms 900; Snap $name $Full | Out-Null; Vk 0x1B; Ms 80; [W]::keybd_event(0x12, 0, 2, $Z); Ms 400 }
# Electron draws context menus as its own popup windows (not #32768): any other visible window of our process
function Menus() { @([W]::Wins($el.Id, $null) | Where-Object { $_ -ne $h } | ForEach-Object { $r = New-Object W+RECT; [W]::GetWindowRect($_, [ref]$r) | Out-Null; "$($r.L),$($r.T)-$($r.R),$($r.B)" }) }
function Cursor() { $c = New-Object W+POINT; [W]::GetCursorPos([ref]$c) | Out-Null; "$($c.X),$($c.Y)" }
# G2's check, reusable (G12, G15, G4): a click on the gap must activate Notepad and move its caret; a click on the
# opaque strip must not (the next marker lands right after the first one)
function ClickThrough($a, $b, $opaque) {
  Click $Pts.gap; Ms 400; $fa = Fg; Keys $a 'below'
  Click $opaque; Ms 400; $fb = Fg; Keys $b 'below'
  $txt = NoteText
  [ordered]@{ fgAfterGap = $fa.who; fgAfterOpaque = $fb.who; gapLanded = $txt.Contains($a); rowA = RowOf $txt $a; rowB = RowOf $txt $b; adjacent = $txt.Contains("$a$b") }
}

try {
  Remove-Item "$Out\*" -Recurse -Force -ErrorAction SilentlyContinue
  Say "probe gates=$($Gates -join ',') screen=$($scr.Width)x$($scr.Height) work=$($work) taskbar=$($Taskbar.y)+$($Taskbar.h)"
  $mem = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB
  if ($mem -lt 1.5) { throw "free RAM $([math]::Round($mem,2)) GB < 1.5" }

  # ---- the window below: a maximized text window of our own, full of numbered rows ----
  # ponytail: the plan says Notepad; Windows 11 Notepad restores session tabs and unsaved buffers (it polluted the author's
  # Notepad and fooled the caret checks on the first runs), so the probe owns this one. Same role: a normal, focusable
  # window whose caret shows where a click landed; its text is mirrored to below-live.txt every 200 ms
  $below = "$Out\below-live.txt"
  Set-Content "$Out\below.ps1" @'
param($Out)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$f = New-Object Windows.Forms.Form -Property @{ Text = 'aldea-gate-below'; WindowState = 'Maximized'; BackColor = 'White' }
$t = New-Object Windows.Forms.TextBox -Property @{ Multiline = $true; Dock = 'Fill'; WordWrap = $false; ScrollBars = 'Vertical'; HideSelection = $false }
$t.Font = New-Object Drawing.Font 'Consolas', 11
$t.Text = (1..150 | ForEach-Object { 'row {0:000} | the window below the overlay: this text must show through the transparent gap. ######## @@@@' -f $_ }) -join "`r`n"
$f.Controls.Add($t)
$tm = New-Object Windows.Forms.Timer -Property @{ Interval = 200 }
$tm.Add_Tick({ [IO.File]::WriteAllText("$Out\below-live.txt", $t.Text) })
$f.Add_Shown({ $t.SelectionStart = 0; $t.SelectionLength = 0; $tm.Start() })
[Windows.Forms.Application]::Run($f)
'@
  $bp = Start-Process powershell.exe -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', "`"$Out\below.ps1`"", '-Out', "`"$Out`"" -PassThru
  $myNotepad = @($bp.Id)
  $nh = $null
  for ($i = 0; $i -lt 75 -and !$nh; $i++) { Ms 200; $nh = [W]::Wins($bp.Id, $null) | Where-Object { [W]::Title($_) -eq 'aldea-gate-below' } | Select-Object -First 1 }
  if (!$nh) { throw 'no below window' }
  $np = @{ MainWindowHandle = $nh }; $npPid = $bp.Id
  [W]::ShowWindow($nh, 3) | Out-Null; Ms 800
  Click (Pt ($scr.Width * 0.86) 300); Ms 800 # a task process may not SetForegroundWindow: a click activates it
  $before = Snap 'before' $Full
  Say "below pid=$npPid fg=$((Fg).who)"

  # ---- seed: one group, two shells (t1 active, t2 dormido) ----
  if ((Test-Path $ud) -and !(Test-Path "$ud\.gate-seed")) { throw "$ud exists and is not ours: refusing to touch it" }
  New-Item -ItemType Directory -Force $ud | Out-Null; Set-Content "$ud\.gate-seed" 'Task 20b probe'
  $seed = @{ version = 1; groups = @(@{ id = 'g1'; name = 'G'; color = '#E69F00'; building = 'granja'; order = 0 })
    terminals = @(@{ id = 't1'; group = 'g1'; order = 0; kind = 'shell'; cwd = $Repo; label = $null; sessionId = $null }, @{ id = 't2'; group = 'g1'; order = 1; kind = 'shell'; cwd = $Repo; label = $null; sessionId = $null })
    ui = @{ active = 't1'; language = 'es' } }
  [IO.File]::WriteAllText("$ud\aldea.json", ($seed | ConvertTo-Json -Depth 5))

  # ---- the app ----
  $env:ALDEA_LOG = '1'; $env:ALDEA_GATE = '1'; $env:ALDEA_LOGDIR = $Out
  foreach ($v in 'ALDEA_AUTO', 'ALDEA_DEVTOOLS') { Remove-Item "env:$v" -ErrorAction SilentlyContinue }
  $t0 = Now
  $el = Start-Process "$Repo\node_modules\electron\dist\electron.exe" -ArgumentList '.' -WorkingDirectory $Repo -PassThru
  $h = [IntPtr]::Zero
  for ($i = 0; $i -lt 100 -and $h -eq [IntPtr]::Zero; $i++) { Ms 200; $h = [W]::Wins($el.Id, $null) | Where-Object { [W]::Title($_) -like 'Aldea*' } | Select-Object -First 1; if (!$h) { $h = [IntPtr]::Zero } }
  if ($h -eq [IntPtr]::Zero) { throw 'no Aldea window' }
  if (!@(WaitLog $t0 '^spawn t1 ' 15000).Count) { throw 't1 never spawned' }
  Ms 2500
  Say "boot $((LogHas $t0 '^(boot|win32|lang) ' | ForEach-Object s) -join ' / ')"

  # ---- layout (app.css gate layout, in physical px) ----
  $r = New-Object W+RECT; [W]::GetWindowRect($h, [ref]$r) | Out-Null
  Say "window h=$h rect=$($r.L),$($r.T),$($r.R),$($r.B) vis=$([W]::IsWindowVisible($h))"
  $L = $r.L; $Top = $r.T; $Wd = $r.R - $r.L; $Ht = $r.B - $r.T; $s = [W]::GetDpiForWindow($h) / 96
  $vTop = $Top + $Ht - [math]::Round(0.3 * $Ht); $gapTop = $vTop - [math]::Round(0.15 * $Ht); $cx = $L + [int]($Wd * $XFrac)
  $Pts = @{
    gap = Pt $cx ($vTop - 0.075 * $Ht)
    terms = Pt $cx (($Top + 24 * $s + $gapTop - 6 * $s) / 2)
    divider = Pt $cx ($gapTop - 3 * $s)
    strip = Pt ($L + [int]($Wd * 0.55)) ($vTop + 14 * $s) # empty strip, clear of the notebook's Docker toast
    outside = Pt $cx ($Top - 120 * $s)
  }
  $TermsBox = Box ($L + 8 * $s) ($Top + 30 * $s) ($Wd - 16 * $s) ($gapTop - 12 * $s - ($Top + 30 * $s))
  $GapBox = Box $L ($gapTop + 4 * $s) $Wd (0.15 * $Ht - 8 * $s)
  $band = Snap $null (Box $L ($vTop + 7 * $s) (420 * $s) (14 * $s))
  $cl = [W]::Clusters($band, $BG, 60, [int](9 * $s))
  if ($cl.Count -ge 3) { $Pts.gname = Pt ($L + ($cl[0][0] + $cl[0][1]) / 2) $Pts.strip.y; $Pts.mark1 = Pt ($L + ($cl[1][0] + $cl[1][1]) / 2) $Pts.strip.y; $Pts.mark2 = Pt ($L + ($cl[2][0] + $cl[2][1]) / 2) $Pts.strip.y; $est = $false }
  else { $Pts.gname = Pt ($L + 16 * $s) $Pts.strip.y; $Pts.mark1 = Pt ($L + 42 * $s) $Pts.strip.y; $Pts.mark2 = Pt ($L + 76 * $s) $Pts.strip.y; $est = $true }
  $shot = Snap $null $Full; $gr = [Drawing.Graphics]::FromImage($shot)
  foreach ($k in $Pts.Keys) { $p = $Pts[$k]; $gr.FillRectangle([Drawing.Brushes]::Red, $p.x - 4, $p.y - 4, 9, 9); $gr.DrawString($k, (New-Object Drawing.Font 'Arial', 14), [Drawing.Brushes]::Red, $p.x + 8, $p.y - 10) }
  foreach ($b in $TermsBox, $GapBox) { $gr.DrawRectangle([Drawing.Pens]::Magenta, $b.x, $b.y, $b.w, $b.h) }
  $gr.Dispose(); $shot.Save("$Out\layout.png")
  $layout = [ordered]@{ window = "$L,$Top ${Wd}x$Ht"; scale = $s; clusters = @($cl | ForEach-Object { "$($_[0])-$($_[1])" }); marksEstimated = $est; points = $Pts; ex = Ex $h }
  Say "layout $($layout | ConvertTo-Json -Compress -Depth 4)"

  if (On 'G1') {
    $g1 = Snap 'g1-full' $Full
    $a = Crop $before $GapBox; $b = Crop $g1 $GapBox; $b.Save("$Out\g1-gap.png")
    $d = [W]::MeanDiff($a, $b); $n = [W]::Distinct($b); $white = [W]::Near($b, 0xFFFFFF, 30)
    Rec 'G1' $(if ($d -lt 4 -and $n -gt 8) { 'PASS' } else { 'FAIL' }) ([ordered]@{ gapVsBeforeMeanDiff = R2 $d; gapDistinctColors = $n; gapWhiteFraction = R2 $white; shots = 'before.png, g1-full.png, g1-gap.png' })
  }

  if (On 'G2') {
    $t = Now; $c = ClickThrough 'zzA' 'zzB' $Pts.strip
    $c.focusableLines = @(LogHas $t '^focusable' | ForEach-Object s)
    Rec 'G2' $(if ($c.fgAfterGap -eq 'below' -and $c.gapLanded -and $c.adjacent) { 'PASS' } else { 'FAIL' }) $c
    Rec 'G7' $(if ($c.fgAfterOpaque -eq 'below' -and !$c.focusableLines.Count) { 'PASS' } else { 'FAIL' }) ([ordered]@{ fgAfterIslandClick = $c.fgAfterOpaque; focusableLines = $c.focusableLines })
  }

  if (On 'G3') {
    $trials = @(); $okAt = $null
    foreach ($d in 0, 16, 50, 150, 400) {
      MouseTo $Pts.gap; Ms 500
      $t = Now; MouseTo $Pts.mark2; if ($d) { Ms $d }
      [W]::mouse_event(2, 0, 0, 0, $Z); Ms 40; [W]::mouse_event(4, 0, 0, 0, $Z)
      $sp = @(WaitLog $t '^spawn t2 ' 2500)
      $ig = LogHas $t '^ignore 0' | Select-Object -First 1
      $trials += [ordered]@{ delayMs = $d; switched = [bool]$sp.Count; ignore0AfterMs = $(if ($ig) { $ig.t - $t } else { $null }) }
      if ($sp.Count) { $okAt = $d; break }
    }
    Snap 'g3-after' $Full | Out-Null
    Rec 'G3' $(if ($null -ne $okAt -and $okAt -le 150) { 'PASS' } else { 'FAIL' }) ([ordered]@{ firstWorkingDelayMs = $okAt; trials = $trials })
  }

  if ((On 'G5') -or (On 'G8')) {
    $t = Now; Click $Pts.terms; Ms 600; $fgT = Fg
    $focusLines = @(LogHas $t '^focusable' | ForEach-Object s)
    Keys 'dir C:\Windows\System32 -Recurse -ErrorAction SilentlyContinue{ENTER}' 'ours'; Ms 150
    $frames = @(); $prev = $null; $moving = 0
    for ($i = 0; $i -lt 8; $i++) {
      $f = Snap "g5-frame$i" $TermsBox
      $fr = [ordered]@{ bgFraction = R2 ([W]::Near($f, $BG, 12)); blackFraction = R2 ([W]::Near($f, 0, 12)); distinct = [W]::Distinct($f) }
      if ($prev) { $fr.diffPrev = R2 ([W]::MeanDiff($prev, $f)); if ($fr.diffPrev -gt 0.3) { $moving++ } }
      $frames += $fr; $prev = $f; Ms 120
    }
    Keys '^c' 'ours'; Ms 800
    $ok5 = $moving -ge 2 -and !($frames | Where-Object { $_.bgFraction -lt 0.2 -or $_.bgFraction -gt 0.999 -or $_.blackFraction -gt 0.3 })
    $err = @(LogHas $t '^renderer:' | ForEach-Object s)
    Rec 'G5' $(if ($ok5 -and !$err.Count) { 'PASS' } else { 'FAIL' }) ([ordered]@{ framesThatMoved = $moving; frames = $frames; rendererErrors = $err })
    # G6 needs the app's own text too: the first rows of the terminal at 400%
    $appText = Snap 'g6-app' (Box ($L + 4 * $s) ($Top + 26 * $s) (560 * $s) (120 * $s)); ([W]::Zoom($appText, 4)).Save("$Out\g6-app-400.png")

    # G8: keyboard in xterm, blur -> not focusable, F9 -> Notepad back in front
    $t = Now; Keys 'echo g8probe{ENTER}' 'ours'; Ms 700
    $typed = Typed $t
    $t = Now; Click $Pts.gap; Ms 700; $fgBlur = Fg; $blur = @(LogHas $t '^focusable' | ForEach-Object s)
    $t = Now; Click $Pts.terms; Ms 700; $fgRe = Fg
    Keys '{F9}' 'ours'; Ms 900; $fgF9 = Fg; $f9 = @(LogHas $t '^(gate F9|restore|focusable)' | ForEach-Object s)
    $ok8 = $fgT.who -eq 'ours' -and $typed.Contains('echo g8probe') -and ($blur -contains 'focusable 0') -and $fgBlur.who -eq 'below' -and ($f9 -contains 'restore ok') -and $fgF9.who -eq 'below'
    Rec 'G8' $(if ($ok8) { 'PASS' } else { 'FAIL' }) ([ordered]@{ fgAfterTermsClick = $fgT; focusLines = $focusLines; ptyGot = $typed; fgAfterBlur = $fgBlur.who; blurLines = $blur; fgAfterSecondClick = $fgRe.who; f9Lines = $f9; fgAfterF9 = $fgF9 })
  }

  if (On 'G9') {
    $fg = Fg; Snap 'g9-taskbar' $Taskbar | Out-Null; AltTab 'g9-alttab'
    Rec 'G9' 'SEE' ([ordered]@{ fg = $fg.who; ex = Ex $h; taskbarUia = TaskbarNames; shots = 'g9-taskbar.png, g9-alttab.png' })
    Click $Pts.terms; Ms 700; $fg = Fg
    Snap 'g9b-taskbar' $Taskbar | Out-Null; $ex = Ex $h; $names = TaskbarNames; AltTab 'g9b-alttab'; $fgAfter = Fg
    Rec 'G9b' 'SEE' ([ordered]@{ fg = $fg.who; ex = $ex; taskbarUia = $names; fgAfterAltTabEsc = $fgAfter.who; shots = 'g9b-taskbar.png, g9b-alttab.png' })
  }

  if (On 'G10') {
    if ((Fg).who -ne 'ours') { Click $Pts.terms; Ms 700 }
    $t = Now; $tb0 = Snap 'g10-terms-before' $TermsBox
    Keys '{F6}' 'ours'; Ms 1200
    $win = [ordered]@{ fg = (Fg).who; ex = Ex $h; taskbarUia = TaskbarNames; lines = @(LogHas $t '^(mode|alwaysOnTop|ignore|focusable|skipTaskbar|minimizable)' | ForEach-Object s) }
    Snap 'g10-taskbar-window' $Taskbar | Out-Null; Snap 'g10-window' $Full | Out-Null
    $t2 = Now
    if ((Fg).who -ne 'ours') { Click $Pts.terms; Ms 700 }
    Keys '{F6}' 'ours'; Ms 1200
    $ovl = [ordered]@{ fg = (Fg).who; ex = Ex $h; taskbarUia = TaskbarNames; lines = @(LogHas $t2 '^(mode|alwaysOnTop|ignore|focusable|skipTaskbar|minimizable)' | ForEach-Object s) }
    Snap 'g10-taskbar-overlay' $Taskbar | Out-Null
    $tb1 = Snap 'g10-terms-after' $TermsBox
    Click $Pts.gap; Ms 700; $zs = Snap 'g10-z' $Full
    $termsOverNotepad = R2 ([W]::Near((Crop $zs (Box ($TermsBox.x - $Full.x) ($TermsBox.y - $Full.y) $TermsBox.w $TermsBox.h)), $BG, 12))
    $respawn = @(LogHas $t '^(spawn|exit) ' | ForEach-Object s)
    $ok = $win.ex -notmatch 'TOPMOST' -and @($win.taskbarUia).Count -gt 0 -and $ovl.ex -match 'TOPMOST' -and @($ovl.taskbarUia | Where-Object { $_ -notmatch 'uia-error' }).Count -eq 0 -and !$respawn.Count -and $termsOverNotepad -gt 0.2
    Rec 'G10' $(if ($ok) { 'PASS' } else { 'CHECK' }) ([ordered]@{ window = $win; overlay = $ovl; termsDiffBeforeAfter = R2 ([W]::MeanDiff($tb0, $tb1)); respawnOrExit = $respawn; termsBgFractionOverActiveNotepad = $termsOverNotepad })
  }

  if (On 'G11') {
    $res = [ordered]@{}
    # first, while no menu has run yet: a mouse click on an item (focus taken first): the first item of the strip menu, Nuevo grupo
    Click $Pts.terms; Ms 700; $t = Now; RClick $Pts.strip; Ms 900; $mr = @(Menus) # @(): one menu would unroll to a bare string
    if ($mr.Count) { $m0 = [int[]]($mr[0] -split '[,-]'); $ip = Pt ($m0[0] + 36 + 60 * $s) ($m0[1] + 18 + 27 * $s); MouseTo $ip; Ms 300; $curItem = Cursor; Snap 'g11-item-hover' $Full | Out-Null; [W]::mouse_event(2, 0, 0, 0, $Z); Ms 60; [W]::mouse_event(4, 0, 0, 0, $Z); Ms 1200 }
    $res.mouseItem = [ordered]@{ menuRect = $mr; target = $(if ($ip) { "$($ip.x),$($ip.y)" }); cursorAtClick = $curItem; log = @(LogHas $t '^menu' | ForEach-Object s); note = 'item picked with the mouse: the log must say newGroup' }
    foreach ($mode in 'without', 'with') {
      if ($mode -eq 'with') { Click $Pts.terms; Ms 700 } else { Click $Pts.gap; Ms 500 }
      $t = Now; $fg0 = (Fg).who
      RClick $Pts.strip; Ms 900
      $open = Menus; $cur = Cursor; Snap "g11-$mode-open" $Full | Out-Null; $fgOpen = (Fg).who
      Click $Pts.outside 200; Ms 800
      $after = Menus; $esc = $false
      if ($after.Count) { Vk 0x1B; Ms 500; $esc = $true }
      $res[$mode] = [ordered]@{ fgBefore = $fg0; menuRects = $open; cursor = $cur; fgWhileOpen = $fgOpen; openAfterOutsideClick = $after; neededEsc = $esc; fgAfter = (Fg).who; log = @(LogHas $t '^(menu|focusable|restore)' | ForEach-Object s) }
    }
    # the gate's question is which way works: PASS = with takeFocus first it opens at the cursor, an outside click closes
    # it and a mouse pick lands; 'without' is recorded as is (it decides that menus take focus first)
    $ok = @($res.with.menuRects).Count -and !$res.with.neededEsc -and ($res.mouseItem.log -contains 'menu grass null newGroup')
    Rec 'G11' $(if ($ok) { 'PASS' } else { 'FAIL' }) $res
  }

  if (On 'G13') {
    $res = [ordered]@{}
    $WinBox = Box $L $Top $Wd $Ht
    $divRow = Box ($L + 20 * $s) ($gapTop - 7 * $s) ($Wd - 40 * $s) (8 * $s)
    foreach ($phase in 'shape', 'full') {
      Click $Pts.terms; Ms 700; $t = Now
      $burst = @(); $bm = @()
      for ($i = 0; $i -lt 2; $i++) { $bm += [W]::Shot($WinBox.x, $WinBox.y, $WinBox.w, $WinBox.h) }
      Keys '{F7}' 'ours'
      for ($i = 0; $i -lt 14; $i++) { $bm += [W]::Shot($WinBox.x, $WinBox.y, $WinBox.w, $WinBox.h) }
      $tb = Box ($TermsBox.x - $L) ($TermsBox.y - $Top) $TermsBox.w $TermsBox.h
      $db = Box ($divRow.x - $L) ($divRow.y - $Top) $divRow.w $divRow.h
      for ($i = 0; $i -lt $bm.Count; $i++) {
        $burst += [ordered]@{ i = $i; termsBg = R2 ([W]::Near((Crop $bm[$i] $tb), $BG, 12)); dividerLine = R2 ([W]::Near((Crop $bm[$i] $db), $BORDER, 24)) }
        if ($i -in 0, 1, 3, 8, 15) { $bm[$i].Save("$Out\g13-$phase-$i.png") }
      }
      $res[$phase] = [ordered]@{ frames = $burst; log = @(LogHas $t '^gate' | ForEach-Object s) }
      if ($phase -eq 'shape') {
        # input: the divider (ours, interactive with the full rect) is outside the shape: the click must reach Notepad
        $tc = Now; Click $Pts.divider; Ms 600; $fgd = (Fg).who; Keys 'zzE' 'below'; Ms 200
        $txt = if ($fgd -eq 'below') { NoteText } else { '' }
        $res.dividerClick = [ordered]@{ fg = $fgd; landedInNotepad = $txt.Contains('zzE'); ptyGot = Typed $tc }
      }
    }
    $flick = @($res.shape.frames + $res.full.frames | Where-Object { $_.termsBg -lt 0.2 })
    $clipped = ($res.shape.frames[-1].dividerLine -lt 0.05) -and ($res.shape.frames[0].dividerLine -gt 0.15) -and ($res.full.frames[-1].dividerLine -gt 0.15)
    Rec 'G13' $(if (!$flick.Count -and $clipped -and $res.dividerClick.landedInNotepad) { 'PASS' } else { 'FAIL' }) $res
  }

  if (On 'G15') {
    Click $Pts.terms; Ms 700; $t = Now
    RClick $Pts.gname; Ms 900; $menu = Menus; Snap 'g15-menu' $Full | Out-Null
    # the first item (Nuevo claude) opens pickFolder's modal dialog; keyed into the menu (our window has the keyboard)
    $fgMenu = Fg; Keys '{DOWN}{ENTER}' 'ours'; Ms 2000
    $dlg = @([W]::Wins($el.Id, '#32770')); Snap 'g15-dialog' $Full | Out-Null
    Say "G15 dialog open=$($dlg.Count), waiting 10 s"
    Ms 10000
    $fgD = Fg
    if ($dlg.Count) { if ($fgD.cls -eq '#32770') { Vk 0x1B } else { [W]::PostMessageW($dlg[0], 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null } }
    Ms 1200; $still = @([W]::Wins($el.Id, '#32770')).Count
    $c = ClickThrough 'zzF' 'zzG' $Pts.strip
    $ok = $dlg.Count -and !$still -and $c.fgAfterGap -eq 'below' -and $c.gapLanded -and $c.adjacent
    Rec 'G15' $(if ($ok) { 'PASS' } else { 'FAIL' }) ([ordered]@{ menu = $menu; dialogOpened = $dlg.Count; fgWhileDialog = $fgD.cls; dialogLeft = $still; clickThrough = $c; log = @(LogHas $t '^(menu|rearm|ignore|focusable|restore)' | ForEach-Object s) })
  }

  if (On 'G14') {
    $res = [ordered]@{}
    Click $Pts.gap; Ms 500
    Vk 0x5B; Ms 1500; Snap 'g14-start' $Full | Out-Null; $res.startMenu = [ordered]@{ fg = (Fg).cls; ourVisible = [W]::IsWindowVisible($h) }; Vk 0x1B; Ms 800
    Vk 0x5B, 0x44; Ms 1500; Snap 'g14-wind' $Full | Out-Null
    $res.winD = [ordered]@{ ourVisible = [W]::IsWindowVisible($h); ourIconic = [W]::IsIconic($h); ex = Ex $h; notepadIconic = [W]::IsIconic($np.MainWindowHandle) }
    Vk 0x5B, 0x44; Ms 1500; Snap 'g14-wind-back' $Full | Out-Null; $res.winDBack = [ordered]@{ notepadIconic = [W]::IsIconic($np.MainWindowHandle) }
    Vk 0x5B, 0x11, 0x44; Ms 2000; Snap 'g14-vdesk' $Full | Out-Null; $res.newDesktop = [ordered]@{ ourCloaked = [W]::Cloaked($h); ourVisible = [W]::IsWindowVisible($h) }
    Vk 0x5B, 0x11, 0x73; Ms 2000; Snap 'g14-vdesk-back' $Full | Out-Null; $res.backDesktop = [ordered]@{ ourCloaked = [W]::Cloaked($h) }
    if ([W]::IsIconic($np.MainWindowHandle)) { [W]::ShowWindow($np.MainWindowHandle, 3) | Out-Null }
    if ((Fg).who -ne 'below') { Vk 0x1B; Ms 300 } # a Start menu left open
    Click $Pts.gap; Ms 500
    Rec 'G14' 'SEE' $res
  }

  # last but one: hide/showInactive leaves left clicks dead (see G12's evidence), which would break the gates after it
  # Task 29: a borderless fullscreen window of our own on the island's monitor hides the island within 500 ms (main's
  # 300 ms watcher, the real Win32 probe), and closing it brings the island back without taking the foreground. The
  # maximized window below (it has a caption) must never count as fullscreen
  if (On 'FS') {
    # captures on the notebook miss the probe's own windows (the gate doc's ghost surfaces), so the evidence of "hidden" is the
    # island window's layered alpha (setOpacity) plus the log; the shots are for a person
    $m = [ordered]@{ belowCounted = @(LogHas $t0 '^fullscreen 1').Count; alphaBefore = [W]::Alpha($h) }
    Set-Content "$Out\fs.ps1" @'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$s = [Windows.Forms.Screen]::PrimaryScreen.Bounds
$f = New-Object Windows.Forms.Form -Property @{ Text = 'aldea-gate-fs'; FormBorderStyle = 'None'; StartPosition = 'Manual'; Bounds = $s; BackColor = [Drawing.Color]::FromArgb(0x20, 0x80, 0xC0) }
[Windows.Forms.Application]::Run($f)
'@
    $ts = Now
    $fp = Start-Process powershell.exe -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', "`"$Out\fs.ps1`"" -PassThru
    $myNotepad += $fp.Id
    # the moment it is visible and in front (it usually takes the foreground by itself; else a click, else Alt + SetForegroundWindow)
    $fh = $null; $tf = $null
    for ($i = 0; $i -lt 750 -and !$tf; $i++) {
      if (!$fh) { $fh = [W]::Wins($fp.Id, $null) | Where-Object { [W]::Title($_) -eq 'aldea-gate-fs' } | Select-Object -First 1 }
      if ($fh -and (Fg).pid -eq $fp.Id) { $tf = Now } else { Ms 10 }
      if ($fh -and !$tf -and $i -eq 400) { Click (Pt 20 20) 100 }
      if ($fh -and !$tf -and $i -eq 600) { Vk 0x12; [W]::SetForegroundWindow($fh) | Out-Null }
    }
    $m.fgIsFullscreen = [bool]$tf
    $hid = @(WaitLog $ts '^hide fullscreen$' 3000)
    $m.hideMs = if ($tf -and $hid.Count) { $hid[0].t - $tf } else { $null } # negative: the 300 ms poll saw it before this loop did
    Ms 400
    $m.alphaDuring = [W]::Alpha($h)
    Snap 'fs-on' $Full | Out-Null
    $tc = Now
    Stop-Process -Id $fp.Id -Force
    $sh = @(WaitLog $tc '^show fullscreen$' 3000)
    $m.showMs = if ($sh.Count) { $sh[0].t - $tc } else { $null }
    Ms 600
    $m.alphaAfter = [W]::Alpha($h)
    Snap 'fs-off' $Full | Out-Null
    $m.fgAfter = (Fg).who
    $m.log = @(LogHas $t0 '^(fullscreen|hide|show|focusable|restore|rearm shown|alwaysOnTop)' | ForEach-Object { "$($_.t - $ts) $($_.s)" })
    $ok = $m.belowCounted -eq 0 -and $m.fgIsFullscreen -and $null -ne $m.hideMs -and $m.hideMs -lt 500 -and $m.alphaBefore -in -1, 255 -and $m.alphaDuring -eq 0 `
      -and $null -ne $m.showMs -and $m.showMs -lt 500 -and $m.alphaAfter -eq 255 -and $m.fgAfter -ne 'ours'
    Rec 'FS' $(if ($ok) { 'PASS' } else { 'FAIL' }) $m
  }

  if (On 'G12') {
    Click $Pts.terms; Ms 700; $t = Now; $fg0 = (Fg).who
    Keys '{F8}' 'ours'; Ms 700; $visHidden = [W]::IsWindowVisible($h); $fgHidden = Fg
    Ms 2400; $vis = [W]::IsWindowVisible($h); $fgShown = Fg; $ex = Ex $h
    Snap 'g12-shown' $Full | Out-Null
    $c = ClickThrough 'zzC' 'zzD' $Pts.strip
    # hidden while it had the keyboard, then another app activated: do our pixels still take a left click?
    $tl = Now; Click $Pts.terms; Ms 900; $leftOk = (Fg).who -eq 'ours'; $leftLog = @(LogHas $tl '^focusable' | ForEach-Object s)
    if (!$leftOk) { RClick $Pts.strip; Ms 900; Vk 0x1B; Ms 600; $tr = Now; Click $Pts.terms; Ms 900; $afterMenu = (Fg).who; $leftLog += @(LogHas $tr '^focusable' | ForEach-Object s) } else { $afterMenu = $null }
    $ok = !$visHidden -and $vis -and $fgShown.pid -eq $fgHidden.pid -and $ex -match 'TOPMOST' -and $c.fgAfterGap -eq 'below' -and $c.gapLanded -and $c.adjacent -and $leftOk
    Rec 'G12' $(if ($ok) { 'PASS' } else { 'FAIL' }) ([ordered]@{ fgBefore = $fg0; visibleWhileHidden = $visHidden; fgWhileHidden = $fgHidden.who; visibleAfter = $vis; fgAfterShow = $fgShown.who; ex = $ex; clickThrough = $c; termsLeftClickTakesFocus = $leftOk; fgAfterRightClickThenLeft = $afterMenu; focusLines = $leftLog; log = @(LogHas $t '^(gate|rearm|ignore|hide|show|focusable|restore|alwaysOnTop|wm )' | ForEach-Object s) })
    Click $Pts.gap; Ms 500
  }

  if (On 'G4') {
    Click $Pts.gap; Ms 500
    $t = Now; MouseTo $Pts.strip; Ms 700; $inter = @(LogHas $t '^ignore 0').Count
    $rend = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($el.Id)" | Where-Object { $_.CommandLine -match '--type=renderer' }
    foreach ($p in $rend) { Stop-Process -Id $p.ProcessId -Force }
    Ms 2000; Snap 'g4-dead' $Full | Out-Null
    $re = @(LogHas $t '^(rearm|ignore)' | ForEach-Object s)
    $c = ClickThrough 'zzH' 'zzI' $Pts.strip
    $ok = $inter -and $c.fgAfterGap -eq 'below' -and $c.gapLanded -and !$c.adjacent -and $c.rowB -gt 0
    Rec 'G4' $(if ($ok) { 'PASS' } else { 'FAIL' }) ([ordered]@{ interactiveBeforeKill = [bool]$inter; killed = @($rend | ForEach-Object ProcessId); log = $re; clickThrough = $c; note = 'PASS = the click on the formerly opaque strip moved the Notepad caret (not adjacent)' })
  }

  # ---- G6: the same text in a transparent and an opaque Electron window (WebGL xterm, same opts as terminals.js) ----
  if (On 'G6') {
    if ($el -and !$el.HasExited) { & taskkill.exe /T /F /PID $el.Id | Out-Null; $el = $null; Ms 1500 }
    $rd = "$Out\ref"; New-Item -ItemType Directory -Force $rd | Out-Null
    Set-Content "$rd\package.json" '{ "name": "aldea-gate-ref", "main": "main.cjs" }'
    Set-Content "$rd\main.cjs" @'
const { app, BrowserWindow, screen } = require('electron');
const fs = require('fs'), path = require('path');
// one window per run, both runs at the same spot: same crop, and nothing else's z-order can differ between the two
const transparent = process.argv.includes('--transparent');
app.whenReady().then(() => {
  const wa = screen.getPrimaryDisplay().workArea;
  {
    const w = new BrowserWindow({ x: wa.x + 20, y: wa.y + wa.height - 145, width: 600, height: 110, resizable: false, title: transparent ? 'ref-transparent' : 'ref-opaque',
      transparent, frame: false, backgroundColor: transparent ? '#00000000' : '#181425', hasShadow: false, show: false, focusable: false, alwaysOnTop: true,
      webPreferences: { backgroundThrottling: false } });
    w.on('page-title-updated', (e) => e.preventDefault());
    w.once('ready-to-show', () => w.showInactive());
    w.webContents.on('console-message', (e) => { if (String(e.message).startsWith('drawn')) { fs.appendFileSync(path.join(__dirname, 'ready.txt'), `${transparent} ${e.message}\n`); } });
    w.loadFile(path.join(__dirname, 'ref.html'));
  }
});
'@
    Set-Content "$rd\ref.html" @'
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="../../node_modules/@xterm/xterm/css/xterm.css"><link rel="stylesheet" href="../../src/renderer/theme.css">
<style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}#t{position:absolute;inset:4px;background:var(--bg)}</style></head>
<body><div id="t"></div>
<script src="../../node_modules/@xterm/xterm/lib/xterm.js"></script><script src="../../node_modules/@xterm/addon-webgl/lib/addon-webgl.js"></script>
<script>
const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
const term = new Terminal({ fontFamily: "'Cascadia Mono', Consolas, 'Segoe UI Emoji', monospace", fontSize: 14, cursorBlink: false, allowProposedApi: true, theme: { background: bg }, cols: 66, rows: 5 });
term.open(document.getElementById('t'));
let gl = 'webgl'; try { term.loadAddon(new WebglAddon.WebglAddon()); } catch (e) { gl = 'dom ' + e.message; }
term.write('The quick brown fox jumps over the lazy dog 0123456789\r\n{}[]()<>|/\\~!@#$%^&*_-+=;:\'",.? ilI1 O0o rn m\r\n\x1b[32mgreen \x1b[33myellow \x1b[36mcyan \x1b[31mred \x1b[1;37mbold\x1b[0m\r\nPS C:\\aldea-gate> dir C:\\Windows\\System32\r\n', () => setTimeout(() => console.log('drawn ' + gl), 1000));
</script></body></html>
'@
    # low on the screen: the notebook has stuck topmost Docker frames over the top-left of the desktop
    $crops = @{}
    foreach ($name in 'ref-transparent', 'ref-opaque') {
      Remove-Item "$rd\ready.txt" -ErrorAction SilentlyContinue
      $argv = @("`"$rd`"") + $(if ($name -eq 'ref-transparent') { @('--transparent') } else { @() })
      $ref = Start-Process "$Repo\node_modules\electron\dist\electron.exe" -ArgumentList $argv -PassThru
      for ($i = 0; $i -lt 75 -and !(Test-Path "$rd\ready.txt"); $i++) { Ms 200 }
      Ms 500
      $hw = [W]::Wins($ref.Id, $null) | Where-Object { [W]::Title($_) -eq $name } | Select-Object -First 1
      $rr = [W]::Frame($hw)
      $c = Snap "g6-$name" (Box ($rr.L + 4 * $s) ($rr.T + 4 * $s) ($rr.R - $rr.L - 8 * $s) (80 * $s))
      ([W]::Zoom((Crop $c (Box 0 0 (200 * $s) (40 * $s))), 4)).Save("$Out\g6-$name-400.png")
      $crops[$name] = $c; $ready += @([IO.File]::ReadAllLines("$rd\ready.txt"))
      & taskkill.exe /T /F /PID $ref.Id | Out-Null; $ref = $null; Ms 800
    }
    $a = $crops['ref-transparent']; $b = $crops['ref-opaque']
    $mw = [math]::Min($a.Width, $b.Width); $mh = [math]::Min($a.Height, $b.Height)
    $a = Crop $a (Box 0 0 $mw $mh); $b = Crop $b (Box 0 0 $mw $mh)
    $best = [W]::BestDiff($a, $b, [int](12 * $s))
    $m = [ordered]@{ ready = $ready; bestMeanDiff = $best
      distinctTransparent = [W]::Distinct($a); distinctOpaque = [W]::Distinct($b); chroma40Line1Transparent = [W]::Chroma((Crop $a (Box 0 0 $mw (18 * $s))), 40); chroma40Line1Opaque = [W]::Chroma((Crop $b (Box 0 0 $mw (18 * $s))), 40) }
    $ok = [double]($best -split ' ')[0] -lt 1 -and [math]::Abs($m.distinctTransparent - $m.distinctOpaque) -le [math]::Max(8, 0.1 * $m.distinctOpaque)
    Rec 'G6' $(if ($ok) { 'PASS' } else { 'CHECK' }) $m
    & taskkill.exe /T /F /PID $ref.Id | Out-Null; $ref = $null
  }
}
catch { Say "ERROR $($_.Exception.Message) at $($_.InvocationInfo.ScriptLineNumber)" }
finally {
  foreach ($p in $el, $ref) { if ($p -and !$p.HasExited) { & taskkill.exe /T /F /PID $p.Id 2>&1 | Out-Null } }
  foreach ($id in $myNotepad) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
  Ms 1500
  if (Test-Path "$ud\.gate-seed") { Remove-Item $ud -Recurse -Force -ErrorAction SilentlyContinue }
  [ordered]@{ layout = $layout; gates = $G } | ConvertTo-Json -Depth 8 | Set-Content "$Out\results.json"
  Say 'done'
  Set-Content "$Out\done.txt" 'done'
}
