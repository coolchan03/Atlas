'use strict';
// node desktop/test/airllm-test.cjs : the bridge server and the manager, with the stand-in model (no AirLLM, PyTorch or GPU needed).
const assert = require('node:assert/strict');
const path = require('node:path');
const { create, parseGpu } = require('../lib/airllm.cjs');
const fs = require('node:fs');
const os = require('node:os');

const script = path.join(__dirname, '..', 'airllm', 'airllm_server.py');
const post = (url, body) => fetch(`${url}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

(async () => {
  const states = [];
  const mgr = create({ scriptPath: script, env: { ...process.env, ATLAS_PYTHON: 'python3' }, onState: (s) => states.push(s.phase) });

  const st = await mgr.status();
  assert.ok(st.python, 'python3 is needed for this test');
  assert.equal(st.running, false);
  assert.match(mgr.installCommand(['py', '-3']), /^py -3 -m pip install --user --upgrade airllm$/);

  // A wrong Python choice is reported, not thrown from status().
  assert.equal((await create({ scriptPath: script, env: { ATLAS_PYTHON: 'no-such-python' } }).status()).python, null);

  // Arguments are checked before anything starts.
  await assert.rejects(mgr.start({ python: st.python, model: '' }), /Choose a model/);
  await assert.rejects(mgr.start({ python: null, model: 'x' }), /Python 3.10/);
  await assert.rejects(mgr.start({ python: st.python, model: 'x', compression: '2bit' }), /4bit or 8bit/);
  await assert.rejects(mgr.start({ python: st.python, model: 'x', shards: '/no/such/folder' }), /does not exist/);

  const { endpoint, model } = await mgr.start({ python: st.python, model: 'Fake/Model', fake: true });
  assert.match(endpoint, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(model, 'Fake/Model');
  assert.equal((await mgr.status()).running, true);
  assert.equal(mgr.isRunning(), true);
  await assert.rejects(mgr.start({ python: st.python, model: 'again', fake: true }), /already running/);

  // Health and model list.
  assert.deepEqual(await (await fetch(`${endpoint}/health`)).json(), { status: 'ok' });
  assert.equal((await (await fetch(`${endpoint}/v1/models`)).json()).data[0].id, 'airllm');
  assert.equal((await fetch(`${endpoint}/nope`)).status, 404);

  // A whole answer, with message parts as OpenAI clients send them.
  let r = await post(endpoint, { messages: [{ role: 'user', content: [{ type: 'text', text: 'What is two plus two?' }] }] });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).choices[0].message.content, 'Fake AirLLM answer to: What is two plus two? ');

  // A streamed answer in the OpenAI event format, ending with [DONE].
  r = await post(endpoint, { stream: true, messages: [{ role: 'user', content: 'hi there' }] });
  const text = await r.text();
  const events = text.split('\n\n').filter(Boolean).map((e) => e.replace(/^data: /, ''));
  assert.equal(events.at(-1), '[DONE]');
  const chunks = events.slice(0, -1).map((e) => JSON.parse(e));
  assert.equal(chunks[0].choices[0].delta.role, 'assistant');
  assert.equal(chunks.map((c) => c.choices[0].delta.content ?? '').join(''), 'Fake AirLLM answer to: hi there ');
  assert.equal(chunks.at(-1).choices[0].finish_reason, 'stop');

  // Bad requests are answered, never crash the server.
  assert.equal((await post(endpoint, { messages: [] })).status, 400);
  assert.equal((await fetch(`${endpoint}/v1/chat/completions`, { method: 'POST', body: 'not json', headers: { 'content-length': '8' } })).status, 400);
  assert.equal((await post(endpoint, { messages: [{ role: 'user', content: 'x' }], temperature: 'hot' })).status, 400);
  assert.equal((await post(endpoint, { messages: [{ role: 'user', content: 'x' }], max_tokens: 'many' })).status, 400);
  assert.equal((await fetch(`${endpoint}/v1/chat/completions`, { method: 'POST', body: '[1]', headers: { 'content-length': '3' } })).status, 400);
  assert.equal((await post(endpoint, { messages: [{ role: 'user', content: 'still alive?' }] })).status, 200);

  // One answer at a time: a second request while one runs is told it is busy.
  const long = post(endpoint, { stream: true, messages: [{ role: 'user', content: Array.from({ length: 60 }, (_v, i) => `w${i}`).join(' ') }] });
  await new Promise((res) => setTimeout(res, 100));
  assert.equal((await post(endpoint, { messages: [{ role: 'user', content: 'x' }] })).status, 429);
  await (await long).text();

  assert.deepEqual(await mgr.stop(), { stopped: true });
  assert.equal(mgr.isRunning(), false);
  assert.deepEqual(await mgr.stop(), { stopped: false });
  assert.ok(states.includes('ready') && states.includes('stopped'));

  // Without AirLLM installed the bridge says so instead of hanging (this machine has none).
  if (!st.airllm) await assert.rejects(mgr.start({ python: st.python, model: 'Qwen/Qwen3-32B' }), /not installed in that Python/);

  // The Python inside the app is preferred, and the one the person chose beats it; a missing bundle falls back to the PC's Python.
  const real = require('node:child_process').execSync('command -v python3', { encoding: 'utf8' }).trim();
  const bundled = await create({ scriptPath: script, bundledPython: real, env: { ...process.env, ATLAS_PYTHON: undefined } }).status();
  assert.equal(bundled.bundled, true);
  assert.deepEqual(bundled.python, [real]);
  const chosen = await create({ scriptPath: script, bundledPython: real, getOverride: () => 'python3', env: {} }).status();
  assert.equal(chosen.bundled, false); // the person's own choice comes first and is not "inside Atlas"
  assert.deepEqual(chosen.python, ['python3']);
  const missing = await create({ scriptPath: script, bundledPython: '/no/such/python', env: { ...process.env, ATLAS_PYTHON: 'python3' } }).status();
  assert.equal(missing.bundled, false);
  assert.ok(missing.python);
  // The bundled Python is started apart from the user's own packages.
  const seen = [];
  const spy = (cmd, args, opts) => { if (opts.env) seen.push(opts.env.PYTHONNOUSERSITE); return require('node:child_process').spawn(cmd, args, opts); };
  const m2 = create({ scriptPath: script, bundledPython: real, spawn: spy, env: {} });
  const s2 = await m2.status();
  await m2.start({ python: s2.python, model: 'Fake', fake: true });
  await m2.stop();
  assert.ok(seen.includes('1'));

  // The graphics card, from nvidia-smi's line; the CUDA 12.1 build needs driver 525 or newer.
  assert.deepEqual(parseGpu('NVIDIA GeForce RTX 3060, 552.44\n'), { name: 'NVIDIA GeForce RTX 3060', driver: '552.44', cudaReady: true });
  assert.equal(parseGpu('NVIDIA GeForce GTX 960, 472.12').cudaReady, false);
  assert.equal(parseGpu(''), null);
  assert.equal(await create({ scriptPath: script, spawn: () => { throw new Error('no nvidia-smi'); } }).detectGpu(), null);

  // The CUDA folder: a fake PyTorch in it takes precedence over any other, and only for the Python inside Atlas.
  const overlay = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-overlay-'));
  fs.rmSync(overlay, { recursive: true });
  const cu = create({ scriptPath: script, overlayDir: overlay, bundledPython: real, env: {} });
  assert.equal((await cu.status()).cudaDownloaded, false);
  fs.mkdirSync(path.join(overlay, 'torch'), { recursive: true });
  fs.writeFileSync(path.join(overlay, 'torch', '__init__.py'), '__version__ = "fake+cu121"\nclass cuda:\n    is_available = staticmethod(lambda: True)\n');
  const withCuda = await cu.status();
  assert.deepEqual([withCuda.cudaDownloaded, withCuda.cuda, withCuda.torch], [true, true, true]);
  const own = await create({ scriptPath: script, overlayDir: overlay, bundledPython: real, getOverride: () => 'python3', env: {} }).status();
  assert.equal(own.cudaDownloaded, false); // a Python the person chose is left alone
  assert.equal(cu.cudaCommand().includes('--index-url https://download.pytorch.org/whl/cu121'), true);
  assert.ok(cu.cudaCommand().includes('torch==2.5.1+cu121'));
  assert.deepEqual(cu.removeCuda(), { removed: true });
  assert.equal(fs.existsSync(overlay), false);

  // The download: right pip command, only for the Python inside Atlas, cleaned up when it fails or the card cannot use it.
  const ran = [];
  const pip = (code) => (cmd, args, opts) => { ran.push({ cmd, args, env: opts.env }); const { spawn: sp } = require('node:child_process'); return sp(process.execPath, ['-e', `process.exit(${code})`], { stdio: ['ignore', 'pipe', 'pipe'] }); };
  const failing = create({ scriptPath: script, overlayDir: overlay, bundledPython: real, spawn: pip(1), env: {} });
  await assert.rejects(failing.installCuda([real]), /The download failed/);
  assert.equal(fs.existsSync(overlay), false);
  const a = ran[0].args;
  assert.deepEqual(a.slice(0, 3), ['-m', 'pip', 'install']);
  assert.equal(a[a.indexOf('--target') + 1], overlay);
  assert.ok(a.includes('torch==2.5.1+cu121') && a.includes('https://download.pytorch.org/whl/cu121'));
  assert.equal(ran[0].env.PYTHONNOUSERSITE, '1');
  await assert.rejects(create({ scriptPath: script, overlayDir: overlay, bundledPython: real, env: {} }).installCuda(['python3']), /Python inside Atlas/);
  await assert.rejects(create({ scriptPath: script, env: {} }).installCuda([real]), /no place/);
  // Downloaded but the card cannot use it (status says no CUDA): removed, with a reason.
  const useless = create({ scriptPath: script, overlayDir: overlay, bundledPython: real, env: {}, spawn: (cmd, args, opts) => { if (args.includes('install')) { fs.mkdirSync(path.join(overlay, 'torch'), { recursive: true }); fs.writeFileSync(path.join(overlay, 'torch', '__init__.py'), 'class cuda:\n    is_available = staticmethod(lambda: False)\n'); return require('node:child_process').spawn(process.execPath, ['-e', 'process.exit(0)'], { stdio: ['ignore', 'pipe', 'pipe'] }); } return require('node:child_process').spawn(cmd, args, opts); } });
  await assert.rejects(useless.installCuda([real]), /cannot use the graphics card/);
  assert.equal(fs.existsSync(overlay), false);

  console.log('AIRLLM TEST PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
