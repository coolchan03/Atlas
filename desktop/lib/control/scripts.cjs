'use strict';
// PowerShell used for the things Windows only lets you do through its own APIs (mouse, keys, windows). A script never has the
// person's or the AI's text pasted into it: values travel in the ATLAS_ARGS environment variable as JSON and are read inside, so a
// quote or a semicolon in a window title cannot change what the script does.

const USER32 = `Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class A {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, int data, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
}
'@
Add-Type -AssemblyName System.Windows.Forms
$a = $env:ATLAS_ARGS | ConvertFrom-Json
`;

const SCRIPTS = {
  'windows.list': `Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object @{n='pid';e={$_.Id}}, @{n='process';e={$_.ProcessName}}, @{n='title';e={$_.MainWindowTitle}} | ConvertTo-Json -Compress`,
  'windows.focus': `${USER32}
$p = Get-Process | Where-Object { $_.MainWindowTitle -and $_.MainWindowTitle -like ('*' + $a.title + '*') } | Select-Object -First 1
if (-not $p) { Write-Output (@{ found = $false } | ConvertTo-Json -Compress); exit 0 }
[void][A]::ShowWindow($p.MainWindowHandle, 9); [void][A]::SetForegroundWindow($p.MainWindowHandle)
Write-Output (@{ found = $true; title = $p.MainWindowTitle } | ConvertTo-Json -Compress)`,
  'mouse.position': `${USER32}
$p = New-Object A+POINT; [void][A]::GetCursorPos([ref]$p)
Write-Output (@{ x = $p.X; y = $p.Y } | ConvertTo-Json -Compress)`,
  'mouse.move': `${USER32}
[void][A]::SetCursorPos([int]$a.x, [int]$a.y)
Write-Output (@{ x = [int]$a.x; y = [int]$a.y } | ConvertTo-Json -Compress)`,
  'mouse.click': `${USER32}
if ($null -ne $a.x) { [void][A]::SetCursorPos([int]$a.x, [int]$a.y); Start-Sleep -Milliseconds 40 }
$down = 0x2; $up = 0x4
if ($a.button -eq 'right') { $down = 0x8; $up = 0x10 } elseif ($a.button -eq 'middle') { $down = 0x20; $up = 0x40 }
$times = 1; if ($a.double) { $times = 2 }
for ($i = 0; $i -lt $times; $i++) { [A]::mouse_event($down, 0, 0, 0, [UIntPtr]::Zero); [A]::mouse_event($up, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60 }
$p = New-Object A+POINT; [void][A]::GetCursorPos([ref]$p)
Write-Output (@{ clicked = $true; x = $p.X; y = $p.Y } | ConvertTo-Json -Compress)`,
  'mouse.scroll': `${USER32}
[A]::mouse_event(0x800, 0, 0, [int]($a.amount * 120), [UIntPtr]::Zero)
Write-Output (@{ scrolled = [int]$a.amount } | ConvertTo-Json -Compress)`,
  'system.info': `$os = Get-CimInstance Win32_OperatingSystem; $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$gpu = @(Get-CimInstance Win32_VideoController | ForEach-Object { @{ name = $_.Name; memoryMB = [math]::Round($_.AdapterRAM / 1MB) } })
$disks = @(Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -in 2,3 } | ForEach-Object { @{ drive = $_.DeviceID; label = $_.VolumeName; sizeGB = [math]::Round($_.Size / 1GB, 1); freeGB = [math]::Round($_.FreeSpace / 1GB, 1) } })
$bat = Get-CimInstance Win32_Battery | Select-Object -First 1
Write-Output (@{ os = $os.Caption; version = $os.Version; cpu = $cpu.Name; cores = $cpu.NumberOfCores; threads = $cpu.NumberOfLogicalProcessors; memoryGB = [math]::Round($os.TotalVisibleMemorySize / 1MB, 1); freeMemoryGB = [math]::Round($os.FreePhysicalMemory / 1MB, 1); gpu = $gpu; disks = $disks; battery = $(if ($bat) { @{ percent = $bat.EstimatedChargeRemaining; charging = ($bat.BatteryStatus -eq 2) } } else { $null }); lastBoot = $os.LastBootUpTime.ToString('s') } | ConvertTo-Json -Compress -Depth 5)`,
  'processes.list': `Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 40 @{n='pid';e={$_.Id}}, @{n='name';e={$_.ProcessName}}, @{n='memoryMB';e={[math]::Round($_.WorkingSet64 / 1MB)}}, @{n='title';e={$_.MainWindowTitle}} | ConvertTo-Json -Compress`,
  'processes.stop': `$a = $env:ATLAS_ARGS | ConvertFrom-Json
if ($a.pid) { $p = Get-Process -Id ([int]$a.pid) -ErrorAction SilentlyContinue } else { $p = @(Get-Process -Name ([string]$a.name) -ErrorAction SilentlyContinue) }
if (-not $p) { Write-Output (@{ stopped = 0 } | ConvertTo-Json -Compress); exit 0 }
$n = @($p).Count; $p | Stop-Process -Force
Write-Output (@{ stopped = $n } | ConvertTo-Json -Compress)`,
  'apps.launch': `$a = $env:ATLAS_ARGS | ConvertFrom-Json
if ($a.args) { Start-Process -FilePath ([string]$a.name) -ArgumentList ([string]$a.args) } else { Start-Process -FilePath ([string]$a.name) }
Write-Output (@{ started = [string]$a.name } | ConvertTo-Json -Compress)`,
  'system.which': `$a = $env:ATLAS_ARGS | ConvertFrom-Json
$c = Get-Command ([string]$a.program) -ErrorAction SilentlyContinue | Select-Object -First 1
Write-Output (@{ installed = [bool]$c; path = $(if ($c) { $c.Source } else { $null }) } | ConvertTo-Json -Compress)`,
  'power.lock': `rundll32.exe user32.dll,LockWorkStation
Write-Output (@{ locked = $true } | ConvertTo-Json -Compress)`,
  'audio.volume': `$a = $env:ATLAS_ARGS | ConvertFrom-Json
$sh = New-Object -ComObject WScript.Shell
if ($a.action -eq 'mute') { $sh.SendKeys([char]173) } else { $k = 175; if ($a.action -eq 'down') { $k = 174 }; $n = 5; if ($a.steps) { $n = [int]$a.steps }; for ($i = 0; $i -lt $n; $i++) { $sh.SendKeys([char]$k) } }
Write-Output (@{ done = [string]$a.action } | ConvertTo-Json -Compress)`,
  'system.network': `$ad = @(Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | ForEach-Object { $ip = (Get-NetIPAddress -InterfaceIndex $_.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Select-Object -First 1).IPAddress; @{ name = $_.Name; kind = $_.InterfaceDescription; speed = $_.LinkSpeed; ip = $ip } })
Write-Output (@{ adapters = $ad } | ConvertTo-Json -Compress -Depth 4)`,
  'system.startup': `Get-CimInstance Win32_StartupCommand | Select-Object -First 60 Name, Command, Location | ConvertTo-Json -Compress`,
  'apps.installed': `$k = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
Get-ItemProperty $k -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName } | Sort-Object DisplayName -Unique | Select-Object -First 300 @{n='name';e={$_.DisplayName}}, @{n='version';e={$_.DisplayVersion}}, @{n='publisher';e={$_.Publisher}} | ConvertTo-Json -Compress`,
  'system.tasks': `Get-ScheduledTask | Where-Object { $_.State -ne 'Disabled' } | Select-Object -First 100 TaskName, TaskPath, @{n='state';e={[string]$_.State}} | ConvertTo-Json -Compress`,
  'files.zip': `$a = $env:ATLAS_ARGS | ConvertFrom-Json
if (Test-Path -LiteralPath $a.to) { Write-Error 'A file with that name already exists.'; exit 1 }
Compress-Archive -LiteralPath $a.path -DestinationPath $a.to
Write-Output (@{ zip = [string]$a.to; sizeMB = [math]::Round((Get-Item -LiteralPath $a.to).Length / 1MB, 2) } | ConvertTo-Json -Compress)`,
  'files.unzip': `$a = $env:ATLAS_ARGS | ConvertFrom-Json
Expand-Archive -LiteralPath $a.path -DestinationPath $a.to
Write-Output (@{ folder = [string]$a.to; files = @(Get-ChildItem -LiteralPath $a.to -Recurse -File).Count } | ConvertTo-Json -Compress)`,
  'windows.arrange': `${USER32}
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class W { [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int ht, bool repaint); }
'@
$p = Get-Process | Where-Object { $_.MainWindowTitle -and $_.MainWindowTitle -like ('*' + $a.title + '*') } | Select-Object -First 1
if (-not $p) { Write-Output (@{ found = $false } | ConvertTo-Json -Compress); exit 0 }
$wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$h = $p.MainWindowHandle
switch ($a.position) {
  'maximize' { [void][A]::ShowWindow($h, 3) }
  'minimize' { [void][A]::ShowWindow($h, 6) }
  'restore' { [void][A]::ShowWindow($h, 9) }
  'left' { [void][A]::ShowWindow($h, 9); [void][W]::MoveWindow($h, $wa.X, $wa.Y, [int]($wa.Width / 2), $wa.Height, $true) }
  'right' { [void][A]::ShowWindow($h, 9); [void][W]::MoveWindow($h, $wa.X + [int]($wa.Width / 2), $wa.Y, [int]($wa.Width / 2), $wa.Height, $true) }
  'top' { [void][A]::ShowWindow($h, 9); [void][W]::MoveWindow($h, $wa.X, $wa.Y, $wa.Width, [int]($wa.Height / 2), $true) }
  'bottom' { [void][A]::ShowWindow($h, 9); [void][W]::MoveWindow($h, $wa.X, $wa.Y + [int]($wa.Height / 2), $wa.Width, [int]($wa.Height / 2), $true) }
}
Write-Output (@{ found = $true; title = $p.MainWindowTitle; position = [string]$a.position } | ConvertTo-Json -Compress)`,
  'power.sleep': `rundll32.exe powrprof.dll,SetSuspendState 0,1,0
Write-Output (@{ sleeping = $true } | ConvertTo-Json -Compress)`,
  'keys.send': `${USER32}
[System.Windows.Forms.SendKeys]::SendWait([string]$a.sequence)
Write-Output (@{ sent = $true } | ConvertTo-Json -Compress)`,
};

/** Text typed as keystrokes: SendKeys treats + ^ % ~ ( ) { } [ ] as commands, so each is wrapped in braces to mean itself. */
function escapeForSendKeys(text) {
  return String(text).replace(/\r\n|\r|\n/g, '\n').replace(/[+^%~(){}[\]]/g, (c) => `{${c}}`).replace(/\n/g, '{ENTER}');
}

const NAMED = { enter: '{ENTER}', tab: '{TAB}', esc: '{ESC}', escape: '{ESC}', space: ' ', backspace: '{BACKSPACE}', delete: '{DELETE}', home: '{HOME}', end: '{END}', pageup: '{PGUP}', pagedown: '{PGDN}', up: '{UP}', down: '{DOWN}', left: '{LEFT}', right: '{RIGHT}' };

/** "ctrl+shift+t" to SendKeys form ("^+t"). The Windows key cannot be sent this way and is refused with a sentence. */
function keysToSequence(combo) {
  const parts = String(combo).toLowerCase().split('+').map((s) => s.trim()).filter(Boolean);
  if (parts.includes('win')) return { error: 'The Windows key cannot be pressed. Use the open action or a command instead.' };
  const key = parts.pop();
  const mods = parts.map((m) => ({ ctrl: '^', alt: '%', shift: '+' }[m] ?? '')).join('');
  const named = NAMED[key] ?? (/^f(?:[1-9]|1[0-2])$/.test(key) ? `{${key.toUpperCase()}}` : key);
  return { sequence: `${mods}${mods && named.length > 1 && !named.startsWith('{') ? `(${named})` : named}` };
}

module.exports = { SCRIPTS, escapeForSendKeys, keysToSequence };
