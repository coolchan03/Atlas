'use strict';
// In-app updates for the installed Windows app: reports an update only when the feed offers one, starts the download only
// on the install press, reports progress, and marks the app as updating before quitting into the installer.
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { checkResult, createInstalledUpdater } = require('../lib/appUpdater.cjs');

assert.deepEqual(checkResult({ isUpdateAvailable: false, updateInfo: { version: '0.0.285' } }), { available: false, version: '0.0.285' });
assert.deepEqual(checkResult({ isUpdateAvailable: true, updateInfo: { version: '0.0.286' } }), { available: true, version: '0.0.286' });
assert.deepEqual(checkResult(null), { available: false, version: undefined });

class FakeUpdater extends EventEmitter {
  constructor(result) { super(); this.result = result; this.autoDownload = true; this.downloads = 0; this.quitCalls = []; }
  async checkForUpdates() { return this.result; }
  async downloadUpdate() {
    this.downloads += 1;
    this.emit('download-progress', { percent: 50 });
    return ['update.exe'];
  }
  quitAndInstall(...args) { this.quitCalls.push(args); }
}

(async () => {
  // No update: the card must not offer an install, and pressing install does nothing.
  const none = new FakeUpdater({ isUpdateAvailable: false, updateInfo: { version: '0.0.285' } });
  const noneProgress = [];
  let noneQuit = false;
  const noneUpdater = createInstalledUpdater({ autoUpdater: none, onProgress: (f) => noneProgress.push(f), beforeQuit: () => { noneQuit = true; } });
  assert.deepEqual(await noneUpdater.check(), { available: false, version: '0.0.285' });
  assert.equal(none.autoDownload, false, 'checking must not start a background download');
  assert.equal((await noneUpdater.install()).error.includes('already up to date'), true);
  assert.equal(none.downloads, 0);
  assert.equal(noneQuit, false);

  // Install before checking: refused with a readable message.
  const fresh = createInstalledUpdater({ autoUpdater: new FakeUpdater(null) });
  assert.match((await fresh.install()).error, /already up to date/);

  // Update available: download only on install, progress reaches 95%, flags are set before quitAndInstall(true, true).
  const upd = new FakeUpdater({ isUpdateAvailable: true, updateInfo: { version: '0.0.286' } });
  const progress = [];
  const errors = [];
  const events = [];
  const installed = createInstalledUpdater({
    autoUpdater: upd, onProgress: (f) => progress.push(f), onError: (e) => errors.push(e),
    beforeQuit: () => events.push(`before-quit:downloads=${upd.downloads}`),
  });
  assert.deepEqual(await installed.check(), { available: true, version: '0.0.286' });
  assert.equal(upd.downloads, 0, 'checking alone must not download');
  // Calling check twice must not add a second progress or error listener.
  await installed.check();
  assert.equal(upd.listenerCount('download-progress'), 1);
  const res = await installed.install();
  assert.deepEqual(res, { started: true, restarting: true });
  assert.equal(upd.downloads, 1);
  assert.equal(progress[0], 0.45);
  assert.equal(progress[progress.length - 1], 0.95);
  assert.deepEqual(upd.quitCalls, [[true, true]]);
  assert.deepEqual(events, ['before-quit:downloads=1']);
  // A second install press after the update was handed to the installer is refused.
  assert.match((await installed.install()).error, /already up to date/);

  // A failed download returns the error instead of quitting the app.
  const failing = new FakeUpdater({ isUpdateAvailable: true, updateInfo: { version: '0.0.286' } });
  failing.downloadUpdate = async () => { throw new Error('checksum mismatch'); };
  let failedQuit = false;
  const failUpdater = createInstalledUpdater({ autoUpdater: failing, beforeQuit: () => { failedQuit = true; } });
  await failUpdater.check();
  assert.deepEqual(await failUpdater.install(), { error: 'checksum mismatch' });
  assert.equal(failedQuit, false);
  assert.equal(failing.quitCalls.length, 0);

  // Feed errors are logged through onError.
  const broken = new FakeUpdater({ isUpdateAvailable: true, updateInfo: { version: '0.0.286' } });
  const seen = [];
  const errUpdater = createInstalledUpdater({ autoUpdater: broken, onError: (e) => seen.push(e.message) });
  await errUpdater.check();
  broken.emit('error', new Error('offline'));
  assert.deepEqual(seen, ['offline']);

  console.log('app-updater-test: ok');
})().catch((e) => { console.error(e); process.exitCode = 1; });
