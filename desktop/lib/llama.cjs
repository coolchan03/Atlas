'use strict';
// Runs llama.cpp's llama-server as a child process, one per loaded model. The renderer talks to it over
// loopback HTTP (see web/src/engines/llm/serverBackend.ts). Builds are tried best first: CUDA, Vulkan, CPU.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const os = require('node:os');
const { stopChild } = require('./childLifecycle.cjs');

let resourcesDir = '';
const servers = new Map();
const stopping = new Map();
let seq = 1;
let capsCache = null;
let acceptingStarts = true;
let progressSink = () => {};

function init(dir, onProgress) {
  resourcesDir = dir;
  progressSink = onProgress || (() => {});
}

const exeName = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server';
function variantDir(v) { return path.join(resourcesDir, v); }
function exeFor(v) {
  const p = path.join(variantDir(v), exeName);
  return fs.existsSync(p) ? p : null;
}

/** Which builds exist, and which GPU backends they report. Cached. */
function capabilities() {
  if (capsCache) return capsCache;
  const variants = ['cuda', 'vulkan', 'cpu'].filter(exeFor);
  const backends = [];
  const devices = {};
  for (const v of variants) {
    if (v === 'cpu') { backends.push('cpu'); continue; }
    try {
      const r = spawnSync(exeFor(v), ['--list-devices'], { encoding: 'utf8', timeout: 20000, windowsHide: true, cwd: variantDir(v) });
      const out = `${r.stdout || ''}\n${r.stderr || ''}`;
      const list = out.split(/\r?\n/).filter((l) => /^\s*(CUDA|Vulkan|Metal|SYCL|ROCm)\d*:/i.test(l)).map((l) => l.trim());
      if (list.length) { backends.push(v); devices[v] = list; }
    } catch { /* this build cannot run here (missing driver / DLL) */ }
  }
  if (!backends.includes('cpu') && variants.includes('cpu')) backends.push('cpu');
  capsCache = { available: variants.length > 0, variants, backends, devices };
  return capsCache;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on('error', reject);
  });
}

async function waitHealthy(port, child, deadlineMs, onTick) {
  const t0 = Date.now();
  for (;;) {
    if (child.exitCode !== null) throw new Error(`llama-server stopped while loading (exit code ${child.exitCode})`);
    // A GPU build that crashes is ended by a signal, so exitCode stays null and only signalCode is set.
    if (child.signalCode !== null) throw new Error(`llama-server stopped while loading (signal ${child.signalCode})`);
    try {
      const r = await fetch(`http://127.0.0.1:${port}/health`);
      if (r.status === 200) return;
    } catch { /* not listening yet */ }
    if (Date.now() - t0 > deadlineMs) throw new Error('The model took too long to load');
    onTick?.();
    await new Promise((res) => setTimeout(res, 400));
  }
}

/**
 * How far a load has got, from llama-server's own output: its stage lines, and the row of dots llama.cpp prints while it reads the
 * weights (one dot per percent, no line break until 100%). Without the dots the percentage sat still for the whole weight read, so the
 * page's stall watch (45 s with no movement) gave up on a big model that was still loading from a slow or cold disk.
 */
function createLoadProgress() {
  let loaded = 0;
  const raise = (n) => { loaded = Math.max(loaded, n); };
  const dots = (text) => { const t = String(text).trim(); return /^\.{1,100}$/.test(t) ? t.length : -1; };
  return {
    /** A finished line of output. */
    line(line) {
      if (/offloaded (\d+)\/(\d+) layers/i.test(line)) raise(60);
      if (/load_tensors|llm_load_tensors/.test(line)) raise(40);
      if (dots(line) >= 0) raise(79);
      if (/llama_context|kv_cache/.test(line)) raise(80);
      if (/model loaded|server is listening/i.test(line)) raise(99);
    },
    /** The unfinished last line: the dots arrive here while the weights load. Weights loading maps to 60-79 percent. */
    partial(text) { const n = dots(text); if (n >= 0) raise(60 + Math.floor(n * 0.19)); },
    get value() { return loaded; },
  };
}

function buildArgs(o, port, variant) {
  const gpu = variant !== 'cpu' && (o.n_gpu_layers ?? 99) !== 0;
  const a = ['-m', o.model, '--host', '127.0.0.1', '--port', String(port), '-c', String(o.n_ctx || 4096), '-np', '1', '--no-webui', '--jinja', '--reasoning-format', 'deepseek'];
  if (o.n_threads) a.push('-t', String(o.n_threads));
  if (o.n_batch) a.push('-b', String(o.n_batch));
  a.push('-ngl', gpu ? String(o.n_gpu_layers && o.n_gpu_layers > 0 ? o.n_gpu_layers : 999) : '0');
  // llama.cpp refuses a quantized V cache without flash attention, so turn it on whenever one is asked for.
  const quantV = !!o.cache_type_v && o.cache_type_v !== 'f16';
  if (o.flash_attn || quantV) a.push('-fa', 'on');
  if (o.cache_type_k && o.cache_type_k !== 'f16') a.push('--cache-type-k', String(o.cache_type_k));
  if (o.cache_type_v && o.cache_type_v !== 'f16') a.push('--cache-type-v', String(o.cache_type_v));
  // Current llama.cpp builds use --load-mode; the old --no-mmap flag is rejected as an invalid argument.
  if (o.use_mmap === false) a.push('--load-mode', 'none');
  if (o.embedding) a.push('--embedding', '--pooling', 'mean');
  if (o.mmproj) { a.push('--mmproj', o.mmproj); if (o.mmprojGpu === false) a.push('--no-mmproj-offload'); }
  return a;
}

function assertAcceptingStarts() {
  if (!acceptingStarts) throw new Error('Atlantis is shutting down; model startup is no longer available.');
}

async function start(o) {
  assertAcceptingStarts();
  const caps = capabilities();
  if (!caps.available) throw new Error('This build of Atlantis has no bundled llama.cpp engine.');
  const wantGpu = (o.n_gpu_layers ?? 99) !== 0;
  const order = wantGpu ? ['cuda', 'vulkan', 'cpu'] : ['cpu'];
  const tried = [];
  let lastErr = null;
  for (const variant of order) {
    assertAcceptingStarts();
    if (!caps.variants.includes(variant)) continue;
    if (variant !== 'cpu' && !caps.backends.includes(variant)) { tried.push(`${variant}: no device`); continue; }
    try { return await startVariant(o, variant, tried); } catch (e) {
      lastErr = e;
      tried.push(`${variant}: ${e.message}`);
      if (e.preventFallback) throw e;
    }
  }
  throw lastErr || new Error(`No engine could load this model. ${tried.join('; ')}`);
}

async function startVariant(o, variant, tried) {
  const port = await freePort();
  assertAcceptingStarts();
  const id = `ls${seq++}`;
  const args = buildArgs(o, port, variant);
  const startedAt = Date.now();
  const child = spawn(exeFor(variant), args, { cwd: variantDir(variant), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const log = [];
  const devices = [];
  const progress = createLoadProgress();
  let nLayers, gpuLayers = 0;
  const onLine = (line) => {
    log.push(line); if (log.length > 400) log.shift();
    let m;
    if ((m = /offloaded (\d+)\/(\d+) layers/i.exec(line))) { gpuLayers = Number(m[1]); nLayers = Number(m[2]); }
    if (/^\s*(CUDA|Vulkan)\d*:/i.test(line) || /found \d+ (CUDA|Vulkan) devices/i.test(line) || /using device/i.test(line)) devices.push(line.trim());
    progress.line(line);
  };
  for (const stream of [child.stdout, child.stderr]) {
    let buf = '';
    stream.on('data', (d) => {
      buf += d.toString(); let i;
      while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i).trim()); buf = buf.slice(i + 1); }
      progress.partial(buf);
    });
  }
  const entry = { child, port, variant, log };
  servers.set(id, entry);
  child.on('exit', () => { if (servers.get(id) === entry) servers.delete(id); });
  try {
    progressSink(id, 3);
    let lastSent = 0;
    await waitHealthy(port, child, 15 * 60 * 1000, () => { if (progress.value !== lastSent) { lastSent = progress.value; progressSink(id, lastSent); } });
    console.log(`[llama] ${path.basename(String(o.model))} ready on ${variant} in ${Date.now() - startedAt} ms (${gpuLayers}/${nLayers ?? '?'} layers on the GPU)`);
  } catch (e) {
    console.error(`[llama] ${path.basename(String(o.model))} failed on ${variant} after ${Date.now() - startedAt} ms at ${progress.value}%: ${e.message}`);
    try {
      await stop(id);
    } catch (cleanupError) {
      const failure = new Error(`${e.message}. Failed to stop the model process after load failure: ${cleanupError.message}`);
      failure.preventFallback = true;
      throw failure;
    }
    throw new Error(`${e.message}. Last lines: ${log.slice(-6).join(' | ')}`);
  }
  progressSink(id, 100);
  let props = {}; let meta = {};
  try { props = await (await fetch(`http://127.0.0.1:${port}/props`)).json(); } catch { /* optional */ }
  try { meta = ((await (await fetch(`http://127.0.0.1:${port}/v1/models`)).json()).data || [])[0]?.meta || {}; } catch { /* optional */ }
  const gpu = variant !== 'cpu' && gpuLayers > 0;
  return {
    id, port,
    backend: variant === 'cuda' ? 'CUDA' : variant === 'vulkan' ? 'Vulkan' : 'CPU',
    devices: devices.length ? devices.slice(0, 4) : (capabilities().devices?.[variant] || []),
    nLayers, gpuLayers: gpu ? gpuLayers : 0,
    reasonNoGPU: gpu ? '' : variant === 'cpu' && wantGpuFailed(tried) ? `GPU engine unavailable (${tried.join('; ')}). Running on the CPU.` : (variant === 'cpu' ? 'Running on the CPU.' : 'The GPU did not take any layers.'),
    metadata: { 'general.architecture': meta.arch || '', 'general.name': path.basename(o.model), [`${meta.arch || 'llama'}.context_length`]: String(meta.n_ctx_train || ''), 'llama.n_params': String(meta.n_params || '') },
    nCtx: props.default_generation_settings?.n_ctx || o.n_ctx || 4096,
    vision: !!props.modalities?.vision,
  };
}
const wantGpuFailed = (tried) => tried.length > 0;

function stop(id) {
  if (stopping.has(id)) return stopping.get(id);
  const entry = servers.get(id);
  if (!entry) return Promise.resolve();
  const operation = stopChild(entry.child)
    .finally(() => stopping.delete(id));
  stopping.set(id, operation);
  return operation;
}
async function stopAll() {
  const ids = new Set([...servers.keys(), ...stopping.keys()]);
  const results = await Promise.allSettled([...ids].map(stop));
  const failures = results.filter((result) => result.status === 'rejected');
  if (failures.length) throw new AggregateError(failures.map((result) => result.reason), 'One or more llama-server processes did not stop cleanly.');
}
async function shutdown() {
  acceptingStarts = false;
  await stopAll();
}

const MB = 1024 * 1024;
/** VmRSS and VmHWM (peak resident) of a Linux process, in MB, from /proc/<pid>/status text. */
function parseProcStatus(text) {
  const kb = (name) => { const m = new RegExp(`^${name}:\\s+(\\d+)\\s*kB`, 'm').exec(text || ''); return m ? Number(m[1]) / 1024 : null; };
  const rssMB = kb('VmRSS');
  return rssMB === null ? null : { rssMB: Math.round(rssMB), peakMB: Math.round(kb('VmHWM') ?? rssMB) };
}
// Fixed script: the process ids come in as JSON, never as script text.
const PS_MEMORY = "$a = $env:ATLAS_ARG | ConvertFrom-Json; @(Get-Process -Id @($a.pids) -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ pid = $_.Id; ws = $_.WorkingSet64; peak = $_.PeakWorkingSet64 } }) | ConvertTo-Json -Compress";
/**
 * Resident and peak memory of each running llama-server, in MB, for Diagnostics: the model lives in that child process, so the
 * app's own memory reading never shows it. Asked for on demand only (it starts PowerShell on Windows). Counts only.
 */
async function memory({ readFile = fs.promises.readFile, runPs = require('./runps.cjs').runPs, platform = process.platform } = {}) {
  const list = [...servers.entries()].map(([id, e]) => ({ id, pid: e.child.pid, variant: e.variant })).filter((s) => s.pid);
  if (!list.length) return [];
  if (platform === 'win32') {
    const r = await runPs(PS_MEMORY, { pids: list.map((s) => s.pid) }, { timeoutMs: 8000 });
    let rows = [];
    try { rows = [].concat(require('./runps.cjs').lastJson(r) || []); } catch { rows = []; }
    return list.map((s) => {
      const row = rows.find((x) => x && x.pid === s.pid);
      return { ...s, rssMB: row ? Math.round(row.ws / MB) : null, peakMB: row ? Math.round(row.peak / MB) : null };
    });
  }
  return Promise.all(list.map(async (s) => {
    let m = null;
    try { m = parseProcStatus(await readFile(`/proc/${s.pid}/status`, 'utf8')); } catch { m = null; }
    return { ...s, rssMB: m ? m.rssMB : null, peakMB: m ? m.peakMB : null };
  }));
}

function systemInfo() {
  return { platform: process.platform, arch: process.arch, cpus: os.cpus().length, cpuModel: os.cpus()[0]?.model || '', totalMem: os.totalmem(), freeMem: os.freemem() };
}

module.exports = { init, start, stop, stopAll, shutdown, capabilities, systemInfo, createLoadProgress, memory, parseProcStatus, waitHealthy, buildArgs };
