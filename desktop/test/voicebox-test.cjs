'use strict';
// Voice lab sidecar: starts a fake server, reaches it only through allowed routes, stops it, and sets the server up
// from downloads with stand-ins for PowerShell, downloads and processes.
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');
const vb = require('../lib/voicebox.cjs');

(async () => {
  assert.strictEqual(vb.allowed('GET', '/health'), true);
  assert.strictEqual(vb.allowed('GET', '/profiles/abc-1/samples'), true);
  assert.strictEqual(vb.allowed('DELETE', '/profiles/abc-1'), true);
  assert.strictEqual(vb.allowed('GET', '/admin/shutdown'), false);
  assert.strictEqual(vb.allowed('GET', '/profiles/../secrets'), false);
  assert.strictEqual(vb.allowed('POST', '/health'), false);
  await assert.rejects(vb.request({ path: '/health' }), /not running/);
  await assert.rejects(vb.start({ command: '' }), /Choose the voicebox/);
  await assert.rejects(vb.start({ command: path.join(__dirname, 'no-such-server.exe') }), /was not found/);
  const info = await vb.start({ command: process.execPath, args: [path.join(__dirname, 'fake-voicebox.cjs')] });
  assert.ok(info.port > 0 && vb.running());
  assert.deepStrictEqual((await vb.request({ path: '/profiles' })).json, [{ id: 'p1', name: 'Test' }]);
  const audio = await vb.request({ path: '/audio/g1' });
  assert.strictEqual(Buffer.from(audio.base64, 'base64').toString(), 'RIFF');
  const up = await vb.request({ method: 'POST', path: '/profiles/p1/samples', upload: { filename: 'me.wav', base64: Buffer.from('RIFFdata').toString('base64'), fields: { reference_text: 'hello there' } } });
  assert.strictEqual(up.json.type, 'multipart/form-data');
  assert.match(up.json.text, /name="reference_text"\r\n\r\nhello there/);
  assert.match(up.json.text, /filename="me\.wav"/);
  assert.match(up.json.text, /RIFFdata/);
  await assert.rejects(vb.request({ method: 'POST', path: '/profiles', upload: { base64: 'AA==' } }), /only be uploaded as a voice sample/);
  assert.strictEqual(vb.allowed('POST', '/generate/stream'), true);
  await assert.rejects(vb.request({ path: '/admin/shutdown' }), /not allowed/);
  vb.stop();
  assert.strictEqual(vb.running(), false);
  await assert.rejects(vb.start({ command: process.execPath, args: ['-e', 'process.exit(1)'] }), /stopped while starting|did not start/);

  // Set up into the app data folder with stand-ins: uv creates the venv, both zips are downloaded and expanded once, pip runs.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-'));
  const files = new Set();
  const calls = [];
  const fakePs = async (_s, input) => {
    if (input.zip.endsWith('uv.zip')) files.add(path.join(input.dest, 'uv.exe'));
    else files.add(path.join(input.dest, 'voicebox-main'));
    return { code: 0, out: '{"ok":true}' };
  };
  const fakeSpawn = (cmd, args) => {
    calls.push([path.basename(cmd), ...args]);
    if (args.includes('backend.main')) {
      // The installed server is the real fake server on the port picked by voicebox.
      return spawn(process.execPath, [path.join(__dirname, 'fake-voicebox.cjs'), ...args.slice(args.indexOf('--host'))]);
    }
    const p = new EventEmitter(); p.stdout = new EventEmitter(); p.stderr = new EventEmitter(); p.kill = () => {};
    if (args[0] === 'venv') files.add(path.join(args[1], 'Scripts', 'python.exe'));
    setImmediate(() => p.emit('close', 0));
    return p;
  };
  const fetchFn = async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(4) });
  const inst = vb.create({ dir, spawnFn: fakeSpawn, fetchFn, ps: fakePs, exists: (p) => files.has(p) || fs.existsSync(p) });
  assert.strictEqual(inst.status().installed, false);
  await assert.rejects(inst.start(), /not set up/);
  const st = await inst.install();
  assert.strictEqual(st.installed, true);
  assert.deepStrictEqual(calls.map((c) => c[1]), ['venv', 'pip']);
  assert.ok(fs.existsSync(path.join(dir, 'installed.json')));
  const up2 = await inst.start({ dataDir: path.join(dir, 'voice-data') });
  assert.ok(up2.port > 0 && inst.running());
  assert.deepStrictEqual((await inst.request({ path: '/profiles' })).json, [{ id: 'p1', name: 'Test' }]);
  inst.stop();
  assert.strictEqual(inst.running(), false);

  // A venv made on another drive letter is noticed; one that still points home is left alone.
  const L = vb.layout('E:\\Atlas\\AtlasData\\voicebox');
  assert.strictEqual(vb.venvMoved(L, () => 'home = F:\\Atlas\\python\n', () => false), true);
  assert.strictEqual(vb.venvMoved(L, () => 'home = E:\\Atlas\\python\n', () => true), false);
  assert.strictEqual(vb.venvMoved(L, () => { throw new Error('none'); }, () => false), false);

  console.log('voicebox-test ok');
})().catch((e) => { console.error(e); vb.stop(); process.exit(1); });
