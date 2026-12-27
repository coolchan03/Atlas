'use strict';
/**
 * A local SearXNG metasearch server for the Windows app, set up on request and run on 127.0.0.1 only.
 *
 * SearXNG is a Python program under the AGPL-3.0, so it is not put inside the Atlas installer. When the person presses
 * "Set up local SearXNG", Atlas downloads, into its own data folder:
 * - uv (MIT / Apache-2.0, a single program from Astral's GitHub releases), which fetches its own Python, so the PC needs none;
 * - SearXNG's source from its GitHub, and its Python packages.
 * Atlas then starts it as a separate program with a settings file that turns on JSON results, binds to loopback, and turns off
 * the rate limiter (which needs Redis). The web_search tool asks it first and falls back to the built-in metasearch when it is off.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { runPs, lastJson } = require('./runps.cjs');

const UV_ZIP = 'https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip';
const SEARXNG_ZIP = 'https://codeload.github.com/searxng/searxng/zip/refs/heads/master';
const DEFAULT_PORT = 8888;
const LOG_LINES = 40;

/** The settings file: SearXNG's defaults plus JSON output, loopback only, no limiter, a fresh secret. */
function settingsYaml(port, secret) {
  return [
    'use_default_settings: true',
    'general:',
    '  instance_name: "Atlas local search"',
    'server:',
    `  port: ${Number(port)}`,
    '  bind_address: "127.0.0.1"',
    `  secret_key: "${String(secret).replace(/[^a-f0-9]/gi, '')}"`,
    '  limiter: false',
    '  image_proxy: false',
    'search:',
    '  safe_search: 1',
    '  formats:',
    '    - html',
    '    - json',
    '',
  ].join('\n');
}

/** Where each part lives under the data folder. */
function layout(dir) {
  return {
    dir,
    uvDir: path.join(dir, 'uv'),
    uv: path.join(dir, 'uv', 'uv.exe'),
    venv: path.join(dir, 'venv'),
    python: path.join(dir, 'venv', 'Scripts', 'python.exe'),
    srcRoot: path.join(dir, 'src'),
    src: path.join(dir, 'src', 'searxng-master'),
    settings: path.join(dir, 'settings.yml'),
    marker: path.join(dir, 'installed.json'),
  };
}

/**
 * True when the Python the search engine's venv points at has gone, which happens when Atlas runs from a
 * flash drive that now has another drive letter. The venv is then made again; downloads are kept.
 */
function venvMoved(L, read = (f) => fs.readFileSync(f, 'utf8'), exists = fs.existsSync) {
  let cfg;
  try { cfg = read(path.join(L.venv, 'pyvenv.cfg')); } catch { return false; }
  const home = /^home\s*=\s*(.+)$/m.exec(cfg)?.[1]?.trim();
  return !!home && !exists(home);
}

const EXPAND = `$a = $env:ATLAS_ARG | ConvertFrom-Json
Expand-Archive -LiteralPath $a.zip -DestinationPath $a.dest -Force
'{"ok":true}'`;

function create({ dir, onLog = () => {}, port = DEFAULT_PORT, fetchFn = (u) => fetch(u), spawnFn = spawn, ps = runPs, exists = fs.existsSync }) {
  const L = layout(dir);
  const log = [];
  let child = null;
  let installing = false;
  let starting = null;
  const say = (line) => {
    log.push(String(line).trimEnd());
    if (log.length > LOG_LINES) log.splice(0, log.length - LOG_LINES);
    onLog(line);
  };
  const url = `http://127.0.0.1:${port}`;

  const run = (cmd, args, opts = {}) => new Promise((resolve, reject) => {
    say(`> ${path.basename(cmd)} ${args.join(' ')}`);
    const p = spawnFn(cmd, args, { windowsHide: true, ...opts });
    const pipe = (chunk) => String(chunk).split(/\r?\n/).filter(Boolean).forEach(say);
    p.stdout?.on('data', pipe);
    p.stderr?.on('data', pipe);
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${path.basename(cmd)} stopped with code ${code}.`))));
  });

  const download = async (from, to) => {
    say(`Downloading ${from}`);
    const r = await fetchFn(from);
    if (!r.ok) throw new Error(`The download from ${new URL(from).host} failed (HTTP ${r.status}).`);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, Buffer.from(await r.arrayBuffer()));
  };

  const expand = async (zip, dest) => { lastJson(await ps(EXPAND, { zip, dest }, { timeoutMs: 10 * 60 * 1000 })); };

  async function health() {
    try { const r = await fetchFn(`${url}/healthz`); return r.ok; } catch { return false; }
  }

  return {
    url,
    layout: L,
    async status() {
      return { installed: exists(L.marker), running: !!child && await health(), installing, url, log: [...log] };
    },
    async install() {
      if (process.platform !== 'win32' && spawnFn === spawn) throw new Error('Local SearXNG is set up by the Windows app only.');
      if (installing) throw new Error('Setup is already running.');
      installing = true;
      try {
        fs.mkdirSync(L.dir, { recursive: true });
        if (!exists(L.uv)) {
          const zip = path.join(L.dir, 'uv.zip');
          await download(UV_ZIP, zip);
          await expand(zip, L.uvDir);
        }
        if (!exists(L.python)) await run(L.uv, ['venv', L.venv, '--python', '3.12'], { env: { ...process.env, UV_PYTHON_INSTALL_DIR: path.join(L.dir, 'python') } });
        if (!exists(L.src)) {
          const zip = path.join(L.dir, 'searxng.zip');
          await download(SEARXNG_ZIP, zip);
          await expand(zip, L.srcRoot);
        }
        await run(L.uv, ['pip', 'install', '--python', L.python, '-r', path.join(L.src, 'requirements.txt')]);
        fs.mkdirSync(path.dirname(L.settings), { recursive: true });
        if (!exists(L.settings)) fs.writeFileSync(L.settings, settingsYaml(port, crypto.randomBytes(24).toString('hex')));
        fs.writeFileSync(L.marker, JSON.stringify({ at: new Date().toISOString(), source: SEARXNG_ZIP }));
        say('Local SearXNG is set up.');
        return this.status();
      } catch (e) {
        say(`Setup stopped: ${e.message || e}`);
        throw e;
      } finally {
        installing = false;
      }
    },
    /** First run of the Windows app: fetch and start the server in the background, so it is ready when a search needs it. */
    async autoInstall() {
      if (exists(L.marker)) return this.status();
      if (installing) return this.status();
      try { await this.install(); await this.start(); } catch (e) { say(`Automatic setup did not finish: ${e.message || e}`); }
      return this.status();
    },
    async start() {
      // One start at a time: two quick callers would otherwise spawn two servers on the same port and leak one.
      if (starting) return starting;
      starting = (async () => {
        if (child && await health()) return this.status();
        // The Windows app sets the server up on its own the first time it is needed.
        if (!exists(L.marker)) await this.install();
        if (venvMoved(L, undefined, exists)) {
          say('The drive letter changed, so search is being set up again for this PC. Downloads already on the drive are reused.');
          fs.rmSync(L.venv, { recursive: true, force: true });
          await this.install();
        }
        say('Starting local SearXNG');
        child = spawnFn(L.python, ['-m', 'searx.webapp'], { cwd: L.src, windowsHide: true, env: { ...process.env, SEARXNG_SETTINGS_PATH: L.settings, PYTHONPATH: L.src } });
        child.stdout?.on('data', (c) => String(c).split(/\r?\n/).filter(Boolean).forEach(say));
        child.stderr?.on('data', (c) => String(c).split(/\r?\n/).filter(Boolean).forEach(say));
        child.on('close', (code) => { say(`Local SearXNG stopped (code ${code}).`); child = null; });
        for (let i = 0; i < 60; i++) {
          if (!child) throw new Error('Local SearXNG stopped while starting. See its log under Web search.');
          if (await health()) return this.status();
          await new Promise((r) => setTimeout(r, 1000));
        }
        this.stop();
        throw new Error('Local SearXNG did not answer within a minute.');
      })().finally(() => { starting = null; });
      return starting;
    },
    stop() {
      if (child) { try { child.kill(); } catch { /* gone */ } child = null; }
      return { running: false };
    },
  };
}

module.exports = { create, settingsYaml, layout, venvMoved, DEFAULT_PORT, UV_ZIP, SEARXNG_ZIP };
