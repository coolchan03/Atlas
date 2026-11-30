'use strict';
// Runs AirLLM (https://github.com/lyogavin/airllm) for models too big for this PC's memory: it loads one layer at a time from disk. It is an
// OPTIONAL, experimental engine that stays off until the person enables it. The Windows installer carries its own Python with AirLLM and PyTorch
// (scripts/fetch-airllm.mjs builds it), so nothing is downloaded later; the person's own Python is used only when they pick one (for example a
// CUDA build of PyTorch for an NVIDIA card) or when this build has no bundle. A small bridge (airllm/airllm_server.py) makes AirLLM look like any
// other OpenAI-style server on this PC only.
const nodeSpawn = require('node:child_process').spawn;
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const CHECK = "import os,sys\no=os.environ.get('ATLAS_AIRLLM_OVERLAY')\nif o and os.path.isdir(o): sys.path.insert(0,o)\nimport json,importlib.util as u\nr={'version':'%d.%d.%d'%sys.version_info[:3],'airllm':bool(u.find_spec('airllm')),'torch':bool(u.find_spec('torch')),'cuda':False}\ntry:\n import torch\n r['cuda']=bool(torch.cuda.is_available())\nexcept Exception:\n pass\nprint(json.dumps(r))";
const MIN_PYTHON = [3, 10];

/** The graphics card, from nvidia-smi's "name, driver" line. The CUDA 12.1 build of PyTorch needs driver 525 or newer. */
function parseGpu(text) {
  const line = String(text || '').split('\n').map((l) => l.trim()).find(Boolean);
  if (!line) return null;
  const [name, driver] = line.split(',').map((s) => s.trim());
  const major = parseInt(driver, 10);
  return { name, driver: driver || '', cudaReady: Number.isFinite(major) && major >= 525 };
}

const CUDA_INDEX = 'https://download.pytorch.org/whl/cu121';
const CUDA_TORCH = 'torch==2.5.1+cu121';

function create({ scriptPath, overlayDir = null, bundledPython = null, getOverride = () => null, spawn = nodeSpawn, env = process.env, onState = () => {} }) {
  let server = null; // { child, port, model, log }

  /** Python commands to try, best first: the one the person chose, the one inside the app, ATLAS_PYTHON (tests), then whatever is on the PC. */
  const candidates = () => [
    ...(getOverride() ? [[getOverride()]] : []),
    ...(bundledPython && fs.existsSync(bundledPython) ? [[bundledPython]] : []),
    ...(env.ATLAS_PYTHON ? [[env.ATLAS_PYTHON]] : process.platform === 'win32' ? [['py', '-3'], ['python'], ['python3']] : [['python3'], ['python']]),
  ];
  const isBundled = (python) => !!bundledPython && python?.[0] === bundledPython;
  const hasOverlay = () => !!overlayDir && fs.existsSync(path.join(overlayDir, 'torch'));
  // Only the Python inside Atlas uses the CUDA folder: a Python the person chose has its own PyTorch.
  const envFor = (python) => ({ ...process.env, ...(isBundled(python) ? { PYTHONNOUSERSITE: '1', ...(hasOverlay() ? { ATLAS_AIRLLM_OVERLAY: overlayDir } : {}) } : {}) });

  /** Runs a short Python program and gives back its output (a slow import of PyTorch must not freeze the app, so this is asynchronous). */
  function probe(cmd, pre) {
    return new Promise((resolve) => {
      let child;
      try { child = spawn(cmd, [...pre, '-c', CHECK], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: envFor([cmd]) }); } catch { resolve(null); return; }
      let out = '';
      const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } resolve(null); }, 90000);
      child.stdout.on('data', (d) => { out += d; });
      child.on('error', () => { clearTimeout(timer); resolve(null); });
      child.on('close', (code) => { clearTimeout(timer); resolve(code === 0 ? out : null); });
    });
  }

  /** The first Python that runs and is new enough, with what it has installed. Never throws. */
  async function status() {
    for (const [cmd, ...pre] of candidates()) {
      try {
        const out = await probe(cmd, pre);
        if (out === null) continue;
        const info = JSON.parse(out.trim().split('\n').pop());
        const [maj, min] = info.version.split('.').map(Number);
        if (maj < MIN_PYTHON[0] || (maj === MIN_PYTHON[0] && min < MIN_PYTHON[1])) continue;
        return { python: [cmd, ...pre], bundled: isBundled([cmd]), cudaDownloaded: isBundled([cmd]) && hasOverlay(), ...info, running: !!server, model: server?.model ?? null, endpoint: server ? `http://127.0.0.1:${server.port}` : null };
      } catch { /* not this one */ }
    }
    return { python: null, bundled: false, cudaDownloaded: false, version: null, airllm: false, torch: false, cuda: false, running: !!server, model: server?.model ?? null, endpoint: server ? `http://127.0.0.1:${server.port}` : null };
  }

  /** The pip command that would be run, so the person can read it before agreeing. */
  const installCommand = (python) => `${python.join(' ')} -m pip install --user --upgrade airllm`;

  function install(python) {
    return new Promise((resolve, reject) => {
      const [cmd, ...pre] = python;
      const child = spawn(cmd, [...pre, '-m', 'pip', 'install', '--user', '--upgrade', 'airllm'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let tail = '';
      for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { tail = (tail + d).slice(-1500); onState({ phase: 'installing', detail: String(d).trim().split('\n').pop() }); });
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve({ installed: true }) : reject(new Error(`pip failed (code ${code}): ${tail.trim().split('\n').slice(-3).join(' | ')}`))));
    });
  }

  const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); s.on('error', reject); });

  async function waitHealthy(port, child, deadlineMs) {
    const t0 = Date.now();
    for (;;) {
      if (child.exitCode !== null) throw new Error('AirLLM stopped while loading');
      try { if ((await fetch(`http://127.0.0.1:${port}/health`)).status === 200) return; } catch { /* not listening yet */ }
      if (Date.now() - t0 > deadlineMs) throw new Error('AirLLM took too long to load');
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  /** Starts the bridge for a model (a folder of a Hugging Face model, or its name such as "Qwen/Qwen3-32B"). Returns the local address. */
  async function start({ python, model, compression, shards, fake = false }) {
    if (server) throw new Error('AirLLM is already running. Stop it first.');
    if (!python) throw new Error('Python 3.10 or newer was not found.');
    if (!model || typeof model !== 'string' || model.length > 300) throw new Error('Choose a model folder or give its Hugging Face name.');
    if (compression && !['4bit', '8bit'].includes(compression)) throw new Error('compression must be 4bit or 8bit.');
    if (shards && !fs.existsSync(shards)) throw new Error('The folder for the layer files does not exist.');
    const port = await freePort();
    const [cmd, ...pre] = python;
    const args = [...pre, scriptPath, '--model', model, '--port', String(port), ...(compression ? ['--compression', compression] : []), ...(shards ? ['--shards', shards] : []), ...(fake ? ['--fake'] : [])];
    // The Python inside the app uses only its own packages (and the CUDA folder, if it was downloaded), never ones left in the person's user folder.
    const child = spawn(cmd, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: envFor(python) });
    const entry = { child, port, model, log: [] };
    server = entry;
    let marker = '';
    const onLine = (line) => { entry.log.push(line); if (entry.log.length > 200) entry.log.shift(); if (/^AIRLLM_(MISSING|LOAD_FAILED)/.test(line)) marker = line; onState({ phase: 'loading', detail: line.slice(0, 200) }); };
    for (const s of [child.stdout, child.stderr]) { let buf = ''; s.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } }); }
    child.on('exit', () => { if (server === entry) { server = null; onState({ phase: 'stopped' }); } });
    try {
      await waitHealthy(port, child, 6 * 3600 * 1000);
    } catch (e) {
      try { child.kill(); } catch { /* gone */ }
      if (server === entry) server = null;
      throw new Error(marker.startsWith('AIRLLM_MISSING') ? 'AirLLM is not installed in that Python.' : marker ? `AirLLM could not load the model: ${marker.replace(/^AIRLLM_LOAD_FAILED\s*/, '').slice(0, 300)}` : `${e.message}. ${entry.log.slice(-4).join(' | ')}`);
    }
    onState({ phase: 'ready', endpoint: `http://127.0.0.1:${port}` });
    return { endpoint: `http://127.0.0.1:${port}`, model };
  }

  async function stop() {
    const entry = server;
    if (!entry) return { stopped: false };
    server = null;
    await new Promise((resolve) => { entry.child.once('exit', resolve); try { entry.child.kill(); } catch { resolve(); } setTimeout(resolve, 3000); });
    onState({ phase: 'stopped' });
    return { stopped: true };
  }

  /** The NVIDIA graphics card and driver, or null (no card, or nvidia-smi is not there). Never throws. */
  function detectGpu() {
    return new Promise((resolve) => {
      let child;
      try { child = spawn('nvidia-smi', ['--query-gpu=name,driver_version', '--format=csv,noheader'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { resolve(null); return; }
      let out = '';
      const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } resolve(null); }, 15000);
      child.stdout.on('data', (d) => { out += d; });
      child.on('error', () => { clearTimeout(timer); resolve(null); });
      child.on('close', (code) => { clearTimeout(timer); resolve(code === 0 ? parseGpu(out) : null); });
    });
  }

  /** The command that would fetch the CUDA build of PyTorch, so the person can read it first. */
  const cudaCommand = () => `python -m pip install --target "${overlayDir}" ${CUDA_TORCH} --index-url ${CUDA_INDEX} --extra-index-url https://pypi.org/simple`;

  /** Downloads the CUDA build of PyTorch (about 2.5 GB) into the folder beside the app's data, for the Python inside Atlas. Checks that it works; removes it when it does not. */
  async function installCuda(python) {
    if (!overlayDir) throw new Error('There is no place to put it.');
    if (!isBundled(python)) throw new Error('This is for the Python inside Atlas. A Python you chose has its own PyTorch.');
    if (server) throw new Error('Stop AirLLM first.');
    const [cmd, ...pre] = python;
    fs.mkdirSync(overlayDir, { recursive: true });
    await new Promise((resolve, reject) => {
      const child = spawn(cmd, [...pre, '-m', 'pip', 'install', '--no-warn-script-location', '--no-cache-dir', '--no-compile', '--upgrade', '--target', overlayDir, CUDA_TORCH, '--index-url', CUDA_INDEX, '--extra-index-url', 'https://pypi.org/simple'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PYTHONNOUSERSITE: '1' } });
      let tail = '';
      for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { tail = (tail + d).slice(-1500); onState({ phase: 'downloading', detail: String(d).trim().split('\n').pop().slice(0, 200) }); });
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`The download failed (code ${code}): ${tail.trim().split('\n').slice(-3).join(' | ')}`))));
    }).catch((e) => { fs.rmSync(overlayDir, { recursive: true, force: true }); throw e; });
    const after = await status();
    if (!after.cuda) { fs.rmSync(overlayDir, { recursive: true, force: true }); throw new Error('PyTorch was downloaded but cannot use the graphics card (the driver may be too old). It was removed.'); }
    return { cuda: true };
  }

  const removeCuda = () => { if (server) throw new Error('Stop AirLLM first.'); if (overlayDir) fs.rmSync(overlayDir, { recursive: true, force: true }); return { removed: true }; };

  return { status, detectGpu, cudaCommand, installCuda, removeCuda, isRunning: () => !!server, install, installCommand, start, stop };
}

module.exports = { create, parseGpu };
