'use strict';
/**
 * Screen control for the Windows app: look at the screen, click, type and press keys.
 *
 * No third-party driver library is used, so there is no licence to clear: the screenshot comes from Electron's own
 * desktopCapturer, and the mouse and keyboard go through Windows' user32 calls (SetCursorPos, mouse_event) and .NET's
 * SendKeys, both part of Windows. The list of what is on screen comes from Windows UI Automation, also part of Windows.
 *
 * Rules kept here, whatever the renderer sends (audit AG-006, AG-007):
 * - the trusted host owns enablement and approval. A request must carry the private host symbol, added only by
 *   extras.cjs after it checks trusted settings, sender and a single-use grant. Renderer flags are refused;
 * - a look is valid for 3 minutes (LOOK_MAX_AGE_MS), and the point must lie inside the display it measured;
 * - immediately before any action the host reads UI Automation again and requires the same window, process,
 *   geometry, focus and element identity (name, type, automationId and bounds). A blind or ambiguous point click,
 *   a moved control, a new overlay, a changed title or a hung window is refused;
 * - every action clears the look, so the next action needs a fresh after-action observation;
 * - typed text is capped and sent as literal characters (SendKeys specials are escaped), so text cannot become key combos.
 */
const fs = require('node:fs');
const path = require('node:path');
const { runPs, lastJson } = require('./runps.cjs');
const screenGeometry = require('./screenGeometry.cjs');
const screenLease = require('./screenLease.cjs');
const CANCELLED_ERROR = 'The screen action was cancelled.';
const cancelledError = () => screenLease.screenError('SCREEN_CANCELLED', CANCELLED_ERROR);

// A look has to outlast the model thinking and the person answering a prompt. Safety does not rest on its age: the host
// reads UI Automation again immediately before every action and refuses any change.
const LOOK_MAX_AGE_MS = 3 * 60 * 1000;
const MAX_TYPE = 2000;
const MAX_ELEMENTS = 250;
const MAX_DOCUMENT_TEXT = 8000;
const MAX_CLIPBOARD = 20000;
const MAX_LAUNCH_ARGS = 20;
const MAX_ARG_LENGTH = 500;
const MAX_FOLDER_LENGTH = 500;
const MIN_WINDOW_WIDTH = 200;
const MIN_WINDOW_HEIGHT = 120;
const MAX_WINDOW_DIMENSION = 10000;
const WINDOW_ACTIONS = new Set(['minimize', 'maximize', 'restore', 'close', 'move', 'resize', 'set-bounds']);
const HOST_APPROVAL = Symbol('atlas.screen.hostApproval');
const STALE_LOOK_ERROR = 'The last look is more than 3 minutes old. Look at the screen again first.';
const INTERACTIVE_TYPES = new Set(['Button', 'MenuItem', 'ListItem', 'Tab', 'TabItem', 'Hyperlink', 'Edit', 'ComboBox', 'CheckBox', 'RadioButton', 'Slider', 'SplitButton', 'TreeItem', 'DataItem']);

/** Windows' own secure surfaces (UAC, sign-in, security prompts). Atlantis never sends input to them. */
const PROTECTED_TITLE = /\b(user account control|administrator permission|windows security|security options|sign in to your|credential prompt|change your password)\b/i;
const PROTECTED_PROCESSES = new Set(['consent', 'logonui', 'winlogon', 'credentialuibroker', 'lsass']);
const PROTECTED_WINDOW_ERROR = 'This window is protected by Windows (for example a UAC prompt or sign-in screen). Atlantis cannot click or type in it. Ask the person to use it by hand, then look again.';

function protectedWindow(state) {
  if (!state || typeof state !== 'object') return false;
  const process = String(state.process || '').toLowerCase().replace(/\.exe$/, '');
  return PROTECTED_TITLE.test(String(state.window || '')) || PROTECTED_PROCESSES.has(process);
}

function assertControllable(state) {
  if (protectedWindow(state)) throw new Error(PROTECTED_WINDOW_ERROR);
}

function sameMonitorList(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return true;
  if (a.length !== b.length) return false;
  const key = (m) => [Math.round(Number(m.x)), Math.round(Number(m.y)), Math.round(Number(m.w)), Math.round(Number(m.h)), m.primary === true ? 1 : 0].join(',');
  const left = a.map(key).sort();
  const right = b.map(key).sort();
  return left.every((value, i) => value === right[i]);
}

function sameDisplays(before, live) {
  if (!Array.isArray(before) || !before.length || !Array.isArray(live) || !live.length) return true;
  if (before.length !== live.length) return false;
  return before.every((old) => {
    const now = live.find((d) => String(d.id) === String(old.id));
    if (!now) return false;
    const oldScale = Number(old.scaleFactor ?? old.dpi ?? 0);
    const nowScale = Number(now.scaleFactor ?? now.dpi ?? 0);
    if (Math.abs(oldScale - nowScale) > 0.001) return false;
    const oldP = old.physical || old.displayPhysical;
    const nowP = now.physical || now.displayPhysical;
    if (oldP && nowP && !sameRect(oldP, nowP)) return false;
    if (old.boundsDip && now.boundsDip && !sameRect(old.boundsDip, now.boundsDip)) return false;
    return true;
  });
}

/** Adds the private host symbol to a request that the trusted main process already checked and approved. */
function hostRequest(req) {
  const out = { ...(req && typeof req === 'object' ? req : {}) };
  delete out.approved;
  delete out.enabled;
  Object.defineProperty(out, HOST_APPROVAL, { value: true, enumerable: false });
  return out;
}

const DPI = `Add-Type @"
using System; using System.Runtime.InteropServices;
public class AtlasM {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hgt, uint flags);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  public static int[] WindowRect(IntPtr h) { RECT r; GetWindowRect(h, out r); return new int[] { r.Left, r.Top, r.Right, r.Bottom }; }
}
"@
[AtlasM]::SetProcessDPIAware() | Out-Null
Add-Type -AssemblyName System.Windows.Forms`;

/** Lists the foreground window's visible, named controls and the open windows, as one JSON line. */
const LOOK_SCRIPT = `${DPI}
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
$h = [AtlasM]::GetForegroundWindow()
$procId = [uint32]0
[void][AtlasM]::GetWindowThreadProcessId($h, [ref]$procId)
$pname = ''
try { $pname = [string](Get-Process -Id $procId -ErrorAction Stop).ProcessName } catch { $pname = '' }
$wr = [AtlasM]::WindowRect($h)
$wb = @{ x = $wr[0]; y = $wr[1]; w = ($wr[2] - $wr[0]); h = ($wr[3] - $wr[1]) }
$root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
$focused = $null
try {
  $fe = [System.Windows.Automation.AutomationElement]::FocusedElement
  if ($fe) {
    $fc = $fe.Current; $fr = $fc.BoundingRectangle
    $focused = @{ name = [string]$fc.Name; type = ([string]$fc.ControlType.ProgrammaticName -replace 'ControlType\.', ''); automationId = [string]$fc.AutomationId; x = [int]$fr.X; y = [int]$fr.Y; w = [int]$fr.Width; h = [int]$fr.Height }
  }
} catch { $focused = $null }
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$els = New-Object System.Collections.ArrayList
foreach ($e in $all) {
  if ($els.Count -ge ${MAX_ELEMENTS}) { break }
  $c = $e.Current
  if ($c.IsOffscreen) { continue }
  $r = $c.BoundingRectangle
  if ($r.IsEmpty -or $r.Width -lt 2 -or $r.Height -lt 2) { continue }
  $t = $c.ControlType.ProgrammaticName -replace 'ControlType\\.', ''
  if (-not $c.Name -and $t -notin @('Edit','Button','ComboBox','CheckBox')) { continue }
  [void]$els.Add([pscustomobject]@{ name = [string]$c.Name; type = $t; automationId = [string]$c.AutomationId; className = [string]$c.ClassName; password = [bool]$c.IsPassword; x = [int]$r.X; y = [int]$r.Y; w = [int]$r.Width; h = [int]$r.Height; enabled = [bool]$c.IsEnabled })
}
$docText = ''
try {
  # A browser page or mail body is a Document; a plain Windows text box is an Edit that only exposes its value.
  $kinds = [System.Windows.Automation.ControlType]::Document, [System.Windows.Automation.ControlType]::Edit
  $conds = foreach ($k in $kinds) { New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, $k) }
  $docCond = New-Object System.Windows.Automation.OrCondition($conds)
  foreach ($d in $root.FindAll([System.Windows.Automation.TreeScope]::Subtree, $docCond)) {
    if ($d.Current.IsOffscreen -or $d.Current.IsPassword) { continue }
    $pat = $null
    $t = ''
    if ($d.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern, [ref]$pat)) { $t = [string]$pat.DocumentRange.GetText(${MAX_DOCUMENT_TEXT}) }
    elseif ($d.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pat)) { $t = [string]$pat.Current.Value }
    if ($t.Length -gt ${MAX_DOCUMENT_TEXT}) { $t = $t.Substring(0, ${MAX_DOCUMENT_TEXT}) }
    if ($t.Trim().Length -gt $docText.Length) { $docText = $t.Trim() }
  }
} catch { $docText = '' }
# Classic Win32 text boxes can come through as a Pane with no text pattern; their name is the text in them.
foreach ($e in $els) {
  if ($e.password -or $e.className -notmatch '^(Edit|RichEdit)') { continue }
  $t = [string]$e.name
  if ($t.Length -gt ${MAX_DOCUMENT_TEXT}) { $t = $t.Substring(0, ${MAX_DOCUMENT_TEXT}) }
  if ($t.Trim().Length -gt $docText.Length) { $docText = $t.Trim() }
}
$wins = Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object -First 30 | ForEach-Object { [pscustomobject]@{ app = $_.ProcessName; title = $_.MainWindowTitle; hwnd = [int64]$_.MainWindowHandle } }
$mons = [System.Windows.Forms.Screen]::AllScreens | ForEach-Object { [pscustomobject]@{ deviceName = [string]$_.DeviceName; primary = [bool]$_.Primary; x = [int]$_.Bounds.X; y = [int]$_.Bounds.Y; w = [int]$_.Bounds.Width; h = [int]$_.Bounds.Height } }
[pscustomobject]@{ window = [string]$root.Current.Name; hwnd = [int64]$h; processId = [int64]$procId; process = $pname; hung = [bool][AtlasM]::IsHungAppWindow($h); windowBounds = $wb; screen = @{ x = $vs.X; y = $vs.Y; w = $vs.Width; h = $vs.Height }; monitors = @($mons); elements = @($els); focused = $focused; documentText = $docText; windows = @($wins) } | ConvertTo-Json -Depth 4 -Compress`;

/** Moves the mouse to the point and presses the button (once or twice). */
const CLICK_SCRIPT = `${DPI}
$a = $env:ATLAS_ARG | ConvertFrom-Json
$vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
if ($a.screen -and (($vs.X -ne [int]$a.screen.x) -or ($vs.Y -ne [int]$a.screen.y) -or ($vs.Width -ne [int]$a.screen.w) -or ($vs.Height -ne [int]$a.screen.h))) { throw 'The screen layout changed since the last look. Look at the screen again first.' }
if ($a.hwnd -and ([int64][AtlasM]::GetForegroundWindow() -ne [int64]$a.hwnd)) { throw 'The active window changed since the last look. Look at the screen again first.' }
if ($a.x -lt $vs.X -or $a.y -lt $vs.Y -or $a.x -ge ($vs.X + $vs.Width) -or $a.y -ge ($vs.Y + $vs.Height)) { throw 'The point is off the screen.' }
if ($a.display -and ($a.x -lt [int]$a.display.x -or $a.y -lt [int]$a.display.y -or $a.x -ge ([int]$a.display.x + [int]$a.display.w) -or $a.y -ge ([int]$a.display.y + [int]$a.display.h))) { throw 'The point is outside the display measured by the last look. Look at the screen again first.' }
[AtlasM]::SetCursorPos([int]$a.x, [int]$a.y) | Out-Null
Start-Sleep -Milliseconds 60
$down = 0x02; $up = 0x04
if ($a.button -eq 'right') { $down = 0x08; $up = 0x10 }
if ($a.button -eq 'middle') { $down = 0x20; $up = 0x40 }
for ($i = 0; $i -lt [int]$a.times; $i++) { [AtlasM]::mouse_event($down, 0, 0, 0, [UIntPtr]::Zero); [AtlasM]::mouse_event($up, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 80 }
'{"ok":true}'`;

/** Moves the mouse to a point (when given) and turns the wheel: one notch per repeat. Delta 120 is up, 4294967176 (unsigned -120) is down. */
const SCROLL_SCRIPT = `${DPI}
$a = $env:ATLAS_ARG | ConvertFrom-Json
$vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
if ($a.screen -and (($vs.X -ne [int]$a.screen.x) -or ($vs.Y -ne [int]$a.screen.y) -or ($vs.Width -ne [int]$a.screen.w) -or ($vs.Height -ne [int]$a.screen.h))) { throw 'The screen layout changed since that look. Look at the screen again first.' }
if ($a.hwnd -and ([int64][AtlasM]::GetForegroundWindow() -ne [int64]$a.hwnd)) { throw 'The active window changed since that look. Look at the screen again first.' }
if ($null -ne $a.x -and $null -ne $a.y) {
  $vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
  if ($a.x -lt $vs.X -or $a.y -lt $vs.Y -or $a.x -ge ($vs.X + $vs.Width) -or $a.y -ge ($vs.Y + $vs.Height)) { throw 'The point is off the screen.' }
  if ($a.display -and ($a.x -lt [int]$a.display.x -or $a.y -lt [int]$a.display.y -or $a.x -ge ([int]$a.display.x + [int]$a.display.w) -or $a.y -ge ([int]$a.display.y + [int]$a.display.h))) { throw 'The point is outside the display measured by that look. Look at the screen again first.' }
  [AtlasM]::SetCursorPos([int]$a.x, [int]$a.y) | Out-Null
  Start-Sleep -Milliseconds 60
}
for ($i = 0; $i -lt [int]$a.times; $i++) {
  [AtlasM]::mouse_event(0x0800, 0, 0, [uint32]$a.delta, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 50
}
'{"ok":true}'`;

/** Holds the left button at the first point, moves in small steps to the second, and lets go. */
const DRAG_SCRIPT = `${DPI}
$a = $env:ATLAS_ARG | ConvertFrom-Json
$vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
if ($a.screen -and (($vs.X -ne [int]$a.screen.x) -or ($vs.Y -ne [int]$a.screen.y) -or ($vs.Width -ne [int]$a.screen.w) -or ($vs.Height -ne [int]$a.screen.h))) { throw 'The screen layout changed since the last look. Look at the screen again first.' }
if ($a.hwnd -and ([int64][AtlasM]::GetForegroundWindow() -ne [int64]$a.hwnd)) { throw 'The active window changed since the last look. Look at the screen again first.' }
foreach ($pt in @(@([int]$a.fromX, [int]$a.fromY), @([int]$a.toX, [int]$a.toY))) {
  if ($pt[0] -lt $vs.X -or $pt[1] -lt $vs.Y -or $pt[0] -ge ($vs.X + $vs.Width) -or $pt[1] -ge ($vs.Y + $vs.Height)) { throw 'The point is off the screen.' }
  if ($a.display -and ($pt[0] -lt [int]$a.display.x -or $pt[1] -lt [int]$a.display.y -or $pt[0] -ge ([int]$a.display.x + [int]$a.display.w) -or $pt[1] -ge ([int]$a.display.y + [int]$a.display.h))) { throw 'The point is outside the display measured by the last look. Look at the screen again first.' }
}
[AtlasM]::SetCursorPos([int]$a.fromX, [int]$a.fromY) | Out-Null
Start-Sleep -Milliseconds 80
[AtlasM]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 80
$steps = 12
for ($i = 1; $i -le $steps; $i++) {
  $x = [int]($a.fromX + ($a.toX - $a.fromX) * $i / $steps)
  $y = [int]($a.fromY + ($a.toY - $a.fromY) * $i / $steps)
  [AtlasM]::SetCursorPos($x, $y) | Out-Null
  Start-Sleep -Milliseconds 25
}
Start-Sleep -Milliseconds 80
[AtlasM]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
'{"ok":true}'`;

/** Opens an app, file, folder or web address with the Windows default handler, with optional arguments and folder. */
const LAUNCH_SCRIPT = `$a = $env:ATLAS_ARG | ConvertFrom-Json
$p = @{ FilePath = [string]$a.target }
if ($a.argumentList) { $p['ArgumentList'] = [string]$a.argumentList }
if ($a.workingFolder) {
  if (-not (Test-Path -LiteralPath ([string]$a.workingFolder) -PathType Container)) { throw 'The working folder does not exist.' }
  $p['WorkingDirectory'] = [string]$a.workingFolder
}
Start-Process @p
'{"ok":true}'`;

/** Minimizes, maximizes, restores, closes or moves/resizes a window after a fresh look. */
const WINDOW_SCRIPT = `${DPI}
$a = $env:ATLAS_ARG | ConvertFrom-Json
$vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
if ($a.screen -and (($vs.X -ne [int]$a.screen.x) -or ($vs.Y -ne [int]$a.screen.y) -or ($vs.Width -ne [int]$a.screen.w) -or ($vs.Height -ne [int]$a.screen.h))) { throw 'The screen layout changed since the last look. Look at the screen again first.' }
if ($a.foregroundHwnd -and ([int64][AtlasM]::GetForegroundWindow() -ne [int64]$a.foregroundHwnd)) { throw 'The active window changed since the last look. Look at the screen again first.' }
$h = [IntPtr]([int64]$a.hwnd)
if ($h -eq [IntPtr]::Zero) { throw 'There is no window to change.' }
$act = [string]$a.action
if ($act -eq 'minimize') {
  if (-not [AtlasM]::ShowWindowAsync($h, 6)) { throw 'Windows did not minimize that window.' }
} elseif ($act -eq 'maximize') {
  if (-not [AtlasM]::ShowWindowAsync($h, 3)) { throw 'Windows did not maximize that window.' }
} elseif ($act -eq 'restore') {
  if (-not [AtlasM]::ShowWindowAsync($h, 9)) { throw 'Windows did not restore that window.' }
} elseif ($act -eq 'close') {
  if (-not [AtlasM]::PostMessage($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)) { throw 'Windows did not close that window.' }
} elseif ($act -eq 'move' -or $act -eq 'resize' -or $act -eq 'set-bounds') {
  [void][AtlasM]::ShowWindowAsync($h, 9)
  Start-Sleep -Milliseconds 80
  if ($act -eq 'move') { $flags = 0x0015; $x = [int]$a.x; $y = [int]$a.y; $w = 0; $hgt = 0 }
  elseif ($act -eq 'resize') { $flags = 0x0016; $x = 0; $y = 0; $w = [int]$a.width; $hgt = [int]$a.height }
  else { $flags = 0x0014; $x = [int]$a.x; $y = [int]$a.y; $w = [int]$a.width; $hgt = [int]$a.height }
  if (-not [AtlasM]::SetWindowPos($h, [IntPtr]::Zero, $x, $y, $w, $hgt, [uint32]$flags)) { throw 'Windows did not move or resize that window.' }
} else { throw 'Say minimize, maximize, restore, close, move, resize or set-bounds.' }
'{"ok":true}'`;

/** Brings an open window from the last look to the front, restoring it when it was minimized. */
const FOCUS_SCRIPT = `${DPI}
$a = $env:ATLAS_ARG | ConvertFrom-Json
$h = [IntPtr]([int64]$a.hwnd)
if ([AtlasM]::IsIconic($h)) { [AtlasM]::ShowWindowAsync($h, 9) | Out-Null } else { [AtlasM]::ShowWindowAsync($h, 5) | Out-Null }
[AtlasM]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [AtlasM]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 120
if (-not [AtlasM]::SetForegroundWindow($h)) { throw 'Windows did not let Atlas bring that window to the front. Click it yourself, then look again.' }
'{"ok":true}'`;

/** Waits a short time, for a page, menu or app to finish opening. */
const WAIT_SCRIPT = `$a = $env:ATLAS_ARG | ConvertFrom-Json
Start-Sleep -Milliseconds ([int]$a.ms)
'{"ok":true}'`;

/** Sends SendKeys text to the focused window. The renderer-side code has already built the SendKeys string. */
const KEYS_SCRIPT = `${DPI}
$a = $env:ATLAS_ARG | ConvertFrom-Json
[System.Windows.Forms.SendKeys]::SendWait([string]$a.keys)
'{"ok":true}'`;

/** Presses virtual-key codes with keybd_event, for Win shortcuts and media keys SendKeys cannot send. */
const VK_KEYS_SCRIPT = `${DPI}
$a = $env:ATLAS_ARG | ConvertFrom-Json
foreach ($vk in @($a.vks)) { [AtlasM]::keybd_event([byte][int]$vk, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40 }
Start-Sleep -Milliseconds 80
for ($i = @($a.vks).Count - 1; $i -ge 0; $i--) { [AtlasM]::keybd_event([byte][int]$a.vks[$i], 0, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 30 }
'{"ok":true}'`;

/** Reads the clipboard text as JSON. Text longer than 20000 characters is shortened and marked truncated. */
const CLIPBOARD_GET_SCRIPT = `$a = $env:ATLAS_ARG | ConvertFrom-Json
$text = [string](Get-Clipboard -Raw)
$truncated = $false
if ($text.Length -gt ${MAX_CLIPBOARD}) { $text = $text.Substring(0, ${MAX_CLIPBOARD}); $truncated = $true }
[pscustomobject]@{ text = $text; truncated = $truncated } | ConvertTo-Json -Compress`;

/** Puts text on the clipboard. Text is checked and capped before this runs. */
const CLIPBOARD_SET_SCRIPT = `$a = $env:ATLAS_ARG | ConvertFrom-Json
Set-Clipboard -Value ([string]$a.text)
'{"ok":true}'`;

/** Text as SendKeys reads it literally: each special character wrapped in braces, line breaks as Enter. */
function literalKeys(text) {
  return String(text).replace(/[+^%~(){}[\]]/g, (c) => `{${c}}`).replace(/\r?\n/g, '{ENTER}');
}

const NAMED_KEYS = {
  enter: 'ENTER', return: 'ENTER', tab: 'TAB', esc: 'ESC', escape: 'ESC', backspace: 'BACKSPACE', delete: 'DELETE', del: 'DELETE',
  insert: 'INS', ins: 'INS', up: 'UP', down: 'DOWN', left: 'LEFT', right: 'RIGHT', home: 'HOME', end: 'END',
  pageup: 'PGUP', pgup: 'PGUP', pagedown: 'PGDN', pgdn: 'PGDN', space: ' ',
  f1: 'F1', f2: 'F2', f3: 'F3', f4: 'F4', f5: 'F5', f6: 'F6', f7: 'F7', f8: 'F8', f9: 'F9', f10: 'F10', f11: 'F11', f12: 'F12',
};
const MODIFIERS = { ctrl: '^', control: '^', shift: '+', alt: '%' };
const PUNCTUATION = {
  '.': '.', period: '.', ',': ',', comma: ',', '/': '/', slash: '/', '\\': '\\', backslash: '\\',
  ';': ';', semicolon: ';', "'": "'", apostrophe: "'", quote: "'", '-': '-', minus: '-', dash: '-',
  '=': '=', equals: '=', equal: '=', '+': '+', plus: '+', '[': '[', leftbracket: '[', bracketleft: '[',
  ']': ']', rightbracket: ']', bracketright: ']', '`': '`', grave: '`', backtick: '`', '~': '~', tilde: '~',
  '!': '!', '?': '?', ':': ':', '"': '"',
};
const VK_MODIFIERS = { ctrl: 0x11, control: 0x11, shift: 0x10, alt: 0x12, win: 0x5B, meta: 0x5B, lwin: 0x5B, rwin: 0x5C };
const VK_NAMES = {
  enter: 0x0D, return: 0x0D, tab: 0x09, esc: 0x1B, escape: 0x1B, backspace: 0x08, delete: 0x2E, del: 0x2E, insert: 0x2D, ins: 0x2D,
  up: 0x26, down: 0x28, left: 0x25, right: 0x27, home: 0x24, end: 0x23, pageup: 0x21, pgup: 0x21, pagedown: 0x22, pgdn: 0x22,
  space: 0x20, printscreen: 0x2C, prtsc: 0x2C,
  f1: 0x70, f2: 0x71, f3: 0x72, f4: 0x73, f5: 0x74, f6: 0x75, f7: 0x76, f8: 0x77, f9: 0x78, f10: 0x79, f11: 0x7A, f12: 0x7B,
  win: 0x5B, meta: 0x5B, lwin: 0x5B, rwin: 0x5C,
  volumeup: 0xAF, volumedown: 0xAE, volumemute: 0xAD, mute: 0xAD, volume: 0xAF,
  playpause: 0xB3, play: 0xB3, pause: 0xB3, nexttrack: 0xB0, next: 0xB0, prevtrack: 0xB1, previous: 0xB1, mediastop: 0xB2,
  browserback: 0xA6, browserforward: 0xA7, browserrefresh: 0xA8, browsersearch: 0xAA, browserhome: 0xAC,
};

/** One key token as a SendKeys string (a named key or a safe punctuation character). */
function sendKeysToken(key) {
  if (NAMED_KEYS[key]) return NAMED_KEYS[key].length > 1 ? `{${NAMED_KEYS[key]}}` : NAMED_KEYS[key];
  if (/^[a-z0-9]$/.test(key)) return key;
  if (PUNCTUATION[key] !== undefined) return literalKeys(PUNCTUATION[key]);
  return null;
}

function vkFor(key) {
  if (VK_NAMES[key] !== undefined) return VK_NAMES[key];
  if (/^[a-z]$/.test(key)) return key.toUpperCase().charCodeAt(0);
  if (/^[0-9]$/.test(key)) return key.charCodeAt(0);
  return null;
}

/**
 * A key combo as a plan: SendKeys for normal keys (with ctrl/shift/alt) and virtual keys for Win shortcuts,
 * media keys or print screen. Returns null for unknown or unsafe combos. A single `win` key is allowed.
 */
function keyPlan(combo) {
  const raw = String(combo ?? '').trim();
  if (!raw || raw.length > 80) return null;
  const parts = raw.toLowerCase().split('+').map((p) => p.trim());
  if (parts.length < 1 || parts.length > 5 || parts.some((p) => !p)) return null;
  let key = parts.pop();
  if (key === 'plus' || key === '+') key = 'plus';
  if (PUNCTUATION[key] === '+') key = '+';
  const mods = [];
  for (const m of parts) {
    const id = m === 'control' ? 'ctrl' : m === 'meta' ? 'win' : m;
    if (!(id in VK_MODIFIERS)) return null;
    if (!mods.includes(id)) mods.push(id);
  }
  const sendKey = key === '+' ? '+' : key;
  const sendToken = sendKeysToken(sendKey === 'plus' ? '+' : sendKey);
  const needsWin = mods.includes('win') || mods.includes('lwin') || mods.includes('rwin');
  const vk = vkFor(key === 'plus' ? '+' : key);
  const sendMods = mods.every((m) => m in MODIFIERS);
  if (!needsWin && sendMods && sendToken !== null) {
    let prefix = '';
    const order = ['ctrl', 'shift', 'alt'];
    for (const id of order) if (mods.includes(id)) prefix += MODIFIERS[id];
    return { kind: 'sendkeys', keys: `${prefix}${sendToken}` };
  }
  if (vk === null) return null;
  const vks = [];
  const order = ['win', 'lwin', 'rwin', 'ctrl', 'shift', 'alt'];
  for (const id of order) if (mods.includes(id)) vks.push(VK_MODIFIERS[id]);
  vks.push(vk);
  return { kind: 'vk', vks };
}

/** SendKeys string for a combo, or null when the combo needs virtual keys (Win shortcut or media key). */
function comboKeys(combo) {
  const plan = keyPlan(combo);
  return plan && plan.kind === 'sendkeys' ? plan.keys : null;
}

/** The Windows Start menu folders that hold an installed app's shortcut. */
function startMenuDirs(env = process.env) {
  const dirs = [];
  if (env.APPDATA) dirs.push(path.join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
  if (env.PROGRAMDATA) dirs.push(path.join(env.PROGRAMDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
  return dirs;
}

/**
 * Finds an installed app by name in the Start menu shortcuts, so an app that is not on PATH still opens.
 * Matches the shortcut file name exactly (case-insensitive), with or without ".lnk". Returns its full path or null.
 * Pure when dirs and fsImpl are given (tests).
 */
const START_MENU_EXTENSIONS = ['.lnk', '.url', '.appref-ms'];
const START_MENU_FILE = /\.(lnk|url|appref-ms)$/i;

function findStartMenuApp(name, { dirs = startMenuDirs(), fsImpl = fs, maxDepth = 3 } = {}) {
  const wanted = String(name || '').trim().toLowerCase().replace(START_MENU_FILE, '');
  if (!wanted || wanted.length > 120 || /[\\/:*?"<>|\x00-\x1f]/.test(wanted)) return null;
  const wantedFiles = new Set(START_MENU_EXTENSIONS.map((ext) => `${wanted}${ext}`));
  const visit = (dir, depth) => {
    if (depth > maxDepth) return null;
    let entries;
    try { entries = fsImpl.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
    const sorted = [...entries].sort((a, b) => String(a.name).localeCompare(String(b.name)));
    for (const entry of sorted) {
      const entryName = String(entry.name);
      if ((entry.isFile?.() || entry.isSymbolicLink?.()) && START_MENU_FILE.test(entryName) && wantedFiles.has(entryName.toLowerCase())) {
        return path.join(dir, entryName);
      }
    }
    for (const entry of sorted) {
      if (entry.isDirectory?.()) {
        const found = visit(path.join(dir, String(entry.name)), depth + 1);
        if (found) return found;
      }
    }
    return null;
  };
  for (const dir of dirs) {
    const found = visit(dir, 0);
    if (found) return found;
  }
  return null;
}

/** A target for launch: an app name, path or web address, without control characters or a leading option dash. */
function launchTarget(req) {
  const target = typeof req?.target === 'string' ? req.target.trim() : '';
  if (!target) throw new Error('Give an app, file, folder or web address to open.');
  if (target.length > 500) throw new Error('That target is too long to open.');
  if (/[\x00-\x1f\x7f]/.test(target)) throw new Error('That target has characters Atlas does not send.');
  if (/^-/.test(target)) throw new Error('Give an app name, path or web address, not an option.');
  return target;
}

/** Optional launch arguments: one string or a list of strings, each checked and capped. */
function launchArgs(req) {
  const raw = req?.args;
  if (raw === undefined || raw === null) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  if (list.length > MAX_LAUNCH_ARGS) throw new Error(`Use ${MAX_LAUNCH_ARGS} arguments or fewer.`);
  return list.map((item) => {
    if (typeof item !== 'string') throw new Error('Give arguments as text.');
    if (!item.trim()) throw new Error('An argument is empty.');
    if (item.length > MAX_ARG_LENGTH) throw new Error(`An argument is longer than ${MAX_ARG_LENGTH} characters.`);
    if (/[\x00-\x1f\x7f]/.test(item)) throw new Error('An argument has characters Atlas does not send.');
    return item;
  });
}

/** One Windows command-line argument, quoted so spaces and quotes stay inside that argument. */
function quoteWindowsArg(arg) {
  const text = String(arg);
  if (!text) return '""';
  if (!/[\s"]/.test(text)) return text;
  const escaped = text.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1');
  return `"${escaped}"`;
}

/** A complete, checked launch request. */
function launchRequest(req) {
  const target = launchTarget(req);
  const args = launchArgs(req);
  let workingFolder = '';
  if (req?.workingFolder !== undefined && req?.workingFolder !== null) {
    if (typeof req.workingFolder !== 'string') throw new Error('Give the working folder as a path.');
    workingFolder = req.workingFolder.trim();
    if (workingFolder) {
      if (workingFolder.length > MAX_FOLDER_LENGTH) throw new Error('That folder path is too long.');
      if (/[\x00-\x1f\x7f]/.test(workingFolder)) throw new Error('That folder path has characters Atlas does not send.');
      if (/^-/.test(workingFolder)) throw new Error('Give a folder path, not an option.');
    }
  }
  return { target, args, argumentList: args.map(quoteWindowsArg).join(' '), workingFolder };
}

/** Checks clipboard text for set: newlines and tabs are allowed; other control characters are refused. */
function clipboardText(req) {
  if (typeof req?.text !== 'string') throw new Error('Give text to put on the clipboard.');
  const text = req.text;
  if (text.length > MAX_CLIPBOARD) throw new Error(`Clipboard text is limited to ${MAX_CLIPBOARD} characters.`);
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) throw new Error('Clipboard text has characters Atlas does not send.');
  return text;
}

/** Checks a window action and its optional bounds against the virtual screen from the look. */
function windowAction(look, req) {
  const action = String(req?.action ?? '').trim().toLowerCase();
  if (!WINDOW_ACTIONS.has(action)) throw new Error('Say minimize, maximize, restore, close, move, resize or set-bounds.');
  const hasWindow = req?.window !== undefined && req?.window !== null && req?.window !== '';
  const win = hasWindow ? windowTarget(look, req) : null;
  const hwnd = win ? win.hwnd : look?.hwnd;
  if (!hwnd) throw new Error('There is no active window to change. Look at the screen first (screen_look).');
  const screen = look?.screen || { x: 0, y: 0, w: 1920, h: 1080 };
  const screenRight = Number(screen.x || 0) + Number(screen.w || 0);
  const screenBottom = Number(screen.y || 0) + Number(screen.h || 0);
  const whole = (value, name) => {
    const n = Number(value);
    if (!Number.isInteger(n)) throw new Error(`${name} must be a whole number.`);
    return n;
  };
  const plan = {
    action, hwnd, foregroundHwnd: look?.hwnd, screen: look?.screen,
    targetTitle: win ? win.title : String(look?.window || ''),
    ...(win ? { windowIndex: win.index } : {}),
  };
  const needsX = action === 'move' || action === 'set-bounds';
  const needsSize = action === 'resize' || action === 'set-bounds';
  if (needsX) {
    plan.x = whole(req?.x, 'x');
    plan.y = whole(req?.y, 'y');
    if (plan.x < screen.x || plan.y < screen.y || plan.x >= screenRight || plan.y >= screenBottom) {
      throw new Error('The new window position is off the screen.');
    }
  }
  if (needsSize) {
    plan.width = whole(req?.width, 'width');
    plan.height = whole(req?.height, 'height');
    if (plan.width < MIN_WINDOW_WIDTH || plan.height < MIN_WINDOW_HEIGHT || plan.width > MAX_WINDOW_DIMENSION || plan.height > MAX_WINDOW_DIMENSION) {
      throw new Error(`The window size must be from ${MIN_WINDOW_WIDTH} by ${MIN_WINDOW_HEIGHT} to ${MAX_WINDOW_DIMENSION} by ${MAX_WINDOW_DIMENSION}.`);
    }
  }
  const bounds = look?.windowBounds;
  if (action === 'set-bounds' && (plan.x + plan.width > screenRight || plan.y + plan.height > screenBottom)) {
    throw new Error('The new window size does not fit on the screen.');
  }
  if (action === 'resize' && !win && bounds?.x !== undefined && bounds?.y !== undefined && (bounds.x + plan.width > screenRight || bounds.y + plan.height > screenBottom)) {
    throw new Error('The new window size does not fit on the screen.');
  }
  return plan;
}

/** The open window to focus by its number in the last look. */
function windowTarget(look, req, now = Date.now()) {
  if (!look) throw new Error('Look at the screen first (screen_look), then choose an open window.');
  if (now - look.at > LOOK_MAX_AGE_MS) throw new Error(STALE_LOOK_ERROR);
  const n = Number(req?.window);
  const win = Number.isInteger(n) ? (look.windows || [])[n - 1] : undefined;
  if (!win) throw new Error(`There is no open window ${req?.window} in the last look.`);
  if (!win.hwnd) throw new Error(`Window "${win.title}" has no handle to focus.`);
  return { index: n, title: String(win.title || ''), app: String(win.app || ''), hwnd: win.hwnd };
}

/** Where a click goes: an element from the last look (its centre) or a point, checked against that look's screen. */
function clickTarget(look, req, now = Date.now()) {
  if (!look) throw new Error('Look at the screen first (screen_look), then click.');
  if (now - look.at > LOOK_MAX_AGE_MS) throw new Error(STALE_LOOK_ERROR);
  assertControllable(look);
  let x;
  let y;
  let label;
  if (req.element !== undefined && req.element !== null && req.element !== '') {
    const n = Number(req.element);
    const el = Number.isInteger(n) ? look.elements[n - 1] : undefined;
    if (!el) throw new Error(`There is no element ${req.element} in the last look.`);
    if (el.enabled === false) throw new Error(`Element ${n} (${el.name || el.type}) is greyed out.`);
    const point = screenGeometry.validateElementBounds(look, el, { displayId: req.displayId });
    x = point.x;
    y = point.y;
    label = `${el.type} "${el.name}"`;
  } else {
    x = Number(req.x);
    y = Number(req.y);
    if (!Number.isInteger(x) || !Number.isInteger(y)) throw new Error('Give an element number, or whole-number x and y.');
    label = `the point ${x}, ${y}`;
  }
  screenGeometry.resolveScreenPoint({ look, x, y, displayId: req.displayId, now, maxAgeMs: LOOK_MAX_AGE_MS, displays: look.displays });
  const button = req.button === 'right' ? 'right' : req.button === 'middle' ? 'middle' : 'left';
  const times = req.double === true || req.double === 'true' ? 2 : 1;
  return { x, y, button, times, label };
}

function sameRect(a, b) {
  if (!a || !b) return false;
  return Math.round(Number(a.x)) === Math.round(Number(b.x)) && Math.round(Number(a.y)) === Math.round(Number(b.y))
    && Math.round(Number(a.w)) === Math.round(Number(b.w)) && Math.round(Number(a.h)) === Math.round(Number(b.h));
}

function containsPoint(el, x, y) {
  return !!el && x >= el.x && y >= el.y && x < el.x + el.w && y < el.y + el.h;
}

function sameIdentity(a, b) {
  if (!a || !b) return false;
  return String(a.type || '') === String(b.type || '') && String(a.name || '') === String(b.name || '')
    && String(a.automationId || '') === String(b.automationId || '');
}

function identityKey(el) {
  return JSON.stringify([String(el.type || ''), String(el.name || ''), String(el.automationId || '')]);
}

/** The one control under a screen point from a look. Used for coordinate clicks: blind points are refused. */
function elementAtPoint(look, x, y) {
  const hits = (look?.elements || []).filter((el) => containsPoint(el, x, y) && INTERACTIVE_TYPES.has(String(el.type || '')));
  if (hits.length === 0) throw new Error('That point is not on a named control from the last look. Use a control number from screen_look, or look again.');
  if (hits.length > 1) {
    const names = new Set(hits.map((el) => `${el.type}:${el.name || el.automationId || ''}`));
    if (names.size > 1) throw new Error('That point matches more than one control. Use a control number from screen_look, or look again.');
    throw new Error('That point has more than one matching control. Use a control number from screen_look, or look again.');
  }
  return hits[0];
}

/**
 * Compares a fresh UI Automation read with the look and the chosen target. Refuses a different foreground window,
 * process, title, focus, monitor layout, moved/resized/missing control, covering control or hung window.
 */
function verifyFreshObservation(current, fresh, target, point, liveDisplays) {
  if (!fresh || typeof fresh !== 'object') throw new Error('The screen state could not be read before the action. Look at the screen again first.');
  if (protectedWindow(current) || protectedWindow(fresh)) throw new Error(PROTECTED_WINDOW_ERROR);
  if (fresh.hung === true) throw new Error('The active window is not responding. Wait and look at the screen again.');
  if (Array.isArray(current.monitors) && Array.isArray(fresh.monitors) && !sameMonitorList(current.monitors, fresh.monitors)) {
    throw new Error('The monitor layout changed since the last look. Look at the screen again first.');
  }
  if (!sameDisplays(current.displays || (current.display ? [current.display] : undefined), liveDisplays)) {
    throw new Error('The monitor position, size or display scale (DPI) changed since the last look. Look at the screen again first.');
  }
  if (String(fresh.window || '') !== String(current.window || '')) throw new Error('The active window title changed since the last look. Look at the screen again first.');
  if (Number(fresh.hwnd) !== Number(current.hwnd)) throw new Error('The active window changed since the last look. Look at the screen again first.');
  if (current.processId !== undefined && fresh.processId !== undefined && Number(fresh.processId) !== Number(current.processId)) {
    throw new Error('The active window belongs to another process now. Look at the screen again first.');
  }
  if (current.windowBounds && fresh.windowBounds && !sameRect(current.windowBounds, fresh.windowBounds)) {
    throw new Error('The active window moved or resized since the last look. Look at the screen again first.');
  }
  if (current.screen && fresh.screen && !sameRect(current.screen, fresh.screen)) {
    throw new Error('The screen layout changed since the last look. Look at the screen again first.');
  }
  if (current.focused && fresh.focused && !sameIdentity(current.focused, fresh.focused)) {
    throw new Error('Keyboard focus moved since the last look. Look at the screen again first.');
  }
  const freshElements = Array.isArray(fresh.elements) ? fresh.elements : [];
  if (target) {
    const matches = freshElements.filter((el) => sameIdentity(el, target));
    if (!matches.length) throw new Error(`The control ${target.type || 'control'} "${target.name || ''}" is no longer on the screen. Look at the screen again first.`);
    if (matches.length > 1) throw new Error(`More than one control matches ${target.type || 'control'} "${target.name || ''}". Use a fresh look and choose again.`);
    const now = matches[0];
    if (!sameRect(now, target)) throw new Error(`The control ${target.type || 'control'} "${target.name || ''}" moved or resized since the last look. Look at the screen again first.`);
    if (now.enabled === false) throw new Error(`The control ${target.type || 'control'} "${target.name || ''}" is greyed out now. Look at the screen again first.`);
    const cx = Math.round(target.x + target.w / 2);
    const cy = Math.round(target.y + target.h / 2);
    const covering = freshElements.find((el) => sameIdentity(el, target) === false && INTERACTIVE_TYPES.has(String(el.type || ''))
      && containsPoint(el, cx, cy) && !sameRect(el, target));
    if (covering) throw new Error(`Another control (${covering.type || 'control'} "${covering.name || ''}") now covers the target. Look at the screen again first.`);
  }
  if (point) {
    const hits = freshElements.filter((el) => containsPoint(el, point.x, point.y) && INTERACTIVE_TYPES.has(String(el.type || '')));
    if (hits.length !== 1) throw new Error('The control at that point changed or is ambiguous now. Look at the screen again first.');
  }
}

function create({ run = runPs, capture, isEnabled = () => false, receipts = null, getDisplays = null, now = Date.now, leaseTtlMs, ownProcessId = null } = {}) {
  let look = null;
  let obsCount = 0;
  let queue = Promise.resolve();
  let currentToken = null;
  const pending = new Set();
  const leaseStore = screenLease.createLeaseStore({ now, ttlMs: leaseTtlMs || LOOK_MAX_AGE_MS + 20 * 1000 });
  const guardHost = (req) => {
    if (!req || req[HOST_APPROVAL] !== true) throw new Error('The host has not approved this screen action.');
    if (req.approved === true || req.enabled === true) throw new Error('Screen requests must not carry renderer approval or enable flags.');
    screenLease.leaseIdOf(req);
  };
  const guard = (req) => {
    guardHost(req);
    if (typeof isEnabled === 'function' && isEnabled() !== true) throw new Error('Screen control is off. Turn it on under Coding rules first.');
  };
  const assertAlive = (token) => {
    if (token && token.cancelled) throw cancelledError();
  };
  // Every action runs one at a time through this queue. A cancel marks queued and active tokens so no input interleaves.
  const enqueue = (leaseId, fn) => {
    const token = { leaseId, cancelled: false, abort: new AbortController() };
    pending.add(token);
    const start = async () => {
      if (token.cancelled) { pending.delete(token); throw cancelledError(); }
      currentToken = token;
      try { return await fn(token); }
      finally { pending.delete(token); if (currentToken === token) currentToken = null; }
    };
    const result = queue.then(start, start);
    queue = result.then(() => undefined, () => undefined);
    return result;
  };
  // Every script run receives the current cancellation signal. A cancelled run never proceeds to its next step.
  const exec = async (scriptText, input, opts = {}, token = currentToken) => {
    assertAlive(token);
    let result;
    try {
      result = await run(scriptText, input, { ...opts, signal: token ? token.abort.signal : undefined });
    } catch (error) {
      assertAlive(token);
      throw error;
    }
    assertAlive(token);
    return result;
  };
  const cancelTokens = (leaseId) => {
    for (const token of pending) {
      if (token.leaseId !== leaseId || token.cancelled) continue;
      token.cancelled = true;
      try { token.abort.abort(); } catch { /* already aborted */ }
    }
  };
  const clearLook = () => {
    look = null;
    // The implicit legacy lease ends with its single observation. Explicit task leases stay owned until release or expiry.
    try {
      const current = leaseStore.status();
      if (current.active && current.leaseId === screenLease.LEGACY_LEASE) leaseStore.release({ leaseId: current.leaseId });
    } catch { /* an expired lease is already gone */ }
  };
  // Every action needs the owning lease, the id of the current look and that look's window identity.
  const checkObservation = (req, required = true) => {
    const hasObservation = req?.observationId !== undefined && req?.observationId !== null && req?.observationId !== '';
    if (!look && !required && !hasObservation && !screenLease.hasExplicitLease(req)) return null;
    const lease = leaseStore.requireActive(req);
    if (!look) {
      if (required || hasObservation) throw screenLease.screenError('SCREEN_OBSERVATION_REQUIRED', 'Look at the screen first (screen_look) so the action has a current observation.');
      return lease;
    }
    if (!hasObservation) {
      if (required) throw screenLease.screenError('SCREEN_OBSERVATION_REQUIRED', 'Look at the screen first (screen_look) so the action has a current observation.');
      leaseStore.assertObservationOwner(lease, look, req);
      return lease;
    }
    if (String(req.observationId) !== look.observationId) throw screenLease.screenError('SCREEN_OBSERVATION_STALE', 'The screen changed since that look. Look at the screen again first.');
    leaseStore.assertObservationOwner(lease, look, req);
    return lease;
  };
  const readFresh = async (token = currentToken) => lastJson(await exec(LOOK_SCRIPT, {}, { timeoutMs: 30000 }, token));
  const nowDisplays = async () => {
    if (typeof getDisplays !== 'function') return undefined;
    try { return await Promise.resolve(getDisplays()); } catch { return undefined; }
  };
  // Answering an approval prompt brings Atlantis itself to the front. When that happens, and the look was of another
  // window, the looked-at window is put back in front before it is read again. A window the person switched to is left alone.
  const readTarget = async (current) => {
    const fresh = await readFresh();
    if (!ownProcessId || !current || Number(fresh?.processId) !== Number(ownProcessId) || Number(current.processId) === Number(ownProcessId)) return fresh;
    lastJson(await exec(FOCUS_SCRIPT, { hwnd: current.hwnd }, { timeoutMs: 15000 }));
    return readFresh();
  };
  const requireFresh = async (current, target, point) => {
    const fresh = await readTarget(current);
    verifyFreshObservation(current, fresh, target, point, await nowDisplays());
    return fresh;
  };
  const stateSummary = (state, previous) => {
    if (!state || typeof state !== 'object') return { available: false, reason: 'The screen state could not be read after the action.' };
    const focusKey = (s) => `${s?.type || ''}|${s?.name || ''}|${s?.automationId || ''}`;
    return {
      available: true,
      window: String(state.window || ''),
      hwnd: state.hwnd,
      processId: state.processId,
      focused: state.focused ? { name: state.focused.name, type: state.focused.type, automationId: state.focused.automationId } : null,
      windowCount: Array.isArray(state.windows) ? state.windows.length : 0,
      titleChanged: String(state.window || '') !== String(previous?.window || ''),
      focusChanged: focusKey(state.focused) !== focusKey(previous?.focused),
      protectedWindow: protectedWindow(state),
    };
  };
  // Read the screen again after a change. This proves the state that followed the action; it does not replace a new look.
  const readAfter = async (current) => {
    try { return stateSummary(await readFresh(), current); }
    catch (error) {
      if (error && error.code === 'SCREEN_CANCELLED') throw error;
      return { available: false, reason: String(error && error.message || error) };
    }
  };
  const record = (action, req, before, outcome) => {
    if (!receipts || typeof receipts.record !== 'function') return;
    try {
      receipts.record({
        action, ok: outcome.ok === true,
        observationId: outcome.result?.observationId || req?.observationId || before?.observationId,
        ...(outcome.error ? { error: outcome.error } : {}),
        request: req,
        ...(outcome.result !== undefined ? { result: outcome.result } : {}),
        ...(outcome.afterState !== undefined ? { afterState: outcome.afterState } : {}),
        screenshot: outcome.result?.image || before?.image || null,
      });
    } catch { /* receipts must never break an approved action */ }
  };
  // Runs one action and writes its receipt, whether it succeeded or failed. One observation ids per action is kept.
  const recorded = (action, req, fn) => {
    let leaseId;
    try { leaseId = screenLease.leaseIdOf(req); } catch (error) { return Promise.reject(error); }
    return enqueue(leaseId, async (token) => {
      assertAlive(token);
      const before = look;
      try {
        const result = await fn(token);
        assertAlive(token);
        record(action, req, before, { ok: true, result, afterState: result?.after });
        return result;
      } catch (error) {
        record(action, req, before, { ok: false, error: String(error && error.message || error) });
        throw error;
      }
    });
  };
  const controller = {
    async look(req) {
      return recorded('screen:look', req, async (token) => {
        guard(req);
        const lease = leaseStore.acquire(req);
        try {
          assertAlive(token);
          const data = lastJson(await exec(LOOK_SCRIPT, {}, { timeoutMs: 30000 }, token));
          assertAlive(token);
          const isProtected = protectedWindow(data);
          const identity = screenLease.windowIdentity({ hwnd: data.hwnd, processId: data.processId, window: data.window });
          const atWall = Date.now();
          const base = {
            ...data, ...(isProtected ? { protected: true, protectedReason: PROTECTED_WINDOW_ERROR } : {}),
            observationId: `obs-${atWall}-${++obsCount}`, elements: Array.isArray(data.elements) ? data.elements : [],
            windows: Array.isArray(data.windows) ? data.windows : [], at: atWall,
            leaseId: lease.leaseId, windowIdentity: identity,
          };
          // Protected Windows surfaces (UAC, sign-in) are never captured or read as text: the person handles them by hand.
          const image = capture && !isProtected ? await capture(base).catch(() => null) : null;
          assertAlive(token);
          let display = null;
          if (image) {
            display = screenGeometry.describeCapture(image);
            screenGeometry.assertMeasuredProvenance(display);
          }
          let displayAgreement = null;
          if (image && Array.isArray(data.monitors) && data.monitors.length) {
            displayAgreement = screenGeometry.compareMonitorRects({ electronDisplays: image.displays || [], osDisplays: data.monitors });
            if (displayAgreement.status === 'mismatch') {
              throw new Error('Windows reports a different monitor layout than the app. Look at the screen again first.');
            }
          }
          const displays = image && Array.isArray(image.displays) && image.displays.length ? image.displays : undefined;
          const renewed = leaseStore.acquire(req, identity);
          look = {
            ...base, leaseExpiresAt: renewed.expiresAt,
            ...(display ? { display } : {}), ...(displays ? { displays } : {}), ...(displayAgreement ? { displayAgreement } : {}),
          };
          return { ...look, image };
        } catch (error) {
          look = null;
          try { leaseStore.release({ leaseId: lease.leaseId }); } catch { /* already released */ }
          throw error;
        }
      });
    },
    async launch(req) {
      return recorded('screen:launch', req, async () => {
        guard(req);
        checkObservation(req, false);
        assertControllable(look);
        const launch = launchRequest(req);
        // An app name that is not on PATH (a Start menu app such as Spotify or Word) is opened through its shortcut.
        const bareAppName = !/[\\/]/.test(launch.target) && !/^[a-z][a-z0-9+.-]*:/i.test(launch.target) && !/\.[a-z0-9]{1,5}$/i.test(launch.target);
        const shortcut = bareAppName ? findStartMenuApp(launch.target) : null;
        const input = { target: shortcut || launch.target };
        if (launch.argumentList) input.argumentList = launch.argumentList;
        if (launch.workingFolder) input.workingFolder = launch.workingFolder;
        lastJson(await exec(LAUNCH_SCRIPT, input, { timeoutMs: 20000 }));
        const after = await readAfter(look);
        clearLook(); // a new window may cover the screen: the next click needs a fresh look
        return { launched: launch.target, ...(launch.args.length ? { argCount: launch.args.length } : {}), observationRequired: true, after };
      });
    },
    async focus(req) {
      return recorded('screen:focus', req, async () => {
        guard(req);
        checkObservation(req);
        const current = look;
        assertControllable(current);
        const win = windowTarget(current, req);
        const fresh = await requireFresh(current, null, null);
        const stillOpen = Array.isArray(fresh.windows) && fresh.windows.length
          ? fresh.windows.find((w) => Number(w.hwnd) === Number(win.hwnd))
          : null;
        if (Array.isArray(fresh.windows) && fresh.windows.length && !stillOpen) {
          throw new Error(`The window "${win.title}" is no longer open. Look at the screen again first.`);
        }
        lastJson(await exec(FOCUS_SCRIPT, { hwnd: win.hwnd }, { timeoutMs: 15000 }));
        const after = await readAfter(current);
        clearLook(); // the screen changed to another window
        const foregroundVerified = after.available === true && Number(after.hwnd) === Number(win.hwnd);
        if (after.available && !foregroundVerified) {
          throw new Error(`Windows did not bring "${win.title}" to the front. Click it yourself, then look again.`);
        }
        return { focused: win.title, app: win.app, foregroundVerified, observationRequired: true, after };
      });
    },
    async wait(req) {
      return recorded('screen:wait', req, async () => {
        guard(req);
        const seconds = req.seconds === undefined || req.seconds === null || req.seconds === '' ? 1 : Number(req.seconds);
        if (!Number.isFinite(seconds) || seconds < 0 || seconds > 10) throw new Error('seconds must be from 0 to 10.');
        const ms = Math.round(seconds * 1000);
        if (ms > 0) lastJson(await exec(WAIT_SCRIPT, { ms }, { timeoutMs: 15000 }));
        return { seconds };
      });
    },
    async click(req) {
      return recorded('screen:click', req, async () => {
        guard(req);
        checkObservation(req);
        const current = look;
        const t = clickTarget(current, req);
        const byElement = req.element !== undefined && req.element !== null && req.element !== '';
        const target = byElement ? current.elements[Number(req.element) - 1] : elementAtPoint(current, t.x, t.y);
        await requireFresh(current, target, byElement ? null : { x: t.x, y: t.y });
        lastJson(await exec(CLICK_SCRIPT, { x: t.x, y: t.y, button: t.button, times: t.times, hwnd: current.hwnd, screen: current.screen, display: current.display?.physical }));
        const after = await readAfter(current);
        clearLook(); // the screen has changed: the next click needs a fresh look
        return { clicked: t.label, x: t.x, y: t.y, button: t.button, times: t.times, observationRequired: true, after };
      });
    },
    async scroll(req) {
      return recorded('screen:scroll', req, async () => {
        guard(req);
        checkObservation(req);
        const direction = req.direction === 'up' ? 'up' : req.direction === 'down' ? 'down' : null;
        if (!direction) throw new Error('Say up or down.');
        const times = req.times === undefined || req.times === null || req.times === '' ? 3 : Number(req.times);
        if (!Number.isInteger(times) || times < 1 || times > 20) throw new Error('times must be a whole number from 1 to 20.');
        const current = look;
        let x;
        let y;
        let target = null;
        if (req.x !== undefined || req.y !== undefined) {
          const t = clickTarget(current, { x: req.x, y: req.y });
          x = t.x;
          y = t.y;
          target = elementAtPoint(current, x, y);
        } else {
          // No point given: scroll in the middle of the active window, not wherever the mouse happens to be.
          const scr = current.screen || { x: 0, y: 0, w: 1920, h: 1080 };
          const wb = current.windowBounds;
          const rawX = wb && wb.w > 0 ? Math.round(wb.x + wb.w / 2) : Math.round((scr.x || 0) + (scr.w || 0) / 2);
          const rawY = wb && wb.h > 0 ? Math.round(wb.y + wb.h / 2) : Math.round((scr.y || 0) + (scr.h || 0) / 2);
          const cx = Math.min((scr.x || 0) + (scr.w || 1920) - 1, Math.max(scr.x || 0, rawX));
          const cy = Math.min((scr.y || 0) + (scr.h || 1080) - 1, Math.max(scr.y || 0, rawY));
          const t = clickTarget(current, { x: cx, y: cy });
          x = t.x;
          y = t.y;
        }
        await requireFresh(current, target, target ? { x, y } : null);
        lastJson(await exec(SCROLL_SCRIPT, { x, y, times, delta: direction === 'up' ? 120 : 4294967176, hwnd: current?.hwnd, screen: current?.screen, display: current?.display?.physical }));
        const after = await readAfter(current);
        clearLook(); // the content may have moved: the next action needs a fresh look
        return { scrolled: direction, times, x, y, observationRequired: true, after };
      });
    },
    async drag(req) {
      return recorded('screen:drag', req, async () => {
        guard(req);
        checkObservation(req);
        const current = look;
        const from = clickTarget(current, { x: req.fromX, y: req.fromY });
        const to = clickTarget(current, { x: req.toX, y: req.toY });
        await requireFresh(current, null, null);
        lastJson(await exec(DRAG_SCRIPT, { fromX: from.x, fromY: from.y, toX: to.x, toY: to.y, hwnd: current.hwnd, screen: current.screen, display: current.display?.physical }));
        const after = await readAfter(current);
        clearLook(); // the screen has changed: the next action needs a fresh look
        return { fromX: from.x, fromY: from.y, toX: to.x, toY: to.y, observationRequired: true, after };
      });
    },
    async type(req) {
      return recorded('screen:type', req, async () => {
        guard(req);
        checkObservation(req);
        const text = String(req.text ?? '');
        if (!text) throw new Error('Nothing to type.');
        if (text.length > MAX_TYPE) throw new Error(`That is more than ${MAX_TYPE} characters. Type it in parts.`);
        const current = look;
        if (!current) throw new Error('Look at the screen first (screen_look), then type.');
        if (current.focused?.password === true) throw new Error('That field is a password field. Atlantis never types a password; ask the person to type it themselves.');
        const fresh = await readTarget(current);
        if (fresh?.focused?.password === true) throw new Error('That field is a password field. Atlantis never types a password; ask the person to type it themselves.');
        verifyFreshObservation(current, fresh, null, null, await nowDisplays());
        lastJson(await exec(KEYS_SCRIPT, { keys: literalKeys(text) }));
        const after = await readAfter(current);
        clearLook(); // typed text can change the window: the next action needs a fresh look
        return { typed: text.length, observationRequired: true, after };
      });
    },
    async window(req) {
      return recorded('screen:window', req, async () => {
        guard(req);
        checkObservation(req);
        const current = look;
        assertControllable(current);
        const plan = windowAction(current, req);
        const fresh = await requireFresh(current, null, null);
        if (plan.windowIndex) {
          const stillOpen = Array.isArray(fresh.windows) && fresh.windows.length
            ? fresh.windows.find((w) => Number(w.hwnd) === Number(plan.hwnd))
            : null;
          if (Array.isArray(fresh.windows) && fresh.windows.length && !stillOpen) {
            throw new Error(`The window "${plan.targetTitle}" is no longer open. Look at the screen again first.`);
          }
        }
        lastJson(await exec(WINDOW_SCRIPT, plan, { timeoutMs: 15000 }));
        const after = await readAfter(current);
        clearLook();
        return {
          action: plan.action, window: plan.targetTitle, hwnd: plan.hwnd,
          ...(plan.x !== undefined ? { x: plan.x, y: plan.y } : {}),
          ...(plan.width !== undefined ? { width: plan.width, height: plan.height } : {}),
          observationRequired: true, after,
        };
      });
    },
    async clipboard(req) {
      return recorded('screen:clipboard', req, async () => {
        guard(req);
        const action = String(req?.action ?? '').trim().toLowerCase();
        if (action !== 'get' && action !== 'set') throw new Error('Say get or set for the clipboard.');
        const text = action === 'set' ? clipboardText(req) : null;
        checkObservation(req);
        const current = look;
        assertControllable(current);
        await requireFresh(current, null, null);
        if (action === 'get') {
          const result = lastJson(await exec(CLIPBOARD_GET_SCRIPT, {}, { timeoutMs: 15000 }));
          const value = typeof result?.text === 'string' ? result.text.slice(0, MAX_CLIPBOARD) : '';
          clearLook();
          return { action: 'get', text: value, length: value.length, truncated: result?.truncated === true, observationRequired: true };
        }
        lastJson(await exec(CLIPBOARD_SET_SCRIPT, { text }, { timeoutMs: 15000 }));
        const after = await readAfter(current);
        clearLook();
        return { action: 'set', length: text.length, observationRequired: true, after };
      });
    },
    async key(req) {
      return recorded('screen:key', req, async () => {
        guard(req);
        checkObservation(req);
        const plan = keyPlan(req.combo);
        if (!plan) throw new Error(`"${req.combo}" is not a key Atlas presses. Use Enter, Tab, Esc, arrows, F1 to F12, letters or digits with ctrl/shift/alt/win, media or volume keys, or punctuation.`);
        const current = look;
        if (!current) throw new Error('Look at the screen first (screen_look), then press keys.');
        await requireFresh(current, null, null);
        if (plan.kind === 'vk') lastJson(await exec(VK_KEYS_SCRIPT, { vks: plan.vks }, { timeoutMs: 15000 }));
        else lastJson(await exec(KEYS_SCRIPT, { keys: plan.keys }, { timeoutMs: 15000 }));
        const after = await readAfter(current);
        clearLook();
        return { pressed: String(req.combo), observationRequired: true, after };
      });
    },
    async cancel(req) {
      guardHost(req);
      const result = leaseStore.cancel(req);
      if (result.cancelled) {
        cancelTokens(result.leaseId);
        look = null;
      }
      return { ...result, observationRequired: true };
    },
    async release(req) {
      guardHost(req);
      const result = leaseStore.release(req);
      if (result.released) {
        cancelTokens(result.leaseId);
        look = null;
      }
      return { ...result, observationRequired: true };
    },
    leaseStatus(req) {
      if (req !== undefined) guardHost(req);
      return leaseStore.status();
    },
    revoke() {
      const current = leaseStore.status();
      leaseStore.revokeAll();
      if (current.active) cancelTokens(current.leaseId);
      look = null;
    },
  };
  return controller;
}

module.exports = {
  create, clickTarget, comboKeys, keyPlan, literalKeys, launchTarget, launchArgs, launchRequest, quoteWindowsArg, windowAction,
  startMenuDirs, findStartMenuApp,
  windowTarget, LOOK_MAX_AGE_MS, MAX_TYPE, MAX_CLIPBOARD,
  hostRequest, elementAtPoint, verifyFreshObservation, STALE_LOOK_ERROR, protectedWindow, sameMonitorList, sameDisplays, PROTECTED_WINDOW_ERROR,
  screenError: screenLease.screenError,
};
