'use strict';
// node desktop/test/control-actions-test.cjs : the control actions with a stand-in Electron. Runs on any computer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPolicy } = require('../lib/control/policy.cjs');
const { create } = require('../lib/control/actions.cjs');
const { SCRIPTS, escapeForSendKeys, keysToSequence } = require('../lib/control/scripts.cjs');

(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-control-'));
  let clip = 'old clipboard';
  const opened = [];
  const asked = [];
  let answer = 'yes';
  const electron = {
    clipboard: { readText: () => clip, writeText: (t) => { clip = t; } },
    shell: { openExternal: async (u) => { opened.push(u); }, openPath: async (p) => (p.includes('missing') ? 'Failed to open path' : (opened.push(p), '')) },
    screen: { getPrimaryDisplay: () => ({ size: { width: 800, height: 600 }, scaleFactor: 1 }) },
    desktopCapturer: { getSources: async () => [{ thumbnail: { isEmpty: () => false, toPNG: () => Buffer.from('PNGDATA') } }] },
    BrowserWindow: class {},
  };
  const policy = createPolicy({ ask: async (t, d, o) => { asked.push(d); return answer; } });
  const c = create({ electron, policy, dataDir, virtualFor: (p) => `/v${p}`, platform: process.platform === 'win32' ? 'win32' : 'linux' });

  // Off by default.
  let r = await c.call('clipboard.read');
  assert.equal(r.ok, false); assert.match(r.error, /switched off/);

  policy.setEnabled(true);

  // Arguments are checked first; nothing is asked for a bad request.
  r = await c.call('shell.run', {});
  assert.match(r.error, /command is required/); assert.equal(asked.length, 0);

  // Clipboard: reading is a "looking" action, writing asks every time.
  r = await c.call('clipboard.read'); assert.deepEqual(r, { ok: true, result: { text: 'old clipboard' } });
  r = await c.call('clipboard.write', { text: 'new' }); assert.equal(r.ok, true); assert.equal(clip, 'new');

  // A refused action does nothing.
  answer = 'no'; r = await c.call('clipboard.write', { text: 'evil' }); assert.equal(r.ok, false); assert.equal(clip, 'new');
  answer = 'yes';

  // Screen capture writes a picture and returns a path the app can use.
  r = await c.call('screen.capture');
  assert.equal(r.ok, true); assert.equal(r.result.width, 800);
  assert.equal(fs.readFileSync(r.result.path.slice(2), 'utf8'), 'PNGDATA');

  // Open: web addresses and paths only.
  assert.equal((await c.call('open.target', { target: 'https://example.com' })).ok, true);
  assert.equal((await c.call('open.target', { target: '/tmp/some folder' })).ok, true);
  assert.match((await c.call('open.target', { target: 'ms-settings:privacy' })).error, /Only web addresses/);
  assert.match((await c.call('open.target', { target: '/tmp/missing' })).error, /Failed to open/);
  assert.deepEqual(opened, ['https://example.com', '/tmp/some folder']);

  // Shell (not on Windows here: the stand-in uses /bin/sh), with output, exit codes and a time limit.
  if (process.platform !== 'win32') {
    r = await c.call('shell.run', { command: 'echo hello; echo oops 1>&2' });
    assert.deepEqual([r.ok, r.result.stdout, r.result.stderr, r.result.code], [true, 'hello', 'oops', 0]);
    r = await c.call('shell.run', { command: 'exit 3' }); assert.equal(r.result.code, 3);
    r = await c.call('shell.run', { command: 'sleep 5', timeoutMs: 1000 }); assert.match(r.result.stopped, /timed out after 1 seconds/);
    // The stop shortcut kills a running command.
    const running = c.call('shell.run', { command: 'sleep 20' });
    setTimeout(() => policy.halt(), 300);
    r = await running; assert.match(r.result.stopped, /stop shortcut/);
    assert.equal(policy.isEnabled(), false);
    policy.setEnabled(true);
    r = await c.call('shell.run', { command: 'printf "%0.sx" $(seq 1 30000)' });
    assert.ok(r.result.stdout.length < 8200 && /characters left out/.test(r.result.stdout));
  }

  // Mouse and keys are for Windows only; elsewhere they say so.
  if (process.platform !== 'win32') assert.match((await c.call('mouse.click', { x: 1, y: 1 })).error, /Windows app only/);

  // Scripts never contain the AI's text: it travels in the environment.
  for (const [name, s] of Object.entries(SCRIPTS)) assert.ok(!/\$\{|undefined/.test(s) && (s.includes('ATLAS_ARGS') || !s.includes('$a.')), name);
  assert.equal(escapeForSendKeys('a+b (c)\nd'), 'a{+}b {(}c{)}{ENTER}d');
  assert.deepEqual(keysToSequence('ctrl+c'), { sequence: '^c' });
  assert.deepEqual(keysToSequence('ctrl+shift+t'), { sequence: '^+t' });
  assert.deepEqual(keysToSequence('alt+f4'), { sequence: '%{F4}' });
  assert.deepEqual(keysToSequence('enter'), { sequence: '{ENTER}' });
  assert.match(keysToSequence('win+r').error, /Windows key/);

  console.log('CONTROL ACTIONS TEST PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
