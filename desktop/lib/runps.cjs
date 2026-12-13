'use strict';
/**
 * Runs a fixed PowerShell script written in this repo, with its input passed as JSON in an environment variable. Nothing a model
 * or a person typed is ever pasted into the script text, so input cannot change what the script does. Used by the screen
 * control, VS Code and SearXNG helpers. Windows only; elsewhere it fails with a plain sentence.
 */
const { spawn } = require('node:child_process');

const OUTPUT_CAP = 2 * 1024 * 1024;

/** The script as PowerShell's -EncodedCommand wants it: UTF-16LE, base64. */
function encode(script) {
  return Buffer.from(script, 'utf16le').toString('base64');
}

/** Runs `script` with `input` readable as `$env:ATLAS_ARG | ConvertFrom-Json`. Resolves { code, out, err }. */
function runPs(script, input = {}, { timeoutMs = 20000, spawnFn = spawn } = {}) {
  if (process.platform !== 'win32' && spawnFn === spawn) return Promise.resolve({ code: -1, out: '', err: 'This only works in the Windows app.' });
  return new Promise((resolve) => {
    const env = { ...process.env, ATLAS_ARG: JSON.stringify(input ?? {}) };
    const child = spawnFn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encode(script)], { env, windowsHide: true });
    let out = '';
    let err = '';
    const add = (which) => (chunk) => {
      if (which === 'out' && out.length < OUTPUT_CAP) out += chunk.toString('utf8');
      if (which === 'err' && err.length < 64 * 1024) err += chunk.toString('utf8');
    };
    child.stdout.on('data', add('out'));
    child.stderr.on('data', add('err'));
    const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, out, err: String(e && e.message || e) }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code: code ?? -1, out, err }); });
  });
}

/** The last JSON value a script printed, or throws with the script's own error text. */
function lastJson(result) {
  const lines = String(result.out || '').trim().split(/\r?\n/).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    try { return JSON.parse(lines[i]); } catch { /* not the JSON line */ }
  }
  throw new Error((result.err || '').trim().split(/\r?\n/)[0] || `The helper script stopped with code ${result.code}.`);
}

module.exports = { runPs, lastJson, encode };
