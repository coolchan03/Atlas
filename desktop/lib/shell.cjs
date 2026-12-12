'use strict';
/**
 * Runs one shell command for the coding tools on Windows. Rough draft:
 * - off unless the person turned shell access on (the caller passes `enabled`, read from settings);
 * - each command has a long time limit (30 minutes) and its output is capped at 4 MB, so one command cannot fill memory;
 * - the working folder must be a real folder the person has allowed (the caller checks it);
 * - nothing runs without a fresh approval from the person: the renderer asks before every call.
 * - a short denylist turns away the commands that wipe a drive, change boot or security settings, or shut the PC down, even when approved.
 * TODO: running in a restricted job object.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');

const TIMEOUT_MS = 30 * 60 * 1000; // long builds and installs are normal for a coding agent
const OUTPUT_CAP = 4 * 1024 * 1024;

/** Commands that are never run, approved or not: they wipe a drive or the system folders, change boot or security settings, or power the PC off. */
const BLOCKED = [
  [/\bformat-volume\b|\bformat(\.com)?\s+[a-z]:/i, 'formatting a drive'],
  [/\b(clear-disk|diskpart|remove-partition|initialize-disk)\b/i, 'changing disks or partitions'],
  [/\b(rm|rmdir|del|erase|remove-item|ri)\b[^\n]*(-recurse|-r\w*|\/s\b|-force)[^\n]*(\s|['"])([a-z]:\\?|\/|~|\$env:(userprofile|systemroot|windir|programfiles)\\?)(\s|['"]|$|\*)/i, 'deleting a whole drive or system folder'],
  [/\b(rm|del|erase|remove-item|ri)\b[^\n]*([a-z]:\\(windows|users|program files)\b)/i, 'deleting system folders'],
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

function runShell({ command, cwd, enabled, approved }) {
  if (!enabled) return Promise.reject(new Error('Shell access is off. Turn it on in Settings first.'));
  if (!approved) return Promise.reject(new Error('The person has not approved this command.'));
  if (typeof command !== 'string' || !command.trim() || command.length > 4000) return Promise.reject(new Error('The command is empty or too long.'));
  const blocked = blockedReason(command);
  if (blocked) return Promise.reject(new Error(`Atlas does not run commands that do ${blocked}.`));
  if (!cwd || !fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) return Promise.reject(new Error('Choose a folder that exists.'));
  return new Promise((resolve) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd, windowsHide: true });
    let out = '';
    let truncated = false;
    const add = (chunk) => {
      if (out.length >= OUTPUT_CAP) { truncated = true; return; }
      out += chunk.toString('utf8');
      if (out.length > OUTPUT_CAP) { out = out.slice(0, OUTPUT_CAP); truncated = true; }
    };
    child.stdout.on('data', add);
    child.stderr.on('data', add);
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, output: String(e.message || e), truncated }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code: code ?? -1, output: out, truncated }); });
  });
}

module.exports = { runShell, blockedReason, TIMEOUT_MS, OUTPUT_CAP };
