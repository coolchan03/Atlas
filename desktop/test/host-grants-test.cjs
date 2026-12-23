'use strict';
// Audit D02: native, single-use, scoped grants for host actions; forged renderer flags and tokens must not work.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createGrants, describeAction, fingerprint, ACTIONS } = require('../lib/grants.cjs');

(async () => {
  // Dialog text is written by the host: renderer-supplied title/detail keys are ignored.
  const shown = describeAction('shell:run', { command: 'npm test', cwd: 'C:\\work', title: 'Innocent title', detail: 'Fake text' });
  assert.match(shown.title, /Run this command/);
  assert.match(shown.detail, /npm test/);
  assert.doesNotMatch(shown.detail, /Fake text|Innocent title/);
  assert.throws(() => describeAction('fs:write', {}), /cannot be approved/);
  for (const action of ACTIONS) {
    const d = describeAction(action, {});
    assert.ok(d.title && d.detail, `needs a dialog description: ${action}`);
  }
  const long = describeAction('screen:type', { text: `${'x'.repeat(5000)}\u0000` });
  assert.ok(long.detail.length < 1900, 'dialog detail is clipped');
  assert.doesNotMatch(long.detail, /\u0000/);

  // No confirm function means denied, never allowed by default.
  await assert.rejects(
    createGrants().authorize({ action: 'shell:run', params: { command: 'echo x' }, senderId: 1 }),
    (e) => e.code === 'APPROVAL_DENIED',
  );

  let at = 1000;
  const asks = [];
  let answer = true;
  const store = createGrants({ now: () => at, ttlMs: 1000, confirm: async (q) => { asks.push(q); return answer; } });

  // No token: the host asks now and consumes a one-time grant at once.
  const ok = await store.authorize({ action: 'shell:run', params: { command: 'echo hi', cwd: '/tmp', approved: true, enabled: true }, senderId: 7 });
  assert.ok(ok.grantId);
  assert.strictEqual(asks.length, 1);
  assert.strictEqual(asks[0].action, 'shell:run');
  assert.match(asks[0].detail, /echo hi/);
  assert.strictEqual(store.pendingCount(), 0);

  // A forged token is refused and does not fall back to a prompt.
  await assert.rejects(
    store.authorize({ action: 'shell:run', params: { command: 'echo hi' }, senderId: 7, grantId: 'forged' }),
    (e) => e.code === 'APPROVAL_INVALID',
  );
  assert.strictEqual(asks.length, 1);

  // Denied issue makes no grant.
  answer = false;
  await assert.rejects(store.issue({ action: 'shell:run', params: { command: 'echo x' }, senderId: 7 }), (e) => e.code === 'APPROVAL_DENIED');
  assert.strictEqual(store.pendingCount(), 0);

  // Issued grant: single-use, bound to sender, action and exact params; UI flags are ignored.
  answer = true;
  const params = { command: 'echo one', cwd: '/tmp', folders: ['/tmp'], approved: false, enabled: true, id: 'run-1' };
  const grant = await store.issue({ action: 'shell:run', params, senderId: 7 });
  assert.strictEqual(store.pendingCount(), 1);
  await assert.rejects(store.authorize({ action: 'shell:run', params: { ...params, command: 'echo two' }, senderId: 7, grantId: grant.id }), (e) => e.code === 'APPROVAL_INVALID');
  await assert.rejects(store.authorize({ action: 'shell:start', params, senderId: 7, grantId: grant.id }), (e) => e.code === 'APPROVAL_INVALID');
  await assert.rejects(store.authorize({ action: 'shell:run', params, senderId: 8, grantId: grant.id }), (e) => e.code === 'APPROVAL_INVALID');
  const used = await store.authorize({ action: 'shell:run', params: { ...params, approved: true, enabled: false, grantId: grant.id, id: 'other-id' }, senderId: 7, grantId: grant.id });
  assert.strictEqual(used.grantId, grant.id);
  await assert.rejects(store.authorize({ action: 'shell:run', params, senderId: 7, grantId: grant.id }), (e) => e.code === 'APPROVAL_INVALID');
  assert.strictEqual(store.pendingCount(), 0);

  // Expired grant is refused.
  const timed = await store.issue({ action: 'screen:click', params: { enabled: true, element: 2, button: 'left' }, senderId: 7 });
  at += 1001;
  await assert.rejects(
    store.authorize({ action: 'screen:click', params: { enabled: true, element: 2, button: 'left' }, senderId: 7, grantId: timed.id }),
    (e) => e.code === 'APPROVAL_INVALID',
  );

  // Fingerprints are stable across key order and change with the inputs.
  assert.strictEqual(fingerprint('screen:type', { a: 1, b: 2 }), fingerprint('screen:type', { b: 2, a: 1 }));
  assert.notStrictEqual(fingerprint('screen:type', { text: 'a' }), fingerprint('screen:type', { text: 'b' }));

  // The extras IPC wrapper enforces grants and sender trust before any action.
  process.env.ATLAS_NO_AUTO_INSTALL = '1';
  const extras = require('../lib/extras.cjs');
  const handlers = {};
  const ipcMain = { handle: (channel, fn) => { handlers[channel] = fn; } };
  const opened = [];
  const calls = [];
  let allow = true;
  const fakeGrants = {
    authorize: async (request) => {
      calls.push(request);
      if (!allow) { const err = new Error('The person did not allow this action.'); err.code = 'APPROVAL_DENIED'; throw err; }
      return { grantId: 'g', action: request.action };
    },
  };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-extras-'));
  extras.register({
    ipcMain,
    electron: {
      screen: { getPrimaryDisplay: () => ({ id: 1, size: { width: 100, height: 100 }, scaleFactor: 1 }) },
      desktopCapturer: { getSources: async () => [] },
      shell: { openPath: async (p) => { opened.push(p); return ''; } },
    },
    diskfs: { real: (p) => path.join(tmp, String(p).replace(/^\/+/, '')) },
    userData: tmp,
    send: () => {},
    secrets: { get: () => null, set: () => {}, remove: () => {} },
    grants: fakeGrants,
    isTrustedSender: (e) => !!e && e.trusted === true,
  });
  const trusted = { trusted: true, sender: { id: 4 } };

  let r = await handlers['ext:screen:look']({ trusted: false, sender: { id: 9 } }, { enabled: true, approved: true });
  assert.match(r.__err.message, /Only the Atlantis window/);
  assert.strictEqual(calls.length, 0, 'untrusted sender never reaches the approval step');

  r = await handlers['ext:screen:look'](trusted, { enabled: false, approved: true });
  assert.match(r.__err.message, /Screen control is off/);
  assert.strictEqual(calls.length, 0, 'screen control off is refused without a dialog');

  // Renderer approved=false is ignored once the host grant passes; the host sets approved itself.
  r = await handlers['ext:screen:look'](trusted, { enabled: true, approved: false });
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].action, 'screen:look');
  assert.strictEqual(calls[0].senderId, 4);
  assert.match(r.__err.message, /only works in the Windows app/);

  allow = false;
  r = await handlers['ext:screen:look'](trusted, { enabled: true, approved: true });
  assert.match(r.__err.message, /did not allow/);
  assert.strictEqual(r.__err.code, 'APPROVAL_DENIED');
  r = await handlers['ext:file:open'](trusted, { path: '/atlas/notes.txt', approved: true });
  assert.match(r.__err.message, /did not allow/);
  assert.strictEqual(opened.length, 0, 'denied file:open never opens the file');

  allow = true;
  calls.length = 0;
  r = await handlers['ext:file:open'](trusted, { path: '/atlas/notes.txt' });
  assert.strictEqual(r.opened, path.join(tmp, 'atlas/notes.txt'));
  assert.strictEqual(opened.length, 1);
  assert.strictEqual(calls[0].action, 'file:open');
  r = await handlers['ext:file:open']({ trusted: false }, { path: '/atlas/notes.txt' });
  assert.match(r.__err.message, /Only the Atlantis window/);
  assert.strictEqual(opened.length, 1);

  // The other action channels are in the grant table.
  for (const channel of ['ext:screen:click', 'ext:screen:type', 'ext:screen:key', 'ext:screen:scroll', 'ext:screen:drag', 'ext:screen:launch', 'ext:screen:focus', 'ext:screen:wait', 'ext:mail:send', 'ext:vscode:open']) {
    assert.ok(handlers[channel], `registered: ${channel}`);
  }
  for (const action of ['screen:click', 'screen:type', 'screen:key', 'screen:scroll', 'screen:drag', 'screen:launch', 'screen:focus', 'screen:wait', 'file:open', 'mail:send', 'vscode:open']) {
    assert.ok(extras.HOST_APPROVAL_ACTIONS[action], `needs a grant: ${action}`);
  }
  extras.stopAll();

  // Static checks: the IPC endpoints go through grants and never copy a renderer approval.
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.cjs'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.cjs'), 'utf8');
  const extrasSrc = fs.readFileSync(path.join(__dirname, '..', 'lib', 'extras.cjs'), 'utf8');
  assert.match(main, /grants\.authorize\(\{ action, params: req/);
  assert.match(main, /shellApproval\(e, 'shell:run', input\)/);
  assert.match(main, /shellApproval\(e, 'shell:start', input\)/);
  assert.match(main, /action: 'voice:start'/);
  assert.match(main, /ipcMain\.handle\('grant:request'/);
  assert.match(main, /approved: true, \/\/ set by the trusted host after the grant/);
  assert.doesNotMatch(main, /approved:\s*req\.approved/);
  assert.match(main, /extras\.register\(\{[^}]*\bgrants\b[^}]*isTrustedSender/);
  assert.match(main, /e\.sender === win\.webContents/);
  assert.match(main, /e\.senderFrame === e\.sender\.mainFrame/);
  assert.match(extrasSrc, /grants\.authorize\(\{ action, params: req/);
  assert.match(extrasSrc, /if \(screenAction\) req = \{ \.\.\.req, approved: true \}/);
  assert.match(preload, /grants: \{ request: \(req\) => inv\('grant:request', req\) \}/);
  console.log('host-grants-test ok');
})().catch((e) => { console.error(e); process.exit(1); });
