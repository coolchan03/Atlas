'use strict';
/**
 * Screen control for the Windows app: look at the screen, click, type and press keys.
 *
 * No third-party driver library is used, so there is no licence to clear: the screenshot comes from Electron's own
 * desktopCapturer, and the mouse and keyboard go through Windows' user32 calls (SetCursorPos, mouse_event) and .NET's
 * SendKeys, both part of Windows. The list of what is on screen comes from Windows UI Automation, also part of Windows.
 *
 * Rules kept here, whatever the renderer sends:
 * - screen control must be turned on (the renderer passes `enabled`, read from settings) and every action approved;
 * - a click needs a look taken in the last two minutes, and the point must lie inside the screen that look measured;
 * - a click by number must name an element from that look, and is aimed at the element's centre;
 * - typed text is capped and sent as literal characters (SendKeys specials are escaped), so text cannot become key combos.
 */
const { runPs, lastJson } = require('./runps.cjs');
const screenGeometry = require('./screenGeometry.cjs');

const LOOK_MAX_AGE_MS = 2 * 60 * 1000;
const MAX_TYPE = 2000;
const MAX_ELEMENTS = 150;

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
$wr = [AtlasM]::WindowRect($h)
$wb = @{ x = $wr[0]; y = $wr[1]; w = ($wr[2] - $wr[0]); h = ($wr[3] - $wr[1]) }
$root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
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
  [void]$els.Add([pscustomobject]@{ name = [string]$c.Name; type = $t; x = [int]$r.X; y = [int]$r.Y; w = [int]$r.Width; h = [int]$r.Height; enabled = [bool]$c.IsEnabled })
}
$wins = Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object -First 30 | ForEach-Object { [pscustomobject]@{ app = $_.ProcessName; title = $_.MainWindowTitle; hwnd = [int64]$_.MainWindowHandle } }
$mons = [System.Windows.Forms.Screen]::AllScreens | ForEach-Object { [pscustomobject]@{ deviceName = [string]$_.DeviceName; primary = [bool]$_.Primary; x = [int]$_.Bounds.X; y = [int]$_.Bounds.Y; w = [int]$_.Bounds.Width; h = [int]$_.Bounds.Height } }
[pscustomobject]@{ window = [string]$root.Current.Name; hwnd = [int64]$h; windowBounds = $wb; screen = @{ x = $vs.X; y = $vs.Y; w = $vs.Width; h = $vs.Height }; monitors = @($mons); elements = @($els); windows = @($wins) } | ConvertTo-Json -Depth 4 -Compress`;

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

/** Opens an app, file, folder or web address with the Windows default handler. No arguments are passed. */
const LAUNCH_SCRIPT = `$a = $env:ATLAS_ARG | ConvertFrom-Json
Start-Process -FilePath ([string]$a.target)
'{"ok":true}'`;

/** Brings an open window from the last look to the front, restoring it when it was minimized. */
const FOCUS_SCRIPT = `${DPI}
$a = $env:ATLAS_ARG | ConvertFrom-Json
$h = [IntPtr]([int64]$a.hwnd)
if ([AtlasM]::IsIconic($h)) { [AtlasM]::ShowWindowAsync($h, 9) | Out-Null } else { [AtlasM]::ShowWindowAsync($h, 5) | Out-Null }
Start-Sleep -Milliseconds 120
if (-not [AtlasM]::SetForegroundWindow($h)) { throw 'Windows did not let Atlas bring that window to the front. Click it yourself, then look again.' }
'{"ok":true}'`;

/** Waits a short time, for a page, menu or app to finish opening. */
const WAIT_SCRIPT = `$a = $env:ATLAS_ARG | ConvertFrom-Json
Start-Sleep -Milliseconds ([int]$a.ms)
'{"ok":true}'`;

/** Sends keys to the window that has the focus. The renderer-side code has already turned the text into a SendKeys string. */
const KEYS_SCRIPT = `${DPI}
$a = $env:ATLAS_ARG | ConvertFrom-Json
[System.Windows.Forms.SendKeys]::SendWait([string]$a.keys)
'{"ok":true}'`;

/** Text as SendKeys reads it literally: each special character wrapped in braces, line breaks as Enter. */
function literalKeys(text) {
  return String(text).replace(/[+^%~(){}[\]]/g, (c) => `{${c}}`).replace(/\r?\n/g, '{ENTER}');
}

const NAMED_KEYS = {
  enter: 'ENTER', return: 'ENTER', tab: 'TAB', esc: 'ESC', escape: 'ESC', backspace: 'BACKSPACE', delete: 'DELETE', del: 'DELETE',
  up: 'UP', down: 'DOWN', left: 'LEFT', right: 'RIGHT', home: 'HOME', end: 'END', pageup: 'PGUP', pagedown: 'PGDN', space: ' ',
  f1: 'F1', f2: 'F2', f3: 'F3', f4: 'F4', f5: 'F5', f6: 'F6', f7: 'F7', f8: 'F8', f9: 'F9', f10: 'F10', f11: 'F11', f12: 'F12',
};
const MODIFIERS = { ctrl: '^', control: '^', shift: '+', alt: '%' };

/** A combo such as "ctrl+s", "enter" or "alt+f4" as a SendKeys string, or null when it is not one Atlas sends. */
function comboKeys(combo) {
  const parts = String(combo).toLowerCase().split('+').map((p) => p.trim()).filter(Boolean);
  if (!parts.length || parts.length > 4) return null;
  const key = parts.pop();
  let prefix = '';
  for (const m of parts) {
    if (!MODIFIERS[m]) return null;
    prefix += MODIFIERS[m];
  }
  if (prefix.includes('%') && key === 'f4') return null; // closing a window is done by the person
  if (NAMED_KEYS[key]) return `${prefix}${NAMED_KEYS[key].length > 1 ? `{${NAMED_KEYS[key]}}` : NAMED_KEYS[key]}`;
  if (/^[a-z0-9]$/.test(key)) return `${prefix}${key}`;
  return null;
}

/** A target for launch: an app name, path or web address, with no arguments or control characters. */
function launchTarget(req) {
  const target = typeof req?.target === 'string' ? req.target.trim() : '';
  if (!target) throw new Error('Give an app, file, folder or web address to open.');
  if (target.length > 500) throw new Error('That target is too long to open.');
  if (/[\x00-\x1f\x7f]/.test(target)) throw new Error('That target has characters Atlas does not send.');
  if (/^-/.test(target)) throw new Error('Give an app name, path or web address, not an option.');
  return target;
}

/** The open window to focus by its number in the last look. */
function windowTarget(look, req, now = Date.now()) {
  if (!look) throw new Error('Look at the screen first (screen_look), then choose an open window.');
  if (now - look.at > LOOK_MAX_AGE_MS) throw new Error('The last look is more than two minutes old. Look at the screen again first.');
  const n = Number(req?.window);
  const win = Number.isInteger(n) ? (look.windows || [])[n - 1] : undefined;
  if (!win) throw new Error(`There is no open window ${req?.window} in the last look.`);
  if (!win.hwnd) throw new Error(`Window "${win.title}" has no handle to focus.`);
  return { index: n, title: String(win.title || ''), app: String(win.app || ''), hwnd: win.hwnd };
}

/** Where a click goes: an element from the last look (its centre) or a point, checked against that look's screen. */
function clickTarget(look, req, now = Date.now()) {
  if (!look) throw new Error('Look at the screen first (screen_look), then click.');
  if (now - look.at > LOOK_MAX_AGE_MS) throw new Error('The last look is more than two minutes old. Look at the screen again first.');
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
  const button = req.button === 'right' ? 'right' : 'left';
  const times = req.double === true || req.double === 'true' ? 2 : 1;
  return { x, y, button, times, label };
}

function create({ run = runPs, capture } = {}) {
  let look = null;
  let obsCount = 0;
  const guard = (req) => {
    if (!req || req.enabled !== true) throw new Error('Screen control is off. Turn it on under Coding rules first.');
    if (req.approved !== true) throw new Error('The person has not approved this action.');
  };
  const checkObservation = (req) => {
    if (!req || req.observationId === undefined || req.observationId === null || req.observationId === '') return;
    if (!look || String(req.observationId) !== look.observationId) throw new Error('The screen changed since that look. Look at the screen again first.');
  };
  return {
    async look(req) {
      guard(req);
      const data = lastJson(await run(LOOK_SCRIPT, {}, { timeoutMs: 30000 }));
      const base = { ...data, observationId: `obs-${Date.now()}-${++obsCount}`, elements: Array.isArray(data.elements) ? data.elements : [], windows: Array.isArray(data.windows) ? data.windows : [], at: Date.now() };
      const image = capture ? await capture(base).catch(() => null) : null;
      let display = null;
      if (image) {
        try {
          display = screenGeometry.describeCapture(image);
          screenGeometry.assertMeasuredProvenance(display);
        } catch (error) {
          look = null;
          throw error;
        }
      }
      let displayAgreement = null;
      if (image && Array.isArray(data.monitors) && data.monitors.length) {
        displayAgreement = screenGeometry.compareMonitorRects({ electronDisplays: image.displays || [], osDisplays: data.monitors });
        if (displayAgreement.status === 'mismatch') {
          look = null;
          throw new Error('Windows reports a different monitor layout than the app. Look at the screen again first.');
        }
      }
      const displays = image && Array.isArray(image.displays) && image.displays.length ? image.displays : undefined;
      look = { ...base, ...(display ? { display } : {}), ...(displays ? { displays } : {}), ...(displayAgreement ? { displayAgreement } : {}) };
      return { ...look, image };
    },
    async launch(req) {
      guard(req);
      checkObservation(req);
      const target = launchTarget(req);
      lastJson(await run(LAUNCH_SCRIPT, { target }, { timeoutMs: 20000 }));
      look = null; // a new window may cover the screen: the next click needs a fresh look
      return { launched: target };
    },
    async focus(req) {
      guard(req);
      checkObservation(req);
      const win = windowTarget(look, req);
      lastJson(await run(FOCUS_SCRIPT, { hwnd: win.hwnd }, { timeoutMs: 15000 }));
      look = null; // the screen changed to another window
      return { focused: win.title, app: win.app };
    },
    async wait(req) {
      guard(req);
      const seconds = req.seconds === undefined || req.seconds === null || req.seconds === '' ? 1 : Number(req.seconds);
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > 10) throw new Error('seconds must be from 0 to 10.');
      const ms = Math.round(seconds * 1000);
      if (ms > 0) lastJson(await run(WAIT_SCRIPT, { ms }, { timeoutMs: 15000 }));
      return { seconds };
    },
    async click(req) {
      guard(req);
      checkObservation(req);
      const current = look;
      const t = clickTarget(current, req);
      lastJson(await run(CLICK_SCRIPT, { x: t.x, y: t.y, button: t.button, times: t.times, hwnd: current.hwnd, screen: current.screen, display: current.display?.physical }));
      look = null; // the screen has changed: the next click needs a fresh look
      return { clicked: t.label, x: t.x, y: t.y, button: t.button, times: t.times };
    },
    async scroll(req) {
      guard(req);
      checkObservation(req);
      const direction = req.direction === 'up' ? 'up' : req.direction === 'down' ? 'down' : null;
      if (!direction) throw new Error('Say up or down.');
      const times = req.times === undefined || req.times === null || req.times === '' ? 3 : Number(req.times);
      if (!Number.isInteger(times) || times < 1 || times > 20) throw new Error('times must be a whole number from 1 to 20.');
      const current = look;
      let x;
      let y;
      if (req.x !== undefined || req.y !== undefined) {
        const t = clickTarget(current, { x: req.x, y: req.y });
        x = t.x;
        y = t.y;
      }
      lastJson(await run(SCROLL_SCRIPT, { x, y, times, delta: direction === 'up' ? 120 : 4294967176, hwnd: current?.hwnd, screen: current?.screen, display: current?.display?.physical }));
      look = null; // the content may have moved: the next action needs a fresh look
      return { scrolled: direction, times };
    },
    async drag(req) {
      guard(req);
      checkObservation(req);
      const current = look;
      const from = clickTarget(current, { x: req.fromX, y: req.fromY });
      const to = clickTarget(current, { x: req.toX, y: req.toY });
      lastJson(await run(DRAG_SCRIPT, { fromX: from.x, fromY: from.y, toX: to.x, toY: to.y, hwnd: current.hwnd, screen: current.screen, display: current.display?.physical }));
      look = null; // the screen has changed: the next action needs a fresh look
      return { fromX: from.x, fromY: from.y, toX: to.x, toY: to.y };
    },
    async type(req) {
      guard(req);
      checkObservation(req);
      const text = String(req.text ?? '');
      if (!text) throw new Error('Nothing to type.');
      if (text.length > MAX_TYPE) throw new Error(`That is more than ${MAX_TYPE} characters. Type it in parts.`);
      lastJson(await run(KEYS_SCRIPT, { keys: literalKeys(text) }));
      look = null; // typed text can change the window: the next action needs a fresh look
      return { typed: text.length };
    },
    async key(req) {
      guard(req);
      checkObservation(req);
      const keys = comboKeys(req.combo);
      if (!keys) throw new Error(`"${req.combo}" is not a key Atlas presses. Use Enter, Tab, Esc, arrows, F1 to F12, or ctrl/shift/alt with a letter or digit.`);
      lastJson(await run(KEYS_SCRIPT, { keys }));
      look = null;
      return { pressed: String(req.combo) };
    },
  };
}

module.exports = { create, clickTarget, comboKeys, literalKeys, launchTarget, windowTarget, LOOK_MAX_AGE_MS, MAX_TYPE };
