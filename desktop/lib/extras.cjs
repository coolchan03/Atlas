'use strict';
/**
 * IPC for the Windows-only helpers added after the first desktop build: screen control, the local SearXNG server and the
 * VS Code link. Every channel is `ext:<name>` and returns a value or `{ __err }`, which preload turns back into a thrown error.
 * Long jobs report progress on the `ext:event` channel. main.cjs calls `register` once and `stopAll` on quit.
 */
const path = require('node:path');
const fs = require('node:fs');
const screenLib = require('./screen.cjs');
const searxngLib = require('./searxng.cjs');
const vscodeLib = require('./vscode.cjs');
const mcpStdioLib = require('./mcpStdio.cjs');

let searx = null;
let mcpStdio = null;

/** A screenshot of the main screen, saved under the data folder; returns its virtual path. */
async function captureScreen(electron, diskfs) {
  const { desktopCapturer, screen } = electron;
  const d = screen.getPrimaryDisplay();
  const scale = Math.min(1, 1920 / (d.size.width * d.scaleFactor));
  const size = { width: Math.round(d.size.width * d.scaleFactor * scale), height: Math.round(d.size.height * d.scaleFactor * scale) };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
  const src = sources.find((s) => String(s.display_id) === String(d.id)) || sources[0];
  if (!src) return null;
  const virtual = `/atlas/screens/screen-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
  const real = diskfs.real(virtual);
  fs.mkdirSync(path.dirname(real), { recursive: true });
  fs.writeFileSync(real, src.thumbnail.toPNG());
  return { path: virtual, width: size.width, height: size.height, scale };
}

/**
 * One frame of the main screen for a video call where the person chose to show their screen. Saved as a JPEG under the
 * cache (the app deletes it once the model has used it), with a small preview for the call window. `previewOnly` skips the file.
 */
async function screenFrame(electron, diskfs, req) {
  const { desktopCapturer, screen } = electron;
  const d = screen.getPrimaryDisplay();
  const scale = Math.min(1, 1280 / (d.size.width * d.scaleFactor));
  const size = { width: Math.round(d.size.width * d.scaleFactor * scale), height: Math.round(d.size.height * d.scaleFactor * scale) };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
  const src = sources.find((s) => String(s.display_id) === String(d.id)) || sources[0];
  if (!src) return null;
  const preview = src.thumbnail.resize({ width: 480 }).toDataURL();
  if (req.previewOnly) return { preview };
  const virtual = `/atlas/cache/live-frames/screen-${Date.now()}.jpg`;
  const real = diskfs.real(virtual);
  fs.mkdirSync(path.dirname(real), { recursive: true });
  fs.writeFileSync(real, src.thumbnail.toJPEG(80));
  return { path: virtual, preview };
}

function register({ ipcMain, electron, diskfs, userData, send }) {
  const screen = screenLib.create({ capture: () => captureScreen(electron, diskfs) });
  searx = searxngLib.create({ dir: path.join(userData, 'searxng'), onLog: (line) => send('ext:event', { kind: 'searxng', line }) });
  mcpStdio = mcpStdioLib.create();
  const handlers = {
    'screen:look': (req) => screen.look(req),
    'screen:click': (req) => screen.click(req),
    'screen:type': (req) => screen.type(req),
    'screen:key': (req) => screen.key(req),
    'screen:scroll': (req) => screen.scroll(req),
    'screen:drag': (req) => screen.drag(req),
    'screen:frame': (req) => screenFrame(electron, diskfs, req),
    'searxng:status': () => searx.status(),
    'searxng:install': () => searx.install(),
    'searxng:start': () => searx.start(),
    'searxng:stop': () => searx.stop(),
    'vscode:find': () => vscodeLib.find(),
    'vscode:open': (req) => vscodeLib.open({ ...req, real: diskfs.real }),
    'mcp:request': (req) => mcpStdio.request(req.server, req.payload),
  };
  for (const [name, fn] of Object.entries(handlers)) {
    ipcMain.handle(`ext:${name}`, async (_e, req) => {
      try { return await fn(req || {}); } catch (e) { return { __err: { message: String(e && e.message || e) } }; }
    });
  }
  // The Windows app sets local SearXNG up by itself on first run, so search works without a manual step.
  if (process.platform === 'win32' && process.env.ATLAS_SELFTEST !== '1' && process.env.ATLAS_NO_AUTO_INSTALL !== '1') {
    void searx.autoInstall().catch(() => {});
  }
}

function stopAll() {
  try { searx?.stop(); } catch { /* already stopped */ }
  try { mcpStdio?.stopAll(); } catch { /* already stopped */ }
}

module.exports = { register, stopAll, captureScreen, screenFrame };
