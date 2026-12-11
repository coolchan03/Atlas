'use strict';
/**
 * Runs one shell command for the coding tools on Windows. Rough draft:
 * - off unless the person turned shell access on (the caller passes `enabled`, read from settings);
 * - each command has a long time limit (30 minutes) and its output is capped at 4 MB, so one command cannot fill memory;
 * - the working folder must be a real folder the person has allowed (the caller checks it);
 * - nothing runs without a fresh approval from the person: the renderer asks before every call.
 * TODO: per-command approval memory, a denylist for destructive commands, and running in a restricted job object.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');

const TIMEOUT_MS = 30 * 60 * 1000; // long builds and installs are normal for a coding agent
const OUTPUT_CAP = 4 * 1024 * 1024;

function runShell({ command, cwd, enabled, approved }) {
  if (!enabled) return Promise.reject(new Error('Shell access is off. Turn it on in Settings first.'));
  if (!approved) return Promise.reject(new Error('The person has not approved this command.'));
  if (typeof command !== 'string' || !command.trim() || command.length > 4000) return Promise.reject(new Error('The command is empty or too long.'));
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

module.exports = { runShell, TIMEOUT_MS, OUTPUT_CAP };
