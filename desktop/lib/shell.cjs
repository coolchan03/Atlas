'use strict';
/**
 * Runs one shell command for the coding tools on Windows. Rough draft:
 * - off unless the person turned shell access on (the caller passes `enabled`, read from settings);
 * - each command has a long time limit (30 minutes) and its output is capped at 4 MB, so one command cannot fill memory;
 * - the working folder must be a real folder the person has allowed (the caller checks it);
 * - nothing runs without a fresh approval from the person: the renderer asks before every call.
 * - a short denylist turns away the commands that wipe a drive, change boot or security settings, or shut the PC down, even when approved.
 * - when the person lists allowed folders, a command runs only in one of them or a folder inside one;
 * - a running command streams its output and can be stopped (startShell).
 * TODO: running in a restricted job object.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const TIMEOUT_MS = 30 * 60 * 1000; // long builds and installs are normal for a coding agent
const OUTPUT_CAP = 4 * 1024 * 1024;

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
];

/** Why a command is refused, or null when it may go ahead. */
function blockedReason(command) {
  for (const [pattern, why] of BLOCKED) if (pattern.test(command)) return why;
  return null;
}

/** True when `cwd` is one of the allowed folders or inside one. An empty list allows any folder (the person set no limit). */
function folderAllowed(cwd, folders) {
  if (!Array.isArray(folders) || !folders.length) return true;
  const real = (p) => { try { return path.resolve(fs.realpathSync(p)); } catch { return path.resolve(p); } };
  const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
  const target = real(cwd);
  return folders.filter((f) => typeof f === 'string' && f.trim()).some((f) => {
    const root = real(f.trim());
    const rel = path.relative(root, target);
    return same(root, target) || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
  });
}

/** Why a request may not run, or null. Checks are in the order the person would want to hear them. */
function refusalFor({ command, cwd, enabled, approved, folders }) {
  if (!enabled) return 'Shell access is off. Turn it on in Settings first.';
  if (!approved) return 'The person has not approved this command.';
  if (typeof command !== 'string' || !command.trim() || command.length > 4000) return 'The command is empty or too long.';
  const blocked = blockedReason(command);
  if (blocked) return `Atlantis does not run commands that do ${blocked}.`;
  if (!cwd || !fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) return 'Choose a folder that exists.';
  if (!folderAllowed(cwd, folders)) return `The folder ${cwd} is outside the folders allowed under Coding rules.`;
  return null;
}

/** PowerShell on Windows; a plain shell elsewhere (development builds and tests). */
const shellFor = (command) => (process.platform === 'win32'
  ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command]]
  : ['/bin/sh', ['-c', command]]);

/**
 * Starts a command and streams its output through onData as it arrives. Returns `done`, which resolves with the exit code and the
 * kept output, and `stop`, which ends the command (and on Windows the programs it started). A refused request rejects `done`.
 */
function startShell(req, onData = () => {}) {
  const refusal = refusalFor(req);
  if (refusal) return { done: Promise.reject(new Error(refusal)), stop: () => false };
  const [program, args] = shellFor(req.command);
  const child = spawn(program, args, { cwd: req.cwd, windowsHide: true, detached: process.platform !== 'win32' });
  let out = '';
  let truncated = false;
  let stopped = false;
  let timedOut = false;
  let closed = false;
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
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true }).on('error', () => child.kill());
    else { try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill(); } }
    return true;
  };
  // `timeoutMs` lets a caller (and the tests) use a shorter limit; the desktop host always keeps the default 30 minutes.
  const limit = Number.isFinite(req.timeoutMs) && req.timeoutMs > 0 ? req.timeoutMs : TIMEOUT_MS;
  const timer = setTimeout(() => { if (kill()) timedOut = true; }, limit);
  const done = new Promise((resolve) => {
    child.on('error', (e) => { closed = true; clearTimeout(timer); resolve({ code: -1, output: String(e.message || e), truncated, stopped, timedOut }); });
    child.on('close', (code) => { closed = true; clearTimeout(timer); resolve({ code: code ?? -1, output: out, truncated, stopped, timedOut }); });
  });
  return { done, stop: () => { const did = kill(); if (did) stopped = true; return did; } };
}

/** Runs a command to the end and returns its result: the older one-shot call, kept for callers that do not stream. */
function runShell(req) {
  return startShell(req).done;
}

module.exports = { runShell, startShell, refusalFor, folderAllowed, blockedReason, TIMEOUT_MS, OUTPUT_CAP };
