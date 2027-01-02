'use strict';
// Audit D02: native, single-use, scoped grants for host actions; forged renderer flags and tokens must not work.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createGrants, describeAction, fingerprint, ACTIONS } = require('../lib/grants.cjs');
const { protectIpc } = require('../lib/ipcGuard.cjs');
const trustedFoldersLib = require('../lib/trustedFolders.cjs');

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
  // A request without a sender can never be bound to a grant.
  await assert.rejects(
    createGrants({ confirm: async () => true }).issue({ action: 'shell:run', params: { command: 'echo x' } }),
    (e) => e.code === 'APPROVAL_UNSUPPORTED',
  );
  assert.match(describeAction('screen:frame', {}).title, /Share your screen/);
  assert.match(describeAction('screen:frame', {}).detail, /2 minutes/);
  assert.match(describeAction('shell:run', { command: 'npm test', cwd: 'C:\\work', folders: ['C:\\work'] }).detail, /AppContainer/);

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

  // A grant issued for one sender/action cannot be replayed by another sender, after expiry, or twice.
  answer = true;
  const replayParams = { element: 1, observationId: 'obs-1' };
  const replayGrant = await store.issue({ action: 'screen:click', params: replayParams, senderId: 7 });
  await assert.rejects(store.authorize({ action: 'screen:click', params: replayParams, senderId: 8, grantId: replayGrant.id }), (e) => e.code === 'APPROVAL_INVALID');
  await assert.rejects(store.authorize({ action: 'screen:type', params: replayParams, senderId: 7, grantId: replayGrant.id }), (e) => e.code === 'APPROVAL_INVALID');
  await store.authorize({ action: 'screen:click', params: replayParams, senderId: 7, grantId: replayGrant.id });
  await assert.rejects(store.authorize({ action: 'screen:click', params: replayParams, senderId: 7, grantId: replayGrant.id }), (e) => e.code === 'APPROVAL_INVALID');
  answer = false;

  // Denied issue makes no grant.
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
  let hostScreenEnabled = true;
  const revoked = [];
  const granted = [];
  fakeGrants.revokeAll = () => { revoked.push(true); };
  extras.register({
    settings: { getScreenControl: () => hostScreenEnabled, setScreenControl: (value) => { hostScreenEnabled = value; } },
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

  // Forged approved/enabled fields from the renderer are refused before any grant or dialog.
  r = await handlers['ext:screen:look'](trusted, { enabled: true, approved: true });
  assert.strictEqual(r.__err.code, 'SCREEN_TRUST_FIELDS_FORBIDDEN');
  assert.strictEqual(calls.length, 0, 'forged screen flags never reach the approval step');
  r = await handlers['ext:screen:click'](trusted, { approved: true, element: 1 });
  assert.strictEqual(r.__err.code, 'SCREEN_TRUST_FIELDS_FORBIDDEN');

  // Trusted host setting off refuses without a prompt, even with a valid sender.
  hostScreenEnabled = false;
  r = await handlers['ext:screen:look'](trusted, {});
  assert.match(r.__err.message, /Screen control is off/);
  assert.strictEqual(calls.length, 0, 'screen control off is refused without a dialog');
  r = await handlers['ext:screen:control:set']({ trusted: false, sender: { id: 9 } }, { enabled: true });
  assert.match(r.__err.message, /Only the Atlantis window/);
  assert.strictEqual(hostScreenEnabled, false, 'untrusted sender cannot turn screen control on');
  r = await handlers['ext:screen:control:set'](trusted, { enabled: true });
  assert.strictEqual(r.enabled, true);
  r = await handlers['ext:screen:control:status'](trusted, {});
  assert.strictEqual(r.enabled, true);
  hostScreenEnabled = true;

  // Read-only screen actions run for the trusted window while screen control is on, without a grant prompt each time.
  calls.length = 0;
  r = await handlers['ext:screen:look'](trusted, {});
  assert.strictEqual(calls.length, 0, 'a look does not ask for a host grant while screen control is on');
  // The look reaches the screen layer, never the approval step: on a Windows host it returns a look; elsewhere it
  // fails with the plain "Windows app only" error. Either way there is no approval denial or grant request.
  if (process.platform === 'win32') {
    assert.ok(r && !r.__err && typeof r.observationId === 'string', 'a Windows look returns the screen look');
  } else {
    assert.strictEqual(r.__err && r.__err.message, 'This only works in the Windows app.');
    assert.strictEqual(r.__err && r.__err.code, undefined);
  }
  allow = false;
  r = await handlers['ext:screen:wait'](trusted, { seconds: 0 });
  assert.deepStrictEqual(r, { seconds: 0 }, 'a wait runs without a host grant');
  assert.strictEqual(calls.length, 0);
  r = await handlers['ext:screen:look'](trusted, {});
  if (process.platform === 'win32') assert.ok(r && !r.__err && typeof r.observationId === 'string');
  else assert.strictEqual(r.__err && r.__err.message, 'This only works in the Windows app.', 'a look still reaches the screen layer even when later action grants would be denied');
  assert.strictEqual(calls.length, 0);
  r = await handlers['ext:file:open'](trusted, { path: '/atlas/notes.txt', approved: true });
  assert.match(r.__err.message, /did not allow/);
  assert.strictEqual(opened.length, 0, 'denied file:open never opens the file');

  // Screen frames for a video call need a native approval first; one approval opens a bounded 2-minute session for
  // that sender, and an untrusted sender never reaches the frame capture.
  allow = true;
  calls.length = 0;
  r = await handlers['ext:screen:frame']({ trusted: false, sender: { id: 9 } }, { previewOnly: true });
  assert.match(r.__err.message, /Only the Atlantis window/);
  assert.strictEqual(calls.length, 0, 'untrusted sender cannot capture screen frames');
  r = await handlers['ext:screen:frame'](trusted, { previewOnly: true });
  assert.strictEqual(calls.length, 1, 'first screen frame asks for approval');
  assert.strictEqual(calls[0].action, 'screen:frame');
  assert.strictEqual(calls[0].senderId, 4);
  r = await handlers['ext:screen:frame'](trusted, { previewOnly: false });
  assert.strictEqual(calls.length, 1, 'a second frame in the same session reuses the approval');
  allow = false;
  r = await handlers['ext:screen:frame'](trusted, { previewOnly: true });
  assert.strictEqual(calls.length, 1, 'session still active even if later grants would be denied');
  allow = true;

  // Disabling screen control mid-run clears pending grants and refuses the next action.
  allow = true;
  hostScreenEnabled = true;
  const beforeDisable = calls.length;
  r = await handlers['ext:screen:control:set'](trusted, { enabled: false });
  assert.strictEqual(r.enabled, false);
  assert.ok(revoked.length >= 1, 'disabling screen control revokes pending grants');
  r = await handlers['ext:screen:look'](trusted, {});
  assert.match(r.__err.message, /Screen control is off/);
  assert.strictEqual(calls.length, beforeDisable, 'a disabled screen switch never prompts for approval');
  await handlers['ext:screen:control:set'](trusted, { enabled: true });
  hostScreenEnabled = true;

  allow = true;
  calls.length = 0;
  r = await handlers['ext:file:open'](trusted, { path: '/atlas/notes.txt' });
  assert.strictEqual(r.opened, path.join(tmp, 'atlas/notes.txt'));
  assert.strictEqual(opened.length, 1);
  assert.strictEqual(calls[0].action, 'file:open');
  r = await handlers['ext:file:open']({ trusted: false }, { path: '/atlas/notes.txt' });
  assert.match(r.__err.message, /Only the Atlantis window/);
  assert.strictEqual(opened.length, 1);

  // Action channels stay in the grant table; look and wait are read-only screen actions.
  for (const channel of ['ext:screen:look', 'ext:screen:wait', 'ext:screen:click', 'ext:screen:type', 'ext:screen:key', 'ext:screen:scroll', 'ext:screen:drag', 'ext:screen:launch', 'ext:screen:focus', 'ext:mail:send', 'ext:vscode:open']) {
    assert.ok(handlers[channel], `registered: ${channel}`);
  }
  for (const action of ['screen:click', 'screen:type', 'screen:key', 'screen:scroll', 'screen:drag', 'screen:launch', 'screen:focus', 'screen:frame', 'file:open', 'mail:send', 'vscode:open']) {
    assert.ok(extras.HOST_APPROVAL_ACTIONS[action], `needs a grant: ${action}`);
  }
  assert.strictEqual(extras.HOST_APPROVAL_ACTIONS['screen:look'], undefined);
  assert.strictEqual(extras.HOST_APPROVAL_ACTIONS['screen:wait'], undefined);
  assert.ok(extras.SCREEN_READ_ACTIONS.has('screen:look') && extras.SCREEN_READ_ACTIONS.has('screen:wait'));
  extras.stopAll();

  // Every IPC channel registered in main is wrapped: an untrusted sender cannot invoke or send to any of them.
  const rawHandlers = new Map();
  const rawListeners = new Map();
  const fakeIpc = {
    handle: (channel, fn) => rawHandlers.set(channel, fn),
    on: (channel, fn) => rawListeners.set(channel, fn),
  };
  protectIpc(fakeIpc, (event) => !!event && event.trusted === true);
  protectIpc(fakeIpc, (event) => !!event && event.trusted === true); // repeated call does not wrap twice
  let ran = 0;
  fakeIpc.handle('secret:read', (_e, value) => { ran += 1; return value; });
  fakeIpc.on('secret:event', () => { ran += 10; });
  assert.throws(() => rawHandlers.get('secret:read')({ trusted: false }, 'x'), /Only the Atlantis window/);
  assert.strictEqual(ran, 0, 'untrusted invoke never runs the handler');
  assert.strictEqual(rawHandlers.get('secret:read')({ trusted: true }, 'ok'), 'ok');
  assert.strictEqual(ran, 1);
  rawListeners.get('secret:event')({ trusted: false });
  assert.strictEqual(ran, 1, 'untrusted event is ignored');
  rawListeners.get('secret:event')({ trusted: true });
  assert.strictEqual(ran, 11);

  // Native-dialog folders: a path picked in the dialog can be reopened; an arbitrary renderer path is refused.
  const folderTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-trusted-'));
  const picked = path.join(folderTmp, 'picked');
  const other = path.join(folderTmp, 'other');
  fs.mkdirSync(picked);
  fs.mkdirSync(other);
  const folderStore = path.join(folderTmp, 'trusted-folders.json');
  const folders = trustedFoldersLib.create({ storeFile: folderStore, fs, path, platform: process.platform });
  assert.strictEqual(folders.includes(other), false);
  assert.throws(() => folders.remember(path.join(folderTmp, 'missing')), /not found/);
  folders.remember(picked);
  assert.strictEqual(folders.includes(picked), true);
  assert.strictEqual(folders.includes(other), false, 'a renderer path that was never picked is refused');
  // Reloading from disk keeps the pick; a symlink swapped to another folder does not reuse the grant.
  const reloaded = trustedFoldersLib.create({ storeFile: folderStore, fs, path, platform: process.platform });
  assert.strictEqual(reloaded.includes(picked), true);
  const link = path.join(folderTmp, 'link');
  try {
    fs.symlinkSync(picked, link, 'dir');
    assert.strictEqual(reloaded.includes(link), true, 'a symlink to the picked folder resolves to the picked real path');
    fs.unlinkSync(link);
    fs.symlinkSync(other, link, 'dir');
    assert.strictEqual(reloaded.includes(link), false, 'a swapped symlink cannot reuse the pick');
  } catch { /* symlink creation may need extra rights on Windows */ }
  fs.rmSync(folderTmp, { recursive: true, force: true });

  // Downloads may be opened without a dialog, in its real or virtual drive form; every other folder still needs a pick.
  const userFolders = require('../lib/userFolders.cjs');
  assert.strictEqual(userFolders.isDownloadsFolder('/C:/Users/Sam/Downloads', 'C:\\Users\\Sam\\Downloads', 'win32'), true);
  assert.strictEqual(userFolders.isDownloadsFolder('c:\\users\\sam\\downloads\\', 'C:\\Users\\Sam\\Downloads', 'win32'), true);
  assert.strictEqual(userFolders.isDownloadsFolder('C:\\Users\\Sam\\Downloads\\sub', 'C:\\Users\\Sam\\Downloads', 'win32'), false);
  assert.strictEqual(userFolders.isDownloadsFolder('C:\\Users\\Sam\\Documents', 'C:\\Users\\Sam\\Downloads', 'win32'), false);
  assert.strictEqual(userFolders.isDownloadsFolder('C:\\Users\\Sam\\Downloads\\..\\Secret', 'C:\\Users\\Sam\\Downloads', 'win32'), false);
  assert.strictEqual(userFolders.isDownloadsFolder('/home/sam/Downloads', '/home/sam/Downloads', 'linux'), true);
  assert.strictEqual(userFolders.toRealPath('/C:/Users/Sam/Downloads', 'win32'), 'C:\\Users\\Sam\\Downloads');

  // Static checks: the IPC endpoints go through grants and never copy a renderer approval.
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.cjs'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.cjs'), 'utf8');
  const extrasSrc = fs.readFileSync(path.join(__dirname, '..', 'lib', 'extras.cjs'), 'utf8');
  assert.match(main, /protectIpc\(ipcMain, isTrustedSender\)/);
  assert.match(main, /trustedFolders\.remember\(diskfs\.allowFolder/);
  assert.match(main, /const realDir = userFolders\.toRealPath\(dir\);[\s\S]{0,300}trustedFolders\.includes\(realDir\)/);
  assert.match(main, /userFolders\.isDownloadsFolder\(realDir, app\.getPath\('downloads'\)\)/);
  assert.match(main, /diskfs\.allowFolder\(realDir\)/);
  assert.match(main, /trustedFolders\.remember\(folder\)/);
  assert.match(main, /const pickedDb = \(file\) =>/);
  assert.match(main, /rendererSecretKey = \(k\) =>/);
  assert.match(main, /path\.basename\(String\(fileName/);
  assert.match(main, /const refusal = shellRun\.refusalFor\(req, process\.platform\)/);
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
  assert.match(extrasSrc, /req = screenLib\.hostRequest\(req\)/);
  assert.match(extrasSrc, /SCREEN_TRUST_FIELDS_FORBIDDEN/);
  assert.match(extrasSrc, /screen:control:set/);
  assert.doesNotMatch(extrasSrc, /approved: true \}/);
  assert.match(preload, /grants: \{ request: \(req\) => inv\('grant:request', req\) \}/);
  console.log('host-grants-test ok');
})().catch((e) => { console.error(e); process.exit(1); });
