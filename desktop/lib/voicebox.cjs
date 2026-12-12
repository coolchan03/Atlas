'use strict';
/**
 * Runs the voicebox backend (MIT, github.com/jamiepine/voicebox) as a child process for the Windows voice lab and cloner, and
 * passes a short list of its routes through to the app. Rough draft:
 * - nothing starts until the person points Settings at a voicebox server program (`command`, `args`): it is not shipped in the app;
 * - it listens on 127.0.0.1 only, on a port picked here, and the app can reach it only through `request`, not as a raw URL;
 * - only the routes the voice lab needs are let through (health, profiles, samples, generate, audio), with a size cap on replies;
 * - a voice sample goes up as a base64 file in `upload` (the one route that takes a file), never as a path on this computer;
 * - the process is stopped when the app quits or `stop` is called.
 * TODO: the Settings control for the program path, a progress readout while a model downloads, and an engine terms notice
 * (some engine weights are non-commercial).
 */
const { spawn } = require('node:child_process');
const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');

const START_TIMEOUT_MS = 120000;
const REQUEST_TIMEOUT_MS = 10 * 60 * 1000; // a long text can take minutes to speak
const REPLY_CAP = 64 * 1024 * 1024;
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

let child = null;
let port = 0;
let starting = null;

/** True when this method and path may be sent to the server. The query string is ignored. */
function allowed(method, path) {
  const bare = String(path).split('?')[0];
  return ROUTES.some((r) => r.test(`${String(method).toUpperCase()} ${bare}`));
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

function rawRequest(method, path, body, timeoutMs, upload) {
  return new Promise((resolve, reject) => {
    const form = upload ? multipart(upload) : null;
    const data = form ? form.data : body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({ host: '127.0.0.1', port, method, path, timeout: timeoutMs, headers: data ? { 'content-type': form ? form.type : 'application/json', 'content-length': data.length } : {} }, (res) => {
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

/** Starts the server if it is not running. `command` is the program, `args` its arguments; --host and --port are added here. */
function start({ command, args = [], dataDir }) {
  if (child && port) return Promise.resolve({ port });
  if (starting) return starting;
  if (typeof command !== 'string' || !command.trim()) return Promise.reject(new Error('Choose the voicebox server program in Settings first.'));
  if (!fs.existsSync(command) || !fs.statSync(command).isFile()) return Promise.reject(new Error('The voicebox server program was not found. Check the path in Settings.'));
  starting = (async () => {
    port = await freePort();
    const extra = ['--host', '127.0.0.1', '--port', String(port), ...(dataDir ? ['--data-dir', dataDir] : [])];
    child = spawn(command, [...args.map(String), ...extra], { windowsHide: true, stdio: 'ignore' });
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

/** One call to an allowed route. A JSON reply comes back as `json`; anything else (audio) comes back as base64 in `base64`. */
async function request({ method = 'GET', path, body, upload }) {
  if (!child || !port) throw new Error('The voice server is not running.');
  if (typeof path !== 'string' || !allowed(method, path)) throw new Error('That voice server route is not allowed.');
  if (upload && !/^POST \/profiles\/[\w-]+\/samples$/.test(`${String(method).toUpperCase()} ${path.split('?')[0]}`)) throw new Error('Files can only be uploaded as a voice sample.');
  const r = await rawRequest(String(method).toUpperCase(), path, body, REQUEST_TIMEOUT_MS, upload);
  if (/json/i.test(r.type)) { let json = null; try { json = JSON.parse(r.body.toString('utf8')); } catch { /* leave null */ } return { status: r.status, json }; }
  return { status: r.status, type: r.type, base64: r.body.toString('base64') };
}

const running = () => !!child && port > 0;

module.exports = { start, stop, request, running, allowed, ROUTES };
