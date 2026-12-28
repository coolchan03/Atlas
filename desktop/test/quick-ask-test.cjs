'use strict';
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { create, normalizeQuickAskSettings } = require('../lib/quickAsk.cjs');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-quick-ask-'));
const registered = new Map();
const windows = [];
let opened = null;
class FakeWindow {
  constructor(opts) { this.opts = opts; this.destroyed = false; this.handlers = {}; this.webContents = { on: (t, cb) => { this.handlers[`wc:${t}`] = cb; } }; windows.push(this); }
  loadURL(url) { this.url = url; }
  once(t, cb) { this.handlers[t] = cb; }
  on(t, cb) { this.handlers[t] = cb; }
  show() { this.shown = true; }
  focus() { this.focused = true; }
  hide() { this.shown = false; }
  isDestroyed() { return this.destroyed; }
  destroy() { this.destroyed = true; }
}
const globalShortcut = {
  register: (accel, cb) => { if (accel === 'Taken') return false; registered.set(accel, cb); return true; },
  unregister: (accel) => registered.delete(accel),
};
const quick = create({
  app: { getPath: () => dir }, BrowserWindow: FakeWindow, globalShortcut,
  preload: '/preload.cjs', url: 'app://atlas/quick-ask.html', icon: '/icon.png',
  onOpenInWorkspace: (text) => { opened = text; },
});
assert.equal(normalizeQuickAskSettings({ width: 1, height: 9999 }).width, 320);
assert.equal(normalizeQuickAskSettings({ width: 1, height: 9999 }).height, 720);
assert.deepEqual(quick.init(), { ok: true, enabled: false, shortcut: 'CommandOrControl+Shift+Space' });
const on = quick.configure({ enabled: true, shortcut: 'CommandOrControl+Shift+Space', width: 500, height: 300 });
assert.equal(on.ok, true);
assert.equal(registered.size, 1);
registered.get('CommandOrControl+Shift+Space')();
assert.equal(windows.length, 1);
assert.equal(windows[0].opts.width, 500);
assert.equal(windows[0].opts.resizable, true);
assert.equal(windows[0].opts.alwaysOnTop, true);
assert.equal(windows[0].url, 'app://atlas/quick-ask.html');
let prevented = false;
windows[0].handlers['wc:before-input-event']({ preventDefault: () => { prevented = true; } }, { type: 'keyDown', key: 'Escape' });
assert.equal(prevented, true);
assert.equal(windows[0].shown, false);
assert.equal(quick.openInWorkspace('  result text  '), true);
assert.equal(opened, 'result text');
const taken = quick.configure({ enabled: true, shortcut: 'Taken' });
assert.equal(taken.ok, false);
assert.equal(quick.getSettings().enabled, false);
assert.equal(registered.size, 0);
quick.dispose();
assert.equal(windows[0].destroyed, true);
fs.rmSync(dir, { recursive: true, force: true });
console.log('quick-ask host test passed');
