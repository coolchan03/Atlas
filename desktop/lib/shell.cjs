'use strict';
/**
 * Runs one shell command for the coding tools on Windows.
 *
 * What is enforced on Windows (audit D01):
 * - off unless the person turned shell access on (the caller passes `enabled`, read from settings);
 * - approval at the native host boundary: desktop/main.cjs asks the person in a Windows dialog and consumes a
 *   single-use grant before calling this module (desktop/lib/grants.cjs). The `approved` flag here only means the
 *   trusted host already checked that; a renderer value is never copied in;
 * - the command runs inside a Windows Job Object made by a small PowerShell launcher (JOB_LAUNCHER_SCRIPT):
 *   kill-on-job-close (children cannot outlive the launcher), a job memory limit, a per-job user-mode CPU time limit,
 *   and an active-process limit. If the job cannot be made or the process cannot be put in it, the command does NOT run;
 * - the working folder is resolved through symlinks and must be the allowed folder or inside one; the process starts
 *   in that real folder with ATLAS_* variables removed from its environment;
 * - every command has a time limit (30 minutes by default) and its output is capped at 4 MB;
 * - a short denylist still turns away commands that wipe a drive, change boot or security settings, or shut the PC down;
 * - a command streams its output and can be stopped; on Windows stopping ends the launcher (closing the job kills every
 *   child it started) and uses taskkill on the process tree; elsewhere the whole process group gets SIGTERM then SIGKILL.
 *
 * File access on Windows (audit N07): the command runs in an AppContainer named Atlantis.Shell together with the job.
 * Windows lets that container read only objects that grant its SID (or ALL APPLICATION PACKAGES, such as Windows system
 * folders). Before each run the trusted folders (the allowed folders, or the working folder when no list was set) and a
 * private temp folder receive an explicit AppContainer ACL grant through icacls. Other user files do not grant that SID,
 * so a read there fails with an OS access denial even after the command changes its own current folder. A path preflight
 * also refuses literal paths outside the trusted roots before anything starts. If the AppContainer or ACL cannot be
 * set, the command does NOT run and nothing falls back to an unsandboxed shell. This still needs a real Windows host
 * test; on other platforms the development shell keeps only the process-group limits.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const connectedProjects = require('./connectedProjects.cjs');
const protectedPaths = require('./protectedPaths.cjs');

const TIMEOUT_MS = 30 * 60 * 1000; // long builds and installs are normal for a coding agent
const OUTPUT_CAP = 4 * 1024 * 1024;
const DEFAULT_BUDGETS = { memoryLimitMb: 2048, cpuLimitMs: 15 * 60 * 1000, maxProcesses: 64 };
const MIN_TIMEOUT_MS = 100;
const MAX_MEMORY_MB = 4096;
const MIN_MEMORY_MB = 128;
const MAX_CPU_MS = 30 * 60 * 1000;
const MIN_CPU_MS = 1000;
const MAX_PROCESSES = 64;

/** Commands that are never run, approved or not: they wipe a drive or the system folders, change boot or security settings, or power the PC off. */
const BLOCKED = [
  [/\bformat-volume\b|\bformat(\.com)?\s+[a-z]:/i, 'formatting a drive'],
  [/\b(clear-disk|diskpart|remove-partition|initialize-disk)\b/i, 'changing disks or partitions'],
  [/\b(rm|rmdir|rd|del|erase|remove-item|ri)\b[^\n]*(-recurse|-r\w*|\/s\b|-force)[^\n]*(\s|['"])([a-z]:\\?|\/|~|\$env:(userprofile|systemroot|windir|programfiles)\\?)(\s|['"]|$|\*)/i, 'deleting a whole drive or system folder'],
  [/\b(rm|rd|del|erase|remove-item|ri)\b[^\n]*([a-z]:\\(windows|users|program files)\b)/i, 'deleting system folders'],
  [/\b(stop-computer|restart-computer|shutdown(\.exe)?|logoff)\b/i, 'shutting down or restarting the PC'],
  [/\b(bcdedit|bootrec|cipher\s+\/w)\b/i, 'changing boot settings or wiping free space'],
  [/\bset-executionpolicy\b|\breg(\.exe)?\s+(delete|add)\b[^\n]*\b(hklm|hkey_local_machine)\b/i, 'changing system security or the registry'],
  [/\bset-mppreference\b|\bdisable-windowsoptionalfeature\b|\bnetsh\s+advfirewall\s+set\b/i, 'turning off protection'],
  [/\b(takeown|icacls|cacls|set-acl)\b/i, 'changing file ownership or permissions'],
  [/\breg(\.exe)?\s+(add|delete|import|copy|restore|load|unload)\b/i, 'changing the registry'],
  [/\b(set-itemproperty|new-itemproperty|remove-itemproperty|new-item)\b[^\n]*(hklm:|hkcu:|hkey_local_machine|hkey_current_user)/i, 'changing the registry'],
  [/\b(sc(\.exe)?\s+(create|delete|config|failure|sdset)|new-service|set-service)\b/i, 'changing Windows services'],
  [/\b(schtasks|register-scheduledtask)\b[^\n]*(\/create|\/ru\s+system|runlevel\s+highest)/i, 'changing scheduled tasks or running as System'],
  [/\b(start-process|runas|sudo|gsudo)\b[^\n]*(\-verb\s+runas|\/runas|runas)/i, 'raising privileges'],
  [/\b(vssadmin|wmic\s+shadowcopy|wbadmin)\b[^\n]*delete\b/i, 'deleting backups or shadow copies'],
  [/\b(manage-bde|fsutil|chkdsk\s+[a-z]:\s*\/f|sfc\s+\/scannow|wevtutil\s+cl|clear-eventlog|auditpol|enable-psremoting)\b/i, 'changing disk, boot or security settings'],
  [/\bnet\s+(user|localgroup)\b[^\n]*(\/add|administrators)/i, 'changing local accounts or administrator groups'],
];

/**
 * Fixed PowerShell launcher that puts itself (and therefore every child it starts) into a Windows Job Object with
 * limits, then runs the command kept in ATLAS_SHELL_COMMAND. The user's command is never pasted into this script.
 * Flags: 0x2000 kill on job close, 0x0200 job memory, 0x0004 per-job user time, 0x0008 active process limit.
 * Class 9 is JobObjectExtendedLimitInformation. Limits come from ATLAS_JOB_SPEC (JSON).
 */
const JOB_LAUNCHER_SCRIPT = `$ErrorActionPreference = 'Stop'
$spec = $env:ATLAS_JOB_SPEC | ConvertFrom-Json
$roots = @($env:ATLAS_TRUSTED_ROOTS | ConvertFrom-Json)
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class AtlasJob {
  [StructLayout(LayoutKind.Sequential)] public struct IO_COUNTERS {
    public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount;
  }
  [StructLayout(LayoutKind.Sequential)] public struct BASIC_LIMITS {
    public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
    public uint LimitFlags;
    public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
    public uint ActiveProcessLimit;
    public UIntPtr Affinity;
    public uint PriorityClass, SchedulingClass;
  }
  [StructLayout(LayoutKind.Sequential)] public struct EXTENDED_LIMITS {
    public BASIC_LIMITS BasicLimitInformation;
    public IO_COUNTERS IoInfo;
    public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
  }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern IntPtr CreateJobObject(IntPtr attributes, string name);
  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool SetInformationJobObject(IntPtr job, int infoClass, ref EXTENDED_LIMITS info, uint length);
  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll")]
  public static extern IntPtr GetCurrentProcess();
}
public static class AtlasBox {
  [StructLayout(LayoutKind.Sequential)] public struct SECURITY_CAPABILITIES {
    public IntPtr AppContainerSid;
    public IntPtr Capabilities;
    public uint CapabilityCount;
    public uint Reserved;
  }
  [StructLayout(LayoutKind.Sequential)] public struct SID_AND_ATTRIBUTES {
    public IntPtr Sid;
    public uint Attributes;
  }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct STARTUPINFO {
    public int cb;
    public string lpReserved;
    public string lpDesktop;
    public string lpTitle;
    public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
    public short wShowWindow, cbReserved2;
    public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
  }
  [StructLayout(LayoutKind.Sequential)] public struct STARTUPINFOEX {
    public STARTUPINFO StartupInfo;
    public IntPtr lpAttributeList;
  }
  [StructLayout(LayoutKind.Sequential)] public struct PROCESS_INFORMATION {
    public IntPtr hProcess, hThread;
    public int dwProcessId, dwThreadId;
  }
  [DllImport("userenv.dll", CharSet = CharSet.Unicode)] static extern int CreateAppContainerProfile(string name, string displayName, string description, IntPtr capabilities, uint count, out IntPtr sid);
  [DllImport("userenv.dll", CharSet = CharSet.Unicode)] static extern int DeriveAppContainerSidFromAppContainerName(string name, out IntPtr sid);
  [DllImport("advapi32.dll", SetLastError = true)] static extern bool ConvertSidToStringSidW(IntPtr sid, out IntPtr str);
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool ConvertStringSidToSidW(string str, out IntPtr sid);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr LocalFree(IntPtr mem);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attr, IntPtr value, IntPtr size, IntPtr prev, IntPtr ret);
  [DllImport("kernel32.dll", SetLastError = true)] static extern void DeleteProcThreadAttributeList(IntPtr list);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CreateProcessW(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref STARTUPINFOEX si, out PROCESS_INFORMATION pi);
  [DllImport("kernel32.dll", SetLastError = true)] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetExitCodeProcess(IntPtr h, out uint code);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr GetStdHandle(int n);
  public static IntPtr EnsureProfile() {
    IntPtr sid;
    int hr = CreateAppContainerProfile("Atlantis.Shell", "Atlantis Shell", "Sandboxed shell commands", IntPtr.Zero, 0, out sid);
    if (hr == unchecked((int)0x800700B7)) hr = DeriveAppContainerSidFromAppContainerName("Atlantis.Shell", out sid);
    if (hr < 0 || sid == IntPtr.Zero) throw new Exception("AppContainer profile failed: 0x" + hr.ToString("X8"));
    return sid;
  }
  public static string SidString(IntPtr sid) {
    IntPtr p;
    if (!ConvertSidToStringSidW(sid, out p)) throw new Exception("SID string failed: " + Marshal.GetLastWin32Error());
    try { return Marshal.PtrToStringUni(p); } finally { LocalFree(p); }
  }
  public static int Launch(string encoded, string cwd, IntPtr sid) {
    string[] caps = new string[] { "S-1-15-3-1", "S-1-15-3-2", "S-1-15-3-3" };
    IntPtr[] capSids = new IntPtr[caps.Length];
    for (int i = 0; i < caps.Length; i++) if (!ConvertStringSidToSidW(caps[i], out capSids[i])) throw new Exception("Capability SID failed: " + Marshal.GetLastWin32Error());
    int attrItemSize = Marshal.SizeOf(typeof(SID_AND_ATTRIBUTES));
    IntPtr attrsPtr = Marshal.AllocHGlobal(attrItemSize * capSids.Length);
    for (int i = 0; i < capSids.Length; i++) {
      SID_AND_ATTRIBUTES item = new SID_AND_ATTRIBUTES();
      item.Sid = capSids[i];
      item.Attributes = 0x4;
      Marshal.StructureToPtr(item, new IntPtr(attrsPtr.ToInt64() + i * attrItemSize), false);
    }
    SECURITY_CAPABILITIES sc = new SECURITY_CAPABILITIES();
    sc.AppContainerSid = sid;
    sc.Capabilities = attrsPtr;
    sc.CapabilityCount = (uint)capSids.Length;
    sc.Reserved = 0;
    IntPtr scPtr = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(SECURITY_CAPABILITIES)));
    Marshal.StructureToPtr(sc, scPtr, false);
    IntPtr attrSize = IntPtr.Zero;
    InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref attrSize);
    IntPtr attrList = Marshal.AllocHGlobal(attrSize);
    try {
      if (!InitializeProcThreadAttributeList(attrList, 1, 0, ref attrSize)) throw new Exception("Attribute list failed: " + Marshal.GetLastWin32Error());
      if (!UpdateProcThreadAttribute(attrList, 0, (IntPtr)0x20009, scPtr, (IntPtr)Marshal.SizeOf(typeof(SECURITY_CAPABILITIES)), IntPtr.Zero, IntPtr.Zero)) throw new Exception("AppContainer attribute failed: " + Marshal.GetLastWin32Error());
      STARTUPINFOEX si = new STARTUPINFOEX();
      si.StartupInfo.cb = Marshal.SizeOf(typeof(STARTUPINFOEX));
      si.StartupInfo.dwFlags = 0x00000100;
      si.StartupInfo.hStdInput = GetStdHandle(-10);
      si.StartupInfo.hStdOutput = GetStdHandle(-11);
      si.StartupInfo.hStdError = GetStdHandle(-12);
      si.lpAttributeList = attrList;
      PROCESS_INFORMATION pi;
      StringBuilder cmd = new StringBuilder("powershell.exe -NoProfile -NonInteractive -EncodedCommand " + encoded);
      if (!CreateProcessW(null, cmd, IntPtr.Zero, IntPtr.Zero, true, 0x00080000, IntPtr.Zero, cwd, ref si, out pi)) throw new Exception("AppContainer process failed: " + Marshal.GetLastWin32Error());
      WaitForSingleObject(pi.hProcess, 0xFFFFFFFF);
      uint code;
      GetExitCodeProcess(pi.hProcess, out code);
      CloseHandle(pi.hProcess);
      CloseHandle(pi.hThread);
      return unchecked((int)code);
    } finally {
      DeleteProcThreadAttributeList(attrList);
      Marshal.FreeHGlobal(attrList);
      Marshal.FreeHGlobal(scPtr);
      Marshal.FreeHGlobal(attrsPtr);
    }
  }
}
'@
$job = [AtlasJob]::CreateJobObject([IntPtr]::Zero, $null)
if ($job -eq [IntPtr]::Zero) { [Console]::Error.WriteLine('Atlantis could not create a Windows job object, so the command was not run.'); exit 125 }
$info = New-Object AtlasJob+EXTENDED_LIMITS
$info.BasicLimitInformation.LimitFlags = [uint32](0x2000 -bor 0x0200 -bor 0x0004 -bor 0x0008)
$info.BasicLimitInformation.PerJobUserTimeLimit = [int64]$spec.cpuLimitMs * 10000
$info.BasicLimitInformation.ActiveProcessLimit = [uint32]$spec.maxProcesses
$info.JobMemoryLimit = [UIntPtr]([uint64]$spec.memoryLimitMb * 1048576)
$size = [uint32][Runtime.InteropServices.Marshal]::SizeOf([type][AtlasJob+EXTENDED_LIMITS])
if (-not [AtlasJob]::SetInformationJobObject($job, 9, [ref]$info, $size)) { [Console]::Error.WriteLine('Atlantis could not set the Windows job limits, so the command was not run.'); exit 125 }
if (-not [AtlasJob]::AssignProcessToJobObject($job, [AtlasJob]::GetCurrentProcess())) { [Console]::Error.WriteLine('Atlantis could not put the command in a Windows job, so it was not run.'); exit 125 }
if ($roots.Count -eq 0) { [Console]::Error.WriteLine('Atlantis has no trusted folder for the sandboxed command, so it was not run.'); exit 125 }
try {
  $sid = [AtlasBox]::EnsureProfile()
  $sidText = [AtlasBox]::SidString($sid)
  foreach ($root in $roots) {
    $target = [string]$root
    if (-not (Test-Path -LiteralPath $target -PathType Container)) { throw "Trusted folder not found: $target" }
    & icacls.exe $target /grant ('*' + $sidText + ':(OI)(CI)M') /Q /C | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not grant the sandbox access to $target" }
  }
  $tempRoot = Join-Path $env:LOCALAPPDATA 'Atlantis\\shell-temp'
  New-Item -ItemType Directory -Force -Path $tempRoot | Out-Null
  & icacls.exe $tempRoot /grant ('*' + $sidText + ':(OI)(CI)M') /Q /C | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not prepare the sandbox temp folder.' }
  $env:TEMP = $tempRoot
  $env:TMP = $tempRoot
  $inner = '& ([ScriptBlock]::Create($env:ATLAS_SHELL_COMMAND))'
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($inner))
  $code = [AtlasBox]::Launch($encoded, (Get-Location).Path, $sid)
  exit $code
} catch {
  [Console]::Error.WriteLine('Atlantis could not start the sandboxed command: ' + $_.Exception.Message)
  exit 125
}`;

/** Truthful description of the isolation, for docs, diagnostics and tests. */
const ISOLATION = {
  windows: 'Windows Job Object with kill-on-close, job memory limit, per-job CPU time limit and active-process limit, plus an AppContainer token (Atlantis.Shell) with explicit AppContainer ACL grants only for the trusted folders and a private temp folder. Path preflight refuses literal paths outside the trusted roots. Needs a real Windows host test.',
  other: 'Development shells run in a separate process group that is killed on stop or timeout. Job memory, CPU, process limits and AppContainer file isolation are enforced only on Windows.',
};

const active = new Set();

/** Why a command is refused, or null when it may go ahead. */
function blockedReason(command) {
  if (protectedPaths.commandMentionsProtected(command)) return 'Atlantis does not run commands that touch a protected Windows system area.';
  for (const [pattern, why] of BLOCKED) if (pattern.test(command)) return why;
  return null;
}

/** The real path of a folder (symlinks resolved), so a link cannot point outside an allowed folder. */
function resolveFolder(p) {
  try { return fs.realpathSync(p); } catch { return path.resolve(String(p)); }
}

/** True when `cwd` is one of the allowed folders or inside one. An empty list allows any folder (the person set no limit). */
function folderAllowed(cwd, folders) {
  if (!Array.isArray(folders) || !folders.length) return true;
  const target = resolveFolder(cwd);
  const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
  return folders.filter((f) => typeof f === 'string' && f.trim()).some((f) => {
    const root = resolveFolder(f.trim());
    const rel = path.relative(root, target);
    return same(root, target) || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
  });
}

/** The trusted folders for a Windows run: the allowed folders, or the working folder when no list was set. */
function trustedRootsFor(folders, cwd) {
  const list = (Array.isArray(folders) ? folders : []).filter((f) => typeof f === 'string' && f.trim()).map((f) => resolveFolder(f.trim()));
  const roots = [...new Set(list)];
  if (roots.length) return roots;
  return cwd ? [resolveFolder(cwd)] : [];
}

/** True when `target` is inside one of the trusted roots (symlinks resolved). */
function isInsideRoots(target, roots, platform = process.platform) {
  const t = resolveFolder(target);
  return roots.some((root) => {
    const r = resolveFolder(root);
    const same = platform === 'win32' ? r.toLowerCase() === t.toLowerCase() : r === t;
    const rel = path.relative(r, t);
    return same || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
  });
}

/** Refuse a trusted root that would grant the whole drive, Windows folders or the whole user profile. */
function tooBroadRoot(root, platform = process.platform) {
  if (platform === 'win32' && protectedPaths.protectedReason(String(root))) return true;
  const resolved = path.resolve(root);
  if (path.dirname(resolved) === resolved) return true;
  if (platform !== 'win32') return false;
  const raw = String(root).replace(/\//g, '\\').replace(/\\+$/, '');
  if (/^[a-z]:\\(windows|users|program files( \(x86\))?|programdata)(\\|$)/i.test(raw)) return true;
  if (/^[a-z]:$/i.test(raw)) return true;
  const win = resolved.replace(/\//g, '\\').replace(/\\+$/, '');
  return win.toLowerCase() === path.resolve(os.homedir()).toLowerCase();
}

const stripQuote = (token) => token.replace(/^["']|["']$/g, '').replace(/[),]+$/, '');
const isUrlOrFlag = (token) => /^[a-z][a-z0-9+.-]*:\/\//i.test(token) || /^-[^\\/]+$/.test(token) || /^\/[A-Za-z?]$/.test(token);
const SHELL_CD = new Set(['cd', 'set-location', 'sl', 'pushd', 'chdir']);

/** Expand the usual home path references so a preflight can compare them with the trusted roots. */
function expandHomeToken(token) {
  const home = os.homedir();
  if (/^~([\\/]|$)/.test(token)) return path.join(home, token.slice(1));
  if (/^\$env:(userprofile|home)([\\/]|$)/i.test(token)) return home + token.replace(/^\$env:(userprofile|home)/i, '');
  if (/^%(userprofile|home)%([\\/]|$)/i.test(token)) return home + token.replace(/^%(userprofile|home)%/i, '');
  return token;
}

/** Resolve one command token against the current folder when it looks like a path. */
function tokenTarget(token, currentDir, platform) {
  const expanded = expandHomeToken(token);
  const winDrive = /^[A-Za-z]:[\\/]/.test(expanded) || /^\\\\/.test(expanded);
  const posixAbs = expanded.startsWith('/');
  if (!winDrive && !posixAbs && !/[\\/]/.test(expanded) && !expanded.startsWith('..') && !expanded.startsWith('.')) return null;
  if (winDrive && platform === 'win32' && process.platform !== 'win32') return path.win32.normalize(expanded);
  return path.resolve(currentDir, path.sep === '/' ? expanded.replace(/\\/g, '/') : expanded);
}

/**
 * Windows path preflight: refuses a command that names a path outside the trusted roots, including one reached after
 * cd / Set-Location. This is the fast Node-side check; the AppContainer ACL is the OS enforcement behind it.
 */
function commandPathProblem(command, cwd, folders, platform = process.platform) {
  if (platform !== 'win32') return null;
  const protectedHit = protectedPaths.commandMentionsProtected(command);
  if (protectedHit) return 'Atlantis does not run commands that touch a protected Windows system area.';
  const roots = trustedRootsFor(folders, cwd);
  if (!roots.length) return 'Shell commands on Windows need at least one trusted folder.';
  let current = resolveFolder(cwd);
  for (const segment of String(command).split(/&&|\|\||[;\n\r]+/)) {
    const tokens = (segment.match(/"[^"]*"|'[^']*'|[^\s]+/g) || []).map(stripQuote).filter(Boolean);
    if (!tokens.length) continue;
    const first = tokens[0].toLowerCase();
    if (SHELL_CD.has(first)) {
      const arg = tokens.slice(1).find((t) => !t.startsWith('-')) || os.homedir();
      const target = tokenTarget(expandHomeToken(arg), current, platform) || path.resolve(current, expandHomeToken(arg));
      const cdProtected = protectedPaths.protectedReason(String(target));
      if (cdProtected) return 'Atlantis does not run commands that touch a protected Windows system area.';
      if (!isInsideRoots(target, roots, platform)) return `The command changes folder to ${arg}, which is outside the trusted folders for Windows shell commands.`;
      current = target;
      continue;
    }
    for (const token of tokens) {
      if (isUrlOrFlag(token)) continue;
      const target = tokenTarget(token, current, platform);
      if (target && protectedPaths.protectedReason(String(target))) return 'Atlantis does not run commands that touch a protected Windows system area.';
      if (target && !isInsideRoots(String(target), roots, platform)) {
        return `The command uses ${token}, which is outside the trusted folders for Windows shell commands.`;
      }
    }
  }
  return null;
}

const clampInt = (value, min, max, fallback) => {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

/** Resource budgets for one command, clamped so a caller cannot ask for an unlimited job. */
function budgetsFor(req = {}) {
  return {
    timeoutMs: clampInt(req.timeoutMs, MIN_TIMEOUT_MS, TIMEOUT_MS, TIMEOUT_MS),
    memoryLimitMb: clampInt(req.memoryLimitMb, MIN_MEMORY_MB, MAX_MEMORY_MB, DEFAULT_BUDGETS.memoryLimitMb),
    cpuLimitMs: clampInt(req.cpuLimitMs, MIN_CPU_MS, MAX_CPU_MS, DEFAULT_BUDGETS.cpuLimitMs),
    maxProcesses: clampInt(req.maxProcesses, 1, MAX_PROCESSES, DEFAULT_BUDGETS.maxProcesses),
  };
}

/** Why a request may not run, or null. Checks are in the order the person would want to hear them. */
function refusalFor({ command, cwd, enabled, approved, folders }, platform = process.platform) {
  if (!enabled) return 'Shell access is off. Turn it on in Settings first.';
  if (!approved) return 'The person has not approved this command.';
  if (typeof command !== 'string' || !command.trim() || command.length > 4000) return 'The command is empty or too long.';
  const blocked = blockedReason(command);
  if (blocked) return blocked.startsWith('Atlantis ') ? blocked : `Atlantis does not run commands that do ${blocked}.`;
  if (!cwd || !fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) return 'Choose a folder that exists.';
  if (!folderAllowed(cwd, folders)) return `The folder ${cwd} is outside the folders allowed under Coding rules.`;
  // Connected accounting projects (Aera, Taxora) are never reachable through broad shell access, even with approval.
  const protectedRefusal = connectedProjects.checkShell({ command, cwd, folders, principal: 'agent', client: 'desktop-shell' });
  if (protectedRefusal) return protectedRefusal;
  if (platform === 'win32') {
    const roots = trustedRootsFor(folders, cwd);
    if (!roots.length) return 'Shell commands on Windows need at least one trusted folder.';
    if (roots.some((root) => tooBroadRoot(root, platform))) return 'Choose a specific project folder for shell access, not a drive, a Windows folder or the whole user profile.';
    const pathProblem = commandPathProblem(command, cwd, roots, platform);
    if (pathProblem) return pathProblem;
  }
  return null;
}

/** Child environment: the app's own ATLAS_* variables are removed; the command, job limits and trusted roots go in their place. */
function childEnv(command, budgets, platform, extraEnv, roots = []) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!/^ATLAS_/i.test(key) && value !== undefined) env[key] = value;
  }
  env.ATLAS_SHELL_COMMAND = command;
  if (extraEnv && typeof extraEnv.ATLAS_SSH_PASSWORD === 'string' && extraEnv.ATLAS_SSH_PASSWORD) {
    env.ATLAS_SSH_PASSWORD = extraEnv.ATLAS_SSH_PASSWORD;
  }
  if (platform === 'win32') {
    env.ATLAS_JOB_SPEC = JSON.stringify({ memoryLimitMb: budgets.memoryLimitMb, cpuLimitMs: budgets.cpuLimitMs, maxProcesses: budgets.maxProcesses });
    env.ATLAS_TRUSTED_ROOTS = JSON.stringify(roots);
  }
  return env;
}

/** How the command is started: PowerShell inside the job + AppContainer launcher on Windows; a plain shell elsewhere. */
function launchFor(req, budgets, platform) {
  if (platform === 'win32') {
    const roots = trustedRootsFor(req.folders, req.cwd);
    return {
      program: 'powershell.exe',
      args: ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(JOB_LAUNCHER_SCRIPT, 'utf16le').toString('base64')],
      env: childEnv(req.command, budgets, platform, req.env, roots),
    };
  }
  return { program: '/bin/sh', args: ['-c', req.command], env: childEnv(req.command, budgets, platform, req.env) };
}

/** Counts commands still running. The host stops its own list on quit; this lets tests prove cleanup. */
const activeShellCount = () => active.size;

/**
 * Starts a command and streams its output through onData as it arrives. Returns `done`, which resolves with the exit code and the
 * kept output, and `stop`, which ends the command (and on Windows the programs it started). A refused request rejects `done`.
 */
function startShell(req, onData = () => {}, platform = process.platform) {
  const refusal = refusalFor(req, platform);
  if (refusal) return { done: Promise.reject(new Error(refusal)), stop: () => false };
  const budgets = budgetsFor(req);
  const cwd = resolveFolder(req.cwd);
  const { program, args, env } = launchFor(req, budgets, platform);
  const child = spawn(program, args, { cwd, env, windowsHide: true, detached: platform !== 'win32' });
  active.add(child);
  let out = '';
  let truncated = false;
  let stopped = false;
  let timedOut = false;
  let closed = false;
  let escalate = null;
  const add = (chunk) => {
    const text = chunk.toString('utf8');
    try { onData(text); } catch { /* a closed window must not stop the command's bookkeeping */ }
    if (out.length >= OUTPUT_CAP) { truncated = true; return; }
    out += text;
    if (out.length > OUTPUT_CAP) { out = out.slice(0, OUTPUT_CAP); truncated = true; }
  };
  child.stdout.on('data', add);
  child.stderr.on('data', add);
  const kill = () => {
    if (closed || child.exitCode !== null || child.signalCode !== null) return false;
    if (platform === 'win32') {
      // The command is inside a kill-on-close job: ending the launcher closes the job and kills every child it started.
      try { child.kill(); } catch { /* already gone */ }
      spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true }).on('error', () => {});
    } else {
      try { process.kill(-child.pid, 'SIGTERM'); } catch { try { child.kill(); } catch { /* gone */ } }
      escalate = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } }, 2000);
      if (typeof escalate.unref === 'function') escalate.unref();
    }
    return true;
  };
  const timer = setTimeout(() => { if (kill()) timedOut = true; }, budgets.timeoutMs);
  const done = new Promise((resolve) => {
    const finish = (result) => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      if (escalate) clearTimeout(escalate);
      active.delete(child);
      resolve({ ...result, truncated, stopped, timedOut });
    };
    child.on('error', (e) => finish({ code: -1, output: String(e.message || e) }));
    child.on('close', (code) => finish({ code: code ?? -1, output: out }));
  });
  return { done, stop: () => { const did = kill(); if (did) stopped = true; return did; } };
}

/** Runs a command to the end and returns its result: the older one-shot call, kept for callers that do not stream. */
function runShell(req) {
  return startShell(req).done;
}

module.exports = {
  runShell, startShell, refusalFor, folderAllowed, blockedReason, resolveFolder, budgetsFor, childEnv, activeShellCount,
  trustedRootsFor, isInsideRoots, tooBroadRoot, commandPathProblem,
  TIMEOUT_MS, OUTPUT_CAP, DEFAULT_BUDGETS, JOB_LAUNCHER_SCRIPT, ISOLATION,
};
