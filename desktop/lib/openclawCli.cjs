'use strict';
/**
 * Hands one task to OpenClaw through its own command line, the way Street Advisory does it, so Atlas works WITH OpenClaw
 * and does not replace it. OpenClaw keeps its plugins, its agents and its ability to see and use the screen; Atlas only
 * sends a task and reads the answer. Rough draft: no streaming yet, one task at a time per call.
 *
 * Why the command line and not only the gateway address: it needs no token and no network setting, and it works as soon as
 * OpenClaw is installed on this computer. The gateway path (desktop/lib/openclaw.cjs) stays for a gateway on another computer.
 *
 * Safety: the task text never goes on the command line. It is written to a temporary file and passed with --message-file, so
 * no quoting trick in the text can change the command. Every other argument is checked against a short allowed pattern first.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const DEFAULT_TIMEOUT_SEC = 600;
const OUTPUT_CAP = 4 * 1024 * 1024;
/** An agent id or session key: letters, digits and . _ : @ - only. */
const SAFE_ID = /^[A-Za-z0-9._:@-]{1,80}$/;
/** A path may also hold separators and spaces, but nothing cmd.exe treats as an operator. */
const SAFE_PATH = /^[A-Za-z0-9._:@\\/ ()-]{1,400}$/;

/** Where OpenClaw might be, most specific first. `ATLAS_OPENCLAW_PATH` overrides the search. */
function candidatePaths(env = process.env, platform = process.platform) {
  const out = [];
  if (env.ATLAS_OPENCLAW_PATH) out.push(env.ATLAS_OPENCLAW_PATH);
  const names = platform === 'win32' ? ['openclaw.cmd', 'openclaw.exe'] : ['openclaw'];
  const sep = platform === 'win32' ? ';' : ':';
  const join = platform === 'win32' ? path.win32.join : path.posix.join;
  for (const dir of String(env.PATH || env.Path || '').split(sep)) {
    if (dir) for (const name of names) out.push(join(dir, name));
  }
  if (platform === 'win32' && env.APPDATA) out.push(path.win32.join(env.APPDATA, 'npm', 'openclaw.cmd'));
  return out;
}

/** The first candidate that is a file, or '' when OpenClaw is not installed. */
function findOpenClaw(env = process.env, platform = process.platform, isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) {
  for (const candidate of candidatePaths(env, platform)) if (isFile(candidate)) return candidate;
  return '';
}

/** The ways the JSON from `openclaw agent --json` can carry the answer, in the order Street Advisory reads them. */
function projectAnswer(json) {
  if (!json || typeof json !== 'object') return '';
  const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
  const payloads = (list) => (Array.isArray(list) ? list.map((p) => text(p && p.text)).filter(Boolean).join('\n').trim() : '');
  const fromChoices = () => {
    const choices = Array.isArray(json.choices) ? json.choices : [];
    for (const c of choices) {
      const m = c && c.message;
      if (m && (m.role === undefined || m.role === 'assistant') && text(m.content)) return text(m.content);
    }
    return '';
  };
  const result = json.result && typeof json.result === 'object' ? json.result : null;
  const meta = result && result.meta && typeof result.meta === 'object' ? result.meta : null;
  return text(json.final) || payloads(json.payloads) || fromChoices()
    || (result ? text(result.final) || payloads(result.payloads) : '')
    || (meta ? text(meta.finalAssistantVisibleText) || text(meta.finalAssistantRawText) : '');
}

/** Pulls the JSON object out of stdout that may have log lines before it. Returns null when none parses. */
function extractJson(stdout) {
  const whole = String(stdout || '').trim();
  if (!whole) return null;
  try { return JSON.parse(whole); } catch { /* fall through to the line scan */ }
  const lines = whole.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim().startsWith('{')) continue;
    try { return JSON.parse(lines.slice(i).join('\n')); } catch { /* try a later start */ }
    try { return JSON.parse(lines[i]); } catch { /* try a later start */ }
  }
  return null;
}

function checkArgs(exe, args) {
  if (!SAFE_PATH.test(exe)) throw new Error('The OpenClaw path has characters Atlas will not pass to a command.');
  for (const a of args) if (!SAFE_PATH.test(a)) throw new Error('An OpenClaw argument has characters Atlas will not pass to a command.');
}

/** Runs OpenClaw with already-checked arguments and returns { code, stdout, stderr, timedOut }. */
function runOpenClaw(exe, args, { timeoutMs = DEFAULT_TIMEOUT_SEC * 1000, platform = process.platform } = {}) {
  return new Promise((resolve, reject) => {
    checkArgs(exe, args); // a throw here rejects the promise, so nothing is started
    const viaCmd = platform === 'win32' && /\.(cmd|bat)$/i.test(exe);
    const quote = (s) => (/\s/.test(s) ? `"${s}"` : s);
    // A .cmd shim must go through cmd.exe. The whole line is wrapped in quotes so /s strips exactly one pair.
    const child = viaCmd
      ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${[`"${exe}"`, ...args.map(quote)].join(' ')}"`], { windowsHide: true, windowsVerbatimArguments: true })
      : spawn(exe, args, { windowsHide: true });
    let stdout = ''; let stderr = ''; let timedOut = false; let settled = false;
    const kill = () => {
      try {
        if (platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
        else child.kill('SIGKILL');
      } catch { /* already gone */ }
    };
    const timer = setTimeout(() => { timedOut = true; kill(); }, timeoutMs);
    const add = (current, chunk) => (current.length + chunk.length > OUTPUT_CAP ? current : current + chunk.toString('utf8'));
    child.stdout.on('data', (c) => { stdout = add(stdout, c); });
    child.stderr.on('data', (c) => { stderr = add(stderr, c); });
    child.on('error', (e) => { if (!settled) { settled = true; clearTimeout(timer); reject(e); } });
    child.on('close', (code) => { if (!settled) { settled = true; clearTimeout(timer); resolve({ code, stdout, stderr, timedOut }); } });
  });
}

const fail = (reason, message) => ({ ok: false, reason, message });

/**
 * Sends one task to the OpenClaw agent and returns { ok: true, text } or { ok: false, reason, message }.
 * `agent` and `session` are optional; the same session keeps OpenClaw's own memory of the earlier turns.
 */
async function agentTask({ task, agent = '', session = '', timeoutSec = DEFAULT_TIMEOUT_SEC } = {}, deps = {}) {
  const text = typeof task === 'string' ? task.trim() : '';
  if (!text) return fail('empty', 'There is no task to send.');
  if (agent && !SAFE_ID.test(agent)) return fail('bad-agent', 'The agent name may only use letters, digits and . _ : @ -');
  if (session && !SAFE_ID.test(session)) return fail('bad-session', 'The session name may only use letters, digits and . _ : @ -');
  const exe = (deps.find || findOpenClaw)();
  if (!exe) return fail('not-installed', 'OpenClaw was not found on this computer. Install it, or set ATLAS_OPENCLAW_PATH to its openclaw file.');
  const seconds = Math.max(30, Math.min(3600, Math.floor(Number(timeoutSec) || DEFAULT_TIMEOUT_SEC)));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-openclaw-'));
  try {
    const file = path.join(dir, 'task.txt');
    fs.writeFileSync(file, text, 'utf8');
    const args = ['agent'];
    if (agent) args.push('--agent', agent);
    if (session) args.push('--session-key', session);
    args.push('--message-file', file, '--thinking', 'off', '--timeout', String(seconds), '--json');
    let out;
    try { out = await (deps.run || runOpenClaw)(exe, args, { timeoutMs: (seconds + 30) * 1000 }); } catch (e) { return fail('failed', String((e && e.message) || e)); }
    if (out.timedOut) return fail('timeout', `OpenClaw did not finish within ${seconds} seconds.`);
    const answer = projectAnswer(extractJson(out.stdout));
    if (answer) return { ok: true, text: answer };
    if (out.code !== 0) return fail('failed', (String(out.stderr).trim().split(/\r?\n/)[0] || `OpenClaw stopped with code ${out.code}.`).slice(0, 300));
    return fail('bad-reply', 'OpenClaw finished, but its reply had no text.');
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* the temp folder is cleaned up by the system later */ }
  }
}

/** Whether OpenClaw is installed, its version, and whether its gateway answers. Never throws. */
async function status(deps = {}) {
  const exe = (deps.find || findOpenClaw)();
  if (!exe) return { installed: false, version: '', gatewayReady: false, detail: 'OpenClaw was not found on this computer.' };
  const run = deps.run || runOpenClaw;
  let version = '';
  try { const v = await run(exe, ['--version'], { timeoutMs: 15000 }); version = String(v.stdout || '').trim().split(/\r?\n/)[0].slice(0, 80); } catch { /* version stays blank */ }
  try {
    const g = await run(exe, ['gateway', 'status', '--json', '--require-rpc'], { timeoutMs: 30000 });
    return { installed: true, version, gatewayReady: g.code === 0 && !g.timedOut, detail: g.code === 0 ? 'The OpenClaw gateway answers.' : (String(g.stderr).trim().split(/\r?\n/)[0] || 'The OpenClaw gateway did not answer.').slice(0, 200) };
  } catch (e) {
    return { installed: true, version, gatewayReady: false, detail: String((e && e.message) || e).slice(0, 200) };
  }
}

module.exports = { agentTask, status, findOpenClaw, candidatePaths, projectAnswer, extractJson, runOpenClaw, SAFE_ID };
