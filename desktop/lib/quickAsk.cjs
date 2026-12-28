'use strict';
/** Windows Quick Ask host: optional global shortcut and a compact, resizable, always-on-top window. */
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_QUICK_ASK = { enabled: false, shortcut: 'CommandOrControl+Shift+Space', width: 420, height: 220, alwaysOnTop: true };
const MIN = { width: 320, height: 160 };
const MAX = { width: 900, height: 720 };

function normalizeQuickAskSettings(input = {}) {
  const raw = input && typeof input === 'object' ? input : {};
  const width = Math.round(Math.max(MIN.width, Math.min(MAX.width, Number(raw.width) || DEFAULT_QUICK_ASK.width)));
  const height = Math.round(Math.max(MIN.height, Math.min(MAX.height, Number(raw.height) || DEFAULT_QUICK_ASK.height)));
  const shortcut = String(raw.shortcut ?? DEFAULT_QUICK_ASK.shortcut).trim() || DEFAULT_QUICK_ASK.shortcut;
  return {
    enabled: raw.enabled === true, shortcut, width, height,
    alwaysOnTop: raw.alwaysOnTop !== false,
  };
}

function create({ app, BrowserWindow, globalShortcut, preload, url, icon, onOpenInWorkspace }) {
  let settings = normalizeQuickAskSettings({});
  let win = null;
  let registered = null;
  let quitting = false;
  let settingsFile = '';
  try { settingsFile = path.join(app.getPath('userData'), 'quick-ask.json'); } catch { /* test without userData */ }
  if (settingsFile) {
    try { settings = normalizeQuickAskSettings(JSON.parse(fs.readFileSync(settingsFile, 'utf8'))); } catch { /* first run */ }
  }

  function saveSettings() {
    if (!settingsFile) return;
    try { fs.mkdirSync(path.dirname(settingsFile), { recursive: true }); fs.writeFileSync(settingsFile, JSON.stringify(settings)); } catch { /* best effort */ }
  }

  function applyShortcut() {
    if (registered) {
      try { globalShortcut.unregister(registered); } catch { /* already gone */ }
      registered = null;
    }
    if (!settings.enabled) return { ok: true, enabled: false, shortcut: settings.shortcut };
    try {
      const ok = globalShortcut.register(settings.shortcut, show);
      if (!ok) return { ok: false, enabled: false, shortcut: settings.shortcut, error: 'That shortcut is already in use. Choose another one.' };
      registered = settings.shortcut;
      return { ok: true, enabled: true, shortcut: settings.shortcut };
    } catch (e) {
      return { ok: false, enabled: false, shortcut: settings.shortcut, error: String(e && e.message || e) };
    }
  }

  function hide() {
    if (win && !win.isDestroyed()) win.hide();
    return true;
  }

  function show() {
    if (win && !win.isDestroyed()) { win.show(); win.focus(); return true; }
    win = new BrowserWindow({
      width: settings.width, height: settings.height, minWidth: MIN.width, minHeight: MIN.height,
      maxWidth: MAX.width, maxHeight: MAX.height, resizable: true, movable: true,
      alwaysOnTop: settings.alwaysOnTop, show: false, title: 'Quick Ask', icon: icon || undefined,
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
    });
    win.loadURL(url);
    win.once('ready-to-show', () => { if (win && !win.isDestroyed()) { win.show(); win.focus(); } });
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') { event.preventDefault(); hide(); }
    });
    win.on('close', (event) => { if (!quitting) { event.preventDefault(); hide(); } });
    win.on('closed', () => { win = null; });
    return true;
  }

  function configure(next) {
    settings = normalizeQuickAskSettings(next);
    saveSettings();
    const result = applyShortcut();
    if (!result.ok) {
      settings = { ...settings, enabled: false };
      saveSettings();
    }
    return { ...result, settings: { ...settings } };
  }

  function openInWorkspace(text) {
    const clean = String(text || '').trim();
    if (!clean) return false;
    hide();
    if (typeof onOpenInWorkspace === 'function') onOpenInWorkspace(clean);
    return true;
  }

  function init() { return applyShortcut(); }

  function dispose() {
    quitting = true;
    if (registered) { try { globalShortcut.unregister(registered); } catch { /* ignore */ } registered = null; }
    if (win && !win.isDestroyed()) win.destroy();
    win = null;
  }

  return { init, configure, show, hide, openInWorkspace, dispose, getSettings: () => ({ ...settings }), getWindow: () => win };
}

module.exports = { create, normalizeQuickAskSettings, DEFAULT_QUICK_ASK, MIN, MAX };
