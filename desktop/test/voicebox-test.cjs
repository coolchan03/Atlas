'use strict';
// Voice lab sidecar draft: starts a fake server, reaches it only through allowed routes, and stops it.
const assert = require('node:assert');
const path = require('node:path');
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
  console.log('voicebox-test ok');
})().catch((e) => { console.error(e); vb.stop(); process.exit(1); });
