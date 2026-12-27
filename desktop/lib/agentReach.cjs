/**
 * Local Agent-Reach CLI bridge (https://github.com/Panniantong/Agent-Reach, MIT, Copyright (c) 2025 Agent Eyes).
 * Read-only: the renderer chooses one of the sign-in channels and search words or a link; this module builds the argv
 * array itself and starts the CLI without a shell. Logins and cookies stay on this PC inside the CLI. No write, post,
 * login or setup call runs here, and CLI errors or status text are redacted before they reach the app window.
 */
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');

const CLI_CHANNELS = ['reddit', 'xiaohongshu', 'xueqiu', 'boss', 'xiaoyuzhou', 'linkedin', 'twitter', 'facebook', 'instagram'];
const MAX_QUERY = 500;
const MAX_URL = 2000;
const MAX_OUTPUT = 2 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 30000;
const STATUS_TIMEOUT_MS = 10000;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function formatSetupMessage() {
  return 'Agent-Reach CLI is not installed on this PC. In a terminal, run: uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip then run: agent-reach setup. Add a channel with: agent-reach add <channel>. Sign in with: agent-reach login <channel>. In-app channels (web, github, youtube, v2ex, bilibili) still work without it.';
}

/** Removes secrets, tokens and URLs with credentials from CLI text before it is shown or returned. Pure. */
function redactSecrets(value) {
  let text = String(value == null ? '' : value).replace(/\u001b\[[0-9;]*m/g, '');
  text = text.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[redacted]');
  text = text.replace(/\b(?:sk|pk|rk|ghp|gho|ghu|ghs|ghr|xox[baprs]|AKIA)[-_A-Za-z0-9]{8,}\b/g, '[redacted]');
  text = text.replace(/((?:access[_-]?token|refresh[_-]?token|api[_-]?key|id[_-]?token|token|password|passwd|secret|cookie|session(?:id)?|authorization)\s*[:=]\s*)[^\s,;"']+/gi, '$1[redacted]');
  text = text.replace(/([?&](?:token|key|api_key|access_token|auth|session|sig|signature)=)[^&\s]+/gi, '$1[redacted]');
  text = text.replace(/(\/\/)[^/\s:@]+:[^/\s@]+@/g, '$1[redacted]@');
  return text;
}

/** Local, private and reserved hosts that a read-only channel must not fetch. Pure. */
function isPrivateHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.lan')) return true;
  if (host === '::1' || host === '0:0:0:0:0:0:0:1' || host === '::') return true;
  if (host.includes(':') && (/^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host))) return true;
  if (/^(?:127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)) return true;
  const second = host.match(/^172\.(\d+)\./);
  return !!second && Number(second[1]) >= 16 && Number(second[1]) <= 31;
}

function safeReadUrl(rawUrl) {
  if (!rawUrl || rawUrl.length > MAX_URL || /[\s]/.test(rawUrl) || CONTROL_CHARS.test(rawUrl)) return null;
  let parsed;
  try { parsed = new URL(rawUrl); } catch { return null; }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (isPrivateHost(parsed.hostname)) return null;
  return parsed.href;
}

/** Checks the renderer request and builds the fixed CLI argument list. Pure. */
function parseRequest(req) {
  const raw = req && typeof req === 'object' ? req : {};
  const channel = typeof raw.channel === 'string' ? raw.channel.trim().toLowerCase() : '';
  if (!CLI_CHANNELS.includes(channel)) return { ok: false, error: `Unsupported Agent Reach CLI channel: ${channel || '(none)'}.` };
  const action = typeof raw.action === 'string' ? raw.action.trim().toLowerCase() : 'search';
  if (action === 'read') {
    const rawUrl = typeof raw.url === 'string' ? raw.url : '';
    if (CONTROL_CHARS.test(rawUrl)) return { ok: false, error: 'The link has control characters.' };
    const url = rawUrl.trim();
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'Give a web link that starts with http:// or https://.' };
    const safeUrl = safeReadUrl(url);
    if (!safeUrl) return { ok: false, error: 'Give a public web link (private and local addresses are blocked).' };
    // The upstream read command chooses the channel from the link. The link is one argv item, never run by a shell.
    return { ok: true, channel, action, args: ['read', safeUrl] };
  }
  if (action !== 'search') return { ok: false, error: 'Agent Reach action must be search or read.' };
  const rawQuery = typeof raw.query === 'string' ? raw.query : '';
  if (CONTROL_CHARS.test(rawQuery)) return { ok: false, error: 'Search words cannot contain control characters.' };
  const query = rawQuery.replace(/\s+/g, ' ').trim();
  if (query.length > MAX_QUERY) return { ok: false, error: `Search words are too long (limit ${MAX_QUERY} characters).` };
  if (!query) return { ok: false, error: 'Give search words.' };
  // argparse reads a leading dash as an option, so a query cannot start with one. Fixed action name, no shell.
  if (query.startsWith('-')) return { ok: false, error: 'Search words cannot start with a dash.' };
  return { ok: true, channel, action, args: [channel, 'search', query] };
}

/** Turns CLI output into a plain result. Agent Reach prints JSON when it can; plain text is kept as a fallback. Pure. */
function parseOutput(result) {
  const stdout = String((result && result.stdout) || '').trim();
  const stderr = redactSecrets(String((result && result.stderr) || '').trim());
  const code = result && typeof result.code === 'number' ? result.code : 0;
  let json = null;
  if (stdout.startsWith('{') || stdout.startsWith('[')) {
    try { json = JSON.parse(stdout); } catch { json = null; }
  }
  if (json && !Array.isArray(json) && json.ok === false) {
    const err = json.error && typeof json.error === 'object' ? json.error : {};
    const message = typeof json.error === 'string' ? json.error : err.message;
    const hint = typeof err.hint === 'string' ? err.hint : (typeof json.hint === 'string' ? json.hint : '');
    return { ok: false, code: String(err.code || 'UPSTREAM'), error: redactSecrets(message || 'Agent Reach failed.'), hint: redactSecrets(hint) };
  }
  if (code === 124) return { ok: false, code: 'TIMEOUT', error: 'Agent Reach took too long to answer.' };
  if (code !== 0) return { ok: false, code: 'UPSTREAM', error: redactSecrets(stderr || stdout || `Agent Reach stopped with code ${code}.`) };
  if (json) return { ok: true, data: json };
  if (!stdout) return { ok: false, code: 'NOT_FOUND', error: stderr || 'Agent Reach returned no output.' };
  return { ok: true, text: redactSecrets(stdout).slice(0, 8000) };
}

function binaryCandidates(env, platform) {
  const source = env || process.env;
  const list = [];
  if (source.ATLAS_AGENT_REACH_BIN) list.push(source.ATLAS_AGENT_REACH_BIN);
  const home = source.USERPROFILE || source.HOME || os.homedir();
  list.push(path.join(home, '.local', 'bin', platform === 'win32' ? 'agent-reach.exe' : 'agent-reach'));
  list.push('agent-reach');
  return [...new Set(list)];
}

/** Only the variables the CLI needs to run and find its own local login data. Provider keys and tokens stay out. Pure. */
function minimalEnv(source) {
  const env = source || process.env;
  const out = {};
  for (const key of ['PATH', 'Path', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'SYSTEMROOT', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP', 'USERNAME', 'COMSPEC', 'PATHEXT', 'LANG', 'LC_ALL']) {
    if (typeof env[key] === 'string') out[key] = env[key];
  }
  return out;
}

function runBinary(bin, args, deps) {
  return new Promise((resolve) => {
    const spawnImpl = deps.spawnImpl || spawn;
    const timeoutMs = deps.timeoutMs || DEFAULT_TIMEOUT_MS;
    let settled = false;
    let timer = null;
    let child;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(value);
    };
    try {
      child = spawnImpl(bin, args, { shell: false, windowsHide: true, env: minimalEnv(deps.env) });
    } catch (error) {
      finish({ notFound: !!(error && error.code === 'ENOENT'), error });
      return;
    }
    if (!child || typeof child.on !== 'function') {
      finish({ error: new Error('The Agent-Reach process could not start.') });
      return;
    }
    let stdout = '';
    let stderr = '';
    timer = setTimeout(() => {
      try { child.kill(); } catch { /* already gone */ }
      finish({ code: 124, stdout, stderr });
    }, timeoutMs);
    if (child.stdout && typeof child.stdout.on === 'function') child.stdout.on('data', (chunk) => { if (stdout.length < MAX_OUTPUT) stdout += String(chunk); });
    if (child.stderr && typeof child.stderr.on === 'function') child.stderr.on('data', (chunk) => { if (stderr.length < MAX_OUTPUT) stderr += String(chunk); });
    child.on('error', (error) => finish({ notFound: !!(error && error.code === 'ENOENT'), error }));
    child.on('close', (code) => finish({ code: typeof code === 'number' ? code : 1, stdout, stderr }));
  });
}

async function runOnCandidates(args, deps) {
  const source = deps.env || process.env;
  const platform = deps.platform || process.platform;
  for (const bin of binaryCandidates(source, platform)) {
    const result = await runBinary(bin, args, deps);
    if (result.notFound) continue;
    return result;
  }
  return null;
}

/** Runs one read-only Agent Reach CLI request. Never throws for a missing CLI or a failing command. */
async function run(req, deps = {}) {
  const parsed = parseRequest(req);
  if (!parsed.ok) return { ok: false, code: 'BAD_INPUT', error: parsed.error };
  const result = await runOnCandidates(parsed.args, deps);
  if (!result) return { ok: false, code: 'CLI_NOT_INSTALLED', error: formatSetupMessage(), channel: parsed.channel, action: parsed.action };
  if (result.error && typeof result.code !== 'number') {
    return { ok: false, code: 'UPSTREAM', error: redactSecrets(result.error.message || result.error), channel: parsed.channel, action: parsed.action };
  }
  return { ...parseOutput(result), channel: parsed.channel, action: parsed.action };
}

/** One channel's login readiness, from the CLI JSON when it is there. Pure. */
function channelStateFromLogin(login) {
  if (!login || typeof login !== 'object') return 'unknown';
  if (login.logged_in === true) return 'signed-in';
  if (login.logged_in === false) return 'needs-login';
  return 'unknown';
}

/** Reads `agent-reach channels` output. Official CLI output is one JSON object with name, level and login.logged_in. Pure. */
function parseChannels(result) {
  const stdout = String((result && result.stdout) || '').trim();
  const text = `${stdout}\n${String((result && result.stderr) || '').trim()}`;
  let json = null;
  if (stdout.startsWith('{')) {
    try { json = JSON.parse(stdout); } catch { json = null; }
  }
  const seen = [];
  const states = [];
  const add = (id, state) => {
    if (!CLI_CHANNELS.includes(id) || seen.includes(id)) return;
    seen.push(id);
    states.push({ id, state });
  };
  if (json && Array.isArray(json.channels)) {
    for (const entry of json.channels) {
      const id = typeof entry === 'string' ? entry.trim().toLowerCase() : String((entry && entry.name) || '').trim().toLowerCase();
      add(id, entry && typeof entry === 'object' ? channelStateFromLogin(entry.login) : 'unknown');
    }
  } else {
    for (const line of text.split(/\r?\n/)) {
      const lower = line.toLowerCase();
      if (/\bnot\s+(?:installed|added|available|supported)\b/.test(lower)) continue;
      for (const id of CLI_CHANNELS) {
        if (!new RegExp(`(^|[^a-z0-9])${id}([^a-z0-9]|$)`).test(lower)) continue;
        const rest = lower.replace(new RegExp(`(^|[^a-z0-9])${id}([^a-z0-9]|$)`, 'g'), ' ');
        let state = 'unknown';
        if (/\b(?:login\s+needed|needs?\s+login|not\s+(?:signed|logged)\s+in|signed\s+out|logged\s+out|login\s+required)\b/.test(rest)) state = 'needs-login';
        else if (/\b(?:ready|signed\s+in|logged\s+in|logged_in|ok|active|available)\b/.test(rest)) state = 'signed-in';
        add(id, state);
      }
    }
  }
  const ok = !!(json && json.ok === true) || (result && result.code === 0 && states.length > 0);
  return { ok, channels: seen, channelStates: states, text };
}

/** True when the CLI is installed, with the channel names and login states it listed. Never throws. */
async function status(deps = {}) {
  const result = await runOnCandidates(['channels'], { ...deps, timeoutMs: deps.timeoutMs || STATUS_TIMEOUT_MS });
  if (!result) return { available: false, installed: false, message: formatSetupMessage() };
  if (result.error && typeof result.code !== 'number') {
    return { available: false, installed: false, message: redactSecrets(result.error.message || result.error) };
  }
  const parsed = parseChannels(result);
  const safeRaw = redactSecrets(parsed.text).slice(0, 2000);
  return {
    available: parsed.ok,
    installed: true,
    channels: parsed.channels,
    channelStates: parsed.channelStates,
    raw: safeRaw,
    message: parsed.ok
      ? 'Agent-Reach CLI is installed.'
      : `Agent-Reach CLI answered with code ${result.code === 0 ? 1 : result.code}, so it did not list channel status. Run agent-reach doctor in a terminal to check it.`,
  };
}

module.exports = {
  status, run, parseRequest, parseOutput, parseChannels, formatSetupMessage, redactSecrets,
  binaryCandidates, minimalEnv, isPrivateHost, CLI_CHANNELS,
};
