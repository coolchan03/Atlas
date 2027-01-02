'use strict';
/**
 * Runs the voicebox backend (MIT, github.com/jamiepine/voicebox) as a child process for the Windows voice lab and cloner,
 * and passes a short list of its routes through to the app.
 * - The server is set up once into the Atlas data folder: uv (a single program, MIT/Apache-2.0) fetches its own Python
 *   3.12, then the voicebox source and its Python packages are downloaded. No Python is needed on the PC.
 * - A program the person already has can still be started instead of the downloaded one (`command`, `args`).
 * - It listens on 127.0.0.1 only, on a port picked here, and the app can reach it only through `request`, not a raw URL.
 * - Only the routes the voice lab needs are let through (health, profiles, samples, generate, audio), with a size cap.
 * - A voice sample goes up as a base64 file in `upload` (the one route that takes a file), never as a path on this PC.
 * - The process is stopped when the app quits or `stop` is called.
 * Some voice engines have non-commercial weights; the person is told to check the licence of the engine they use.
 */
const { spawn } = require('node:child_process');
const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const { runPs, lastJson } = require('./runps.cjs');
const protectedPaths = require('./protectedPaths.cjs');

const UV_ZIP = 'https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip';
const VOICEBOX_ZIP = 'https://codeload.github.com/jamiepine/voicebox/zip/refs/heads/main';
const START_TIMEOUT_MS = 180000;
const REQUEST_TIMEOUT_MS = 10 * 60 * 1000; // a long text can take minutes to speak
const REPLY_CAP = 64 * 1024 * 1024;
const LOG_LINES = 40;
const ROUTES = [
  /^GET \/health$/,
  /^(GET|POST) \/profiles$/,
  /^(GET|PUT|DELETE) \/profiles\/[\w-]+$/,
  /^(GET|POST) \/profiles\/[\w-]+\/samples$/,
  /^DELETE \/profiles\/samples\/[\w-]+$/,
  /^POST \/generate$/,
  /^POST \/generate\/stream$/,
  /^GET \/generate\/[\w-]+\/status$/,
  /^POST \/generate\/[\w-]+\/cancel$/,
  /^GET \/audio\/[\w-]+$/,
];

/** True when this method and path may be sent to the server. The query string is ignored. */
function allowed(method, pathname) {
  const bare = String(pathname).split('?')[0];
  return ROUTES.some((r) => r.test(`${String(method).toUpperCase()} ${bare}`));
}

/** Where each part lives under the voice server's data folder. */
function layout(dir) {
  return {
    dir,
    uvDir: path.join(dir, 'uv'),
    uv: path.join(dir, 'uv', 'uv.exe'),
    venv: path.join(dir, 'venv'),
    python: path.join(dir, 'venv', 'Scripts', 'python.exe'),
    srcRoot: path.join(dir, 'src'),
    src: path.join(dir, 'src', 'voicebox-main'),
    data: path.join(dir, 'data'),
    marker: path.join(dir, 'installed.json'),
  };
}

/** True when the Python the venv points at has gone (for example after a flash drive gets a new drive letter). */
function venvMoved(L, read = (f) => fs.readFileSync(f, 'utf8'), exists = fs.existsSync) {
  let cfg;
  try { cfg = read(path.join(L.venv, 'pyvenv.cfg')); } catch { return false; }
  const home = /^home\s*=\s*(.+)$/m.exec(cfg)?.[1]?.trim();
  return !!home && !exists(home);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

/** A multipart/form-data body with one file part and some text fields, as the sample upload route expects. */
function multipart(upload) {
  const boundary = `----atlas${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
  const safe = (s) => String(s).replace(/["\r\n]/g, '');
  const parts = [];
  for (const [k, v] of Object.entries(upload.fields || {})) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${safe(k)}"\r\n\r\n${String(v)}\r\n`));
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${safe(upload.filename || 'sample.wav')}"\r\nContent-Type: ${safe(upload.type || 'audio/wav')}\r\n\r\n`));
  parts.push(Buffer.from(String(upload.base64 || ''), 'base64'));
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  return { data: Buffer.concat(parts), type: `multipart/form-data; boundary=${boundary}` };
}

const EXPAND = `$a = $env:ATLAS_ARG | ConvertFrom-Json
Expand-Archive -LiteralPath $a.zip -DestinationPath $a.dest -Force
'{"ok":true}'`;

function create(opts = {}) {
  const deps = { fetchFn: (u) => fetch(u), spawnFn: spawn, ps: runPs, exists: fs.existsSync, onLog: () => {}, structure: true, ...opts };
  let dir = opts.dir || '';
  let child = null;
  let port = 0;
  let starting = null;
  let installing = false;
  const log = [];
  const L = () => layout(dir);
  const say = (line) => {
    log.push(String(line).trimEnd());
    if (log.length > LOG_LINES) log.splice(0, log.length - LOG_LINES);
    deps.onLog(line);
  };

  function rawRequest(method, pathname, body, timeoutMs, upload) {
    return new Promise((resolve, reject) => {
      const form = upload ? multipart(upload) : null;
      const data = form ? form.data : body === undefined ? null : Buffer.from(JSON.stringify(body));
      const req = http.request({ host: '127.0.0.1', port, method, path: pathname, timeout: timeoutMs, headers: data ? { 'content-type': form ? form.type : 'application/json', 'content-length': data.length } : {} }, (res) => {
        const parts = [];
        let size = 0;
        res.on('data', (c) => { size += c.length; if (size > REPLY_CAP) { req.destroy(new Error('The voice server reply is too large.')); return; } parts.push(c); });
        res.on('end', () => resolve({ status: res.statusCode || 0, type: String(res.headers['content-type'] || ''), body: Buffer.concat(parts) }));
      });
      req.on('timeout', () => req.destroy(new Error('The voice server did not answer in time.')));
      req.on('error', reject);
      if (data) req.write(data);
      req.end();
    });
  }

  async function waitHealthy(deadline) {
    while (Date.now() < deadline) {
      if (!child) throw new Error('The voice server stopped while starting.');
      try { const r = await rawRequest('GET', '/health', undefined, 2000); if (r.status === 200) return; } catch { /* not up yet */ }
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('The voice server did not start in time.');
  }

  const run = (cmd, args, runOpts = {}) => new Promise((resolve, reject) => {
    say(`> ${path.basename(cmd)} ${args.join(' ')}`);
    const p = deps.spawnFn(cmd, args, { windowsHide: true, ...runOpts });
    const pipe = (chunk) => String(chunk).split(/\r?\n/).filter(Boolean).forEach(say);
    p.stdout?.on('data', pipe);
    p.stderr?.on('data', pipe);
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${path.basename(cmd)} stopped with code ${code}.`))));
  });

  const download = async (from, to) => {
    say(`Downloading ${from}`);
    protectedPaths.assertNotProtected(to);
    const r = await deps.fetchFn(from);
    if (!r.ok) throw new Error(`The download from ${new URL(from).host} failed (HTTP ${r.status}).`);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, Buffer.from(await r.arrayBuffer()));
  };
  const expand = async (zip, dest) => { lastJson(await deps.ps(EXPAND, { zip, dest }, { timeoutMs: 10 * 60 * 1000 })); };

  const status = () => ({ installed: !!dir && deps.exists(L().marker), running: !!child && port > 0, installing, log: [...log] });

  /** Downloads and prepares the voice server once. Later calls see the marker and finish at once. */
  async function install() {
    if (!dir) throw new Error('The voice server needs a folder for its files.');
    if (process.platform !== 'win32' && deps.spawnFn === spawn) throw new Error('The voice server is set up by the Windows app only.');
    if (installing) throw new Error('Setup is already running.');
    installing = true;
    const l = L();
    try {
      fs.mkdirSync(l.dir, { recursive: true });
      if (!deps.exists(l.uv)) {
        const zip = path.join(l.dir, 'uv.zip');
        await download(UV_ZIP, zip);
        await expand(zip, l.uvDir);
      }
      if (!deps.exists(l.python)) await run(l.uv, ['venv', l.venv, '--python', '3.12'], { env: { ...process.env, UV_PYTHON_INSTALL_DIR: path.join(l.dir, 'python') } });
      if (!deps.exists(l.src)) {
        const zip = path.join(l.dir, 'voicebox.zip');
        await download(VOICEBOX_ZIP, zip);
        await expand(zip, l.srcRoot);
      }
      await run(l.uv, ['pip', 'install', '--python', l.python, '-r', path.join(l.src, 'requirements.txt')]);
      fs.writeFileSync(l.marker, JSON.stringify({ at: new Date().toISOString(), source: VOICEBOX_ZIP }));
      say('The voice server is set up.');
      return status();
    } catch (e) {
      say(`Setup stopped: ${e.message || e}`);
      throw e;
    } finally {
      installing = false;
    }
  }

  /** Starts the server if it is not running. Without `command`, the server set up into the data folder is used. */
  function start(req = {}) {
    if (child && port) return Promise.resolve({ port });
    if (starting) return starting;
    const command = req.command;
    const custom = typeof command === 'string' && command.trim() !== '';
    if (command !== undefined && typeof command === 'string' && !custom) return Promise.reject(new Error('Choose the voicebox server program in Settings first.'));
    if (command !== undefined && typeof command !== 'string') return Promise.reject(new Error('Choose the voicebox server program in Settings first.'));
    const args = Array.isArray(req.args) ? req.args.map(String) : [];
    if (!custom && (!dir || !deps.exists(L().marker) || !deps.exists(L().python))) return Promise.reject(new Error('The voice server is not set up yet. Set it up in Settings first.'));
    if (custom && (!deps.exists(command) || !fs.statSync(command).isFile())) return Promise.reject(new Error('The voicebox server program was not found. Check the path in Settings.'));
    starting = (async () => {
      port = await freePort();
      const l = L();
      if (custom) {
        const extra = ['--host', '127.0.0.1', '--port', String(port), ...(req.dataDir ? ['--data-dir', req.dataDir] : [])];
        child = deps.spawnFn(command, [...args, ...extra], { windowsHide: true, stdio: 'ignore' });
      } else {
        if (venvMoved(l, undefined, deps.exists)) {
          say('The drive letter changed, so the voice server is being set up again. Downloads already on the drive are reused.');
          fs.rmSync(l.venv, { recursive: true, force: true });
          await install();
          port = port || await freePort();
        }
        child = deps.spawnFn(l.python, ['-m', 'backend.main', '--host', '127.0.0.1', '--port', String(port), '--data-dir', req.dataDir || l.data], { cwd: l.src, windowsHide: true, env: { ...process.env, PYTHONPATH: l.src } });
      }
      const me = child;
      me.on('exit', () => { if (child === me) { child = null; port = 0; } });
      me.on('error', () => { if (child === me) { child = null; port = 0; } });
      try { await waitHealthy(Date.now() + START_TIMEOUT_MS); } catch (e) { stop(); throw e; }
      return { port };
    })().finally(() => { starting = null; });
    return starting;
  }

  function stop() {
    if (child) { try { child.kill(); } catch { /* already gone */ } }
    child = null; port = 0;
  }

  /** One call to an allowed route. A JSON reply comes back as `json`; anything else (audio) comes back as base64. */
  async function request({ method = 'GET', path: pathname, body, upload } = {}) {
    if (!child || !port) throw new Error('The voice server is not running.');
    if (typeof pathname !== 'string' || !allowed(method, pathname)) throw new Error('That voice server route is not allowed.');
    if (upload && !/^POST \/profiles\/[\w-]+\/samples$/.test(`${String(method).toUpperCase()} ${pathname.split('?')[0]}`)) throw new Error('Files can only be uploaded as a voice sample.');
    const r = await rawRequest(String(method).toUpperCase(), pathname, body, REQUEST_TIMEOUT_MS, upload);
    if (/json/i.test(r.type)) { let json = null; try { json = JSON.parse(r.body.toString('utf8')); } catch { /* leave null */ } return { status: r.status, json }; }
    return { status: r.status, type: r.type, base64: r.body.toString('base64') };
  }

  function configure(next = {}) {
    if (typeof next.dir === 'string') dir = next.dir;
    if (typeof next.onLog === 'function') deps.onLog = next.onLog;
    return status();
  }

  return {
    configure, install, start, stop, request, status,
    running: () => !!child && port > 0,
  };
}

const shared = create();
module.exports = {
  configure: shared.configure,
  install: shared.install,
  start: shared.start,
  stop: shared.stop,
  request: shared.request,
  status: shared.status,
  running: shared.running,
  create, allowed, layout, venvMoved, ROUTES, UV_ZIP, VOICEBOX_ZIP,
};
