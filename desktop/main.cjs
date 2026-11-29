'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, session, Menu, Notification, powerSaveBlocker, nativeTheme, Tray, nativeImage, globalShortcut, desktopCapturer, screen, clipboard } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const diskfs = require('./lib/diskfs.cjs');
const mounts = require('./lib/mounts.cjs');
const airllmLib = require('./lib/airllm.cjs');
const controlPolicy = require('./lib/control/policy.cjs');
const controlActions = require('./lib/control/actions.cjs');
const llama = require('./lib/llama.cjs');
const sd = require('./lib/sd.cjs');
const nearbyLib = require('./lib/nearby.cjs');
let nearby = null; // created once the secrets store is ready
const secrets = require('./lib/secrets.cjs');
const windowState = require('./lib/windowState.cjs');
const proto = require('./lib/protocol.cjs');

const isDev = !app.isPackaged;
// Multi-threaded WASM, WebGPU and big array buffers: Chromium switches the engine and the web app need.
app.commandLine.appendSwitch('enable-unsafe-webgpu');
app.commandLine.appendSwitch('enable-features', 'SharedArrayBuffer,WebAssemblyBaseline,WebAssemblyLiftoff');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=8192');
if (process.env.ATLAS_NO_SANDBOX) app.commandLine.appendSwitch('no-sandbox');
proto.registerSchemes();

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let win = null;
let tray = null;
let quitting = false;
let busy = false; // the page reports downloads / generation in flight: closing the window then hides it instead of quitting
let toldAboutTray = false;
const launchUrl = process.argv.slice(1).find((a) => /^atlas:\/\//i.test(a)) || null; // an atlas:// link that started the app
let pendingOpen = process.argv.slice(isDev ? 2 : 1).filter((a) => /\.(gguf|txt|md|pdf|json)$/i.test(a) && fs.existsSync(a));

function webDir() {
  const packaged = path.join(process.resourcesPath || '', 'app-web');
  if (fs.existsSync(path.join(packaged, 'index.html'))) return packaged;
  return path.join(__dirname, '..', 'web', 'dist-desktop'); // dev: straight from the web build
}
function llamaDir() {
  if (process.env.ATLAS_LLAMA_DIR) return process.env.ATLAS_LLAMA_DIR; // tests: a stand-in engine
  const packaged = path.join(process.resourcesPath || '', 'llama');
  if (fs.existsSync(packaged)) return packaged;
  return path.join(__dirname, 'resources', 'llama');
}

function sdDir() {
  if (process.env.ATLAS_SD_DIR) return process.env.ATLAS_SD_DIR; // tests: a stand-in engine
  const packaged = path.join(process.resourcesPath || '', 'sd');
  if (fs.existsSync(packaged)) return packaged;
  return path.join(__dirname, 'resources', 'sd');
}

/** A file Windows opened with Atlas (double click on a .gguf): made reachable, then handed to the app as a virtual path. */
function sendOpenFile(p) {
  try { diskfs.allow(p); win?.webContents.send('app:open-file', diskfs.virtualFor(p)); } catch { /* ignore */ }
}

/** An atlas:// link (launcher shortcut, "Open with"): handed to the page, which routes it like the phone's shortcuts. */
function sendOpenUrl(url) {
  if (!/^atlas:\/\//i.test(url)) return;
  if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); win.webContents.send('app:open-url', url); }
}

function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function trayMenu() {
  return Menu.buildFromTemplate([
    { label: 'Open Atlas', click: showWindow },
    { label: 'Let the AI control this PC', type: 'checkbox', checked: policy?.isEnabled() ?? false, click: (item) => void toggleControl(item.checked) },
    { label: 'Stop everything the AI is doing', click: () => { policy?.halt(); control?.closeAll(); refreshControlUi(); } },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
 ]);
}

function createTray() {
  if (tray) return;
  const icon = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip('Atlas');
  tray.setContextMenu(trayMenu());

  tray.on('click', showWindow);
}

function createWindow() {
  const ws = windowState(app.getPath('userData'));
  win = new BrowserWindow({
    ...ws.state,
    minWidth: 360, minHeight: 520,
    show: false,
    backgroundColor: '#0A0A0A',
    title: 'Atlas',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
      backgroundThrottling: false, // generation and audio keep running when the window is hidden
    },
  });
  ws.track(win);
  if (ws.state.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.loadURL('app://atlas/index.html');
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/i.test(url)) void shell.openExternal(url); } });
  win.webContents.on('did-finish-load', () => { for (const p of pendingOpen.splice(0)) sendOpenFile(p); });
  // While a download or a reply is in progress, closing the window keeps Atlas running in the tray so the work finishes.
  win.on('close', (e) => {
    if (quitting || !busy) return;
    e.preventDefault();
    win.hide();
    createTray();
    if (!toldAboutTray && Notification.isSupported()) {
      toldAboutTray = true;
      new Notification({ title: 'Atlas is still working', body: 'It keeps running in the tray until the work is done. Quit from the tray icon.' }).show();
    }
  });
  win.on('closed', () => { win = null; });
  if (process.env.ATLAS_SELFTEST) require('./lib/selftest.cjs').run(win, app);
}

function setupSession() {
  const ses = session.defaultSession;
  // The app asks for the microphone (voice), camera (photos), location (maps) and notifications.
  ses.setPermissionRequestHandler((wc, permission, cb) => cb(['media', 'geolocation', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'midi', 'speaker-selection', 'display-capture', 'window-management'].includes(permission)));
  ses.setPermissionCheckHandler((wc, permission) => ['media', 'geolocation', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'midi'].includes(permission));
  ses.webRequest.onHeadersReceived((details, cb) => {
    const h = { ...details.responseHeaders };
    if (details.url.startsWith('app://')) {
      h['Content-Security-Policy'] = [[
        "default-src 'self' app: atlas-file: blob: data:",
        "script-src 'self' 'wasm-unsafe-eval' blob:",
        "worker-src 'self' blob:",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' atlas-file: blob: data: https:",
        "media-src 'self' atlas-file: blob: data: https:",
        "font-src 'self' data: blob:",
        "connect-src 'self' atlas-file: blob: data: http: https: ws: wss:",
        "frame-src 'self' atlas-file: blob:",
      ].join('; ')];
    }
    // The engine child process listens on loopback only; the page may call it whatever its build's CORS rules are.
    if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(details.url)) {
      for (const k of Object.keys(h)) if (/^access-control-allow-(origin|headers|methods)$/i.test(k)) delete h[k];
      h['Access-Control-Allow-Origin'] = ['*'];
      h['Access-Control-Allow-Headers'] = ['*'];
      h['Access-Control-Allow-Methods'] = ['GET, POST, OPTIONS'];
    }
    // Downloads (map files, encyclopedias, models) come from servers that were never meant for web pages and often send no CORS
    // headers. This window only ever runs Atlas's own code, so a response without them is let through for GET / HEAD.
    if (/^https?:/i.test(details.url) && !Object.keys(h).some((k) => /^access-control-allow-origin$/i.test(k))) {
      h['Access-Control-Allow-Origin'] = ['*'];
      h['Access-Control-Allow-Headers'] = ['*'];
      h['Access-Control-Allow-Methods'] = ['GET, HEAD, OPTIONS'];
      h['Access-Control-Expose-Headers'] = ['Content-Length, Content-Range, Accept-Ranges, Content-Type'];
    }
    cb({ responseHeaders: h });
  });
}

function registerIpc() {
  ipcMain.on('app:initial-url', (e) => { e.returnValue = launchUrl; });
  const ops = diskfs.ops;
  for (const name of ['read', 'readRange', 'write', 'append', 'stat', 'exists', 'mkdir', 'readdir', 'unlink', 'move', 'copy', 'hash', 'writerOpen', 'writerWrite', 'writerClose', 'usage']) {
    // Errors travel as data so Electron does not log a stack for every ordinary ENOENT; preload re-throws them.
    ipcMain.handle(`fs:${name}`, async (_e, ...a) => {
      try { return await ops[name](...a); } catch (e) { return { __err: { message: String(e && e.message || e), code: e && e.code } }; }
    });
  }
  ipcMain.handle('dialog:pick', async (_e, req = {}) => {
    const exts = [];
    for (const a of req.accept || []) {
      if (a.startsWith('.')) exts.push(a.slice(1));
      else if (a === 'application/pdf') exts.push('pdf');
      else if (a === 'text/plain') exts.push('txt', 'md');
      else if (a === 'application/json') exts.push('json');
      else if (a === 'application/zip') exts.push('zip');
      else if (a === 'image/*') exts.push('png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp');
      else if (a === 'audio/*') exts.push('mp3', 'wav', 'm4a', 'ogg', 'flac');
      else if (a === 'video/*') exts.push('mp4', 'mov', 'webm', 'mkv');
    }
    const r = await dialog.showOpenDialog(win, {
      properties: [req.directory ? 'openDirectory' : 'openFile', ...(req.multiple ? ['multiSelections'] : [])],
      filters: exts.length ? [{ name: 'Files', extensions: [...new Set(exts)] }, { name: 'All files', extensions: ['*'] }] : undefined,
    });
    if (r.canceled || !r.filePaths.length) return null;
    const out = [];
    for (const p of r.filePaths) {
      diskfs.allow(p);
      let size = 0;
      try { size = fs.statSync(p).size; } catch { /* folder */ }
      out.push({ path: diskfs.virtualFor(p), name: path.basename(p), size, type: null });
    }
    return out;
  });
  ipcMain.handle('dialog:save', async (_e, { path: src, fileName }) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), fileName) });
    if (r.canceled || !r.filePath) return null;
    fs.copyFileSync(diskfs.real(src), r.filePath);
    return diskfs.virtualFor(r.filePath);
  });
  ipcMain.handle('shell:showItem', (_e, p) => { try { shell.showItemInFolder(diskfs.real(p)); } catch { /* ignore */ } });
  ipcMain.handle('shell:openExternal', (_e, url) => { if (/^(https?|mailto|tel):/i.test(url)) return shell.openExternal(url); });
  ipcMain.handle('secrets:get', (_e, k) => secrets.get(k));
  ipcMain.handle('secrets:set', (_e, k, v) => secrets.set(k, v));
  ipcMain.handle('secrets:remove', (_e, k) => secrets.remove(k));
  ipcMain.handle('llama:capabilities', () => llama.capabilities());
  ipcMain.handle('llama:start', (_e, o) => {
    // Model and projector paths come in as virtual paths: resolve them to real files for the engine process.
    const resolved = { ...o, model: diskfs.real(o.model), ...(o.mmproj ? { mmproj: diskfs.real(o.mmproj) } : {}) };
    return llama.start(resolved);
  });
  ipcMain.handle('llama:stop', (_e, id) => llama.stop(id));
  ipcMain.handle('system:info', () => llama.systemInfo());
  ipcMain.handle('models:folder', () => modelsFolderInfo());
  ipcMain.handle('models:choose', () => chooseModelsFolder());
  ipcMain.handle('models:useDrive', () => chooseDrive());
  ipcMain.handle('models:reset', () => applyModelsFolder(null));
  ipcMain.handle('drives:list', () => mounts.listDrives());
  // Image generation (stable-diffusion.cpp). `available` is read synchronously at startup: it decides whether the app offers image models at all.
  ipcMain.on('image:available', (e) => { e.returnValue = sd.available(); });
  ipcMain.handle('image:probe', (_e, api) => sd.probe(api));
  ipcMain.handle('image:status', () => sd.status());
  ipcMain.handle('image:generate', (_e, req) => sd.generate(req));
  ipcMain.handle('image:cancel', () => sd.cancel());
  // Offline device sync with phones and other PCs on the same network (lib/nearby.cjs speaks the Android app's protocol).
  for (const name of ['start', 'stop', 'invitation', 'pair', 'sync', 'respond', 'peers', 'unpair']) {
    ipcMain.handle(`nearby:${name}`, async (_e, ...a) => {
      try { return await nearby[name](...a); } catch (e) { return { __err: { message: String(e && e.message || e), code: 'NEARBY' } }; }
    });
  }
  let blocker = null;
  ipcMain.handle('power:block', (_e, on) => {
    if (on && blocker == null) blocker = powerSaveBlocker.start('prevent-display-sleep');
    else if (!on && blocker != null) { powerSaveBlocker.stop(blocker); blocker = null; }
  });
  ipcMain.handle('notify', (_e, title, body) => { if (Notification.isSupported()) new Notification({ title, body, icon: path.join(__dirname, 'build', 'icon.png') }).show(); });
  ipcMain.handle('app:busy', (_e, on) => {
    busy = !!on;
    if (!busy) {
      win?.setProgressBar(-1);
      if (win && !win.isVisible()) { quitting = true; app.quit(); } // the hidden app finished its work: nothing left to keep alive
    }
  });
  ipcMain.handle('app:progress', (_e, fraction) => win?.setProgressBar(fraction >= 0 && fraction <= 1 ? fraction : -1));
  ipcMain.handle('win:minimize', () => win?.minimize());
  ipcMain.handle('win:maximize', () => (win?.isMaximized() ? win.unmaximize() : win?.maximize()));
  ipcMain.handle('win:close', () => win?.close());
  ipcMain.handle('win:titlebar', () => undefined);
  ipcMain.handle('update:check', async () => checkForUpdates());
  ipcMain.handle('update:install', async () => {
    try {
      const { autoUpdater } = require('electron-updater');
      await autoUpdater.downloadUpdate(); // the download started by the check is shared, not repeated
      autoUpdater.quitAndInstall();
    } catch (e) { return { error: String(e.message || e) }; }
  });
}

async function checkForUpdates() {
  if (isDev) return { available: false };
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = true;
    autoUpdater.on('update-downloaded', (info) => win?.webContents.send('app:update-ready', info.version));
    const r = await autoUpdater.checkForUpdates();
    return { available: !!r?.updateInfo, version: r?.updateInfo?.version };
  } catch (e) { return { available: false, error: String(e.message || e) }; }
}

// ---- Control of this PC (the AI acts on the person's behalf). Off until switched on here; the rules are in lib/control/policy.cjs. ----
let policy = null;
let control = null;
const STOP_KEYS = 'Control+Alt+Shift+X';
const SUMMON_KEYS = 'Control+Alt+Space'; // show or hide Atlas from anywhere

/** A native question: it shows exactly what will happen and cannot be answered by the page. */
async function askPerson(title, detail, { canRemember }) {
  const r = await dialog.showMessageBox(win, {
    type: 'warning', title: 'Atlas', message: title, detail: `${detail}\n\nStop everything at any time with ${STOP_KEYS}.`, noLink: true,
    buttons: canRemember ? ['Allow', 'Allow until I quit Atlas', 'Do not allow'] : ['Allow', 'Do not allow'], defaultId: canRemember ? 2 : 1, cancelId: canRemember ? 2 : 1,
  });
  if (canRemember) return ['yes', 'session', 'no'][r.response];
  return r.response === 0 ? 'yes' : 'no';
}

function setupControl() {
  const logFile = path.join(app.getPath('userData'), 'control-log.txt');
  policy = controlPolicy.createPolicy({ ask: askPerson, log: (line) => { try { fs.appendFileSync(logFile, `${line}\n`); } catch { /* ignore */ } } });
  control = controlActions.create({ electron: { clipboard, shell, screen, desktopCapturer, BrowserWindow, Notification }, policy, dataDir: path.join(diskfs.getRoot(), 'atlas', 'files'), virtualFor: diskfs.virtualFor });
  const stop = () => { policy.halt(); control.closeAll(); refreshControlUi(); new Notification({ title: 'Atlas', body: 'Everything the AI was doing on this PC has been stopped, and control is switched off.' }).show(); };
  try { globalShortcut.register(STOP_KEYS, stop); } catch { /* another app owns the shortcut: the menu switch still works */ }
  try { globalShortcut.register(SUMMON_KEYS, () => { if (win?.isVisible() && win.isFocused()) win.hide(); else showWindow(); }); } catch { /* taken by another app */ }
  ipcMain.handle('control:call', (_e, action, args) => control.call(action, args));
  ipcMain.handle('control:status', () => ({ enabled: policy.isEnabled(), stopKeys: STOP_KEYS }));
  ipcMain.handle('control:log', () => policy.log().slice(-50));
}

function refreshControlUi() { buildMenu(); tray?.setContextMenu(trayMenu()); win?.webContents.send('control:status', { enabled: policy?.isEnabled() ?? false, stopKeys: STOP_KEYS }); }

async function toggleControl(on) {
  if (on) {
    const r = await dialog.showMessageBox(win, {
      type: 'warning', title: 'Atlas', message: 'Let the AI control this PC?', noLink: true, buttons: ['Switch on', 'Cancel'], defaultId: 1, cancelId: 1,
      detail: `The AI will be able to ask to run commands, move the mouse, type, open files and use a browser window. Each action that changes something asks you first and shows exactly what it will do. Looking at the screen or the clipboard can be allowed once for the session.\n\nControl switches off whenever you quit Atlas, and ${STOP_KEYS} stops everything at once.`,
    });
    if (r.response !== 0) return refreshControlUi();
  }
  policy.setEnabled(on);
  refreshControlUi();
}

// ---- AirLLM: models too big for memory, one layer at a time from disk. Optional and experimental; see lib/airllm.cjs. ----
let air = null;
const airllmScript = () => { const packaged = path.join(process.resourcesPath || '', 'airllm', 'airllm_server.py'); return fs.existsSync(packaged) ? packaged : path.join(__dirname, 'airllm', 'airllm_server.py'); };

/** Small settings kept between runs (userData/settings.json). AirLLM is off until the person switches it on. */
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const readSettings = () => { try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; } };
const writeSetting = (key, value) => { try { fs.writeFileSync(settingsFile(), JSON.stringify({ ...readSettings(), [key]: value })); } catch { /* read-only profile: lasts until quit */ } };
const airllmEnabled = () => readSettings().airllmEnabled === true;
const bundledPython = () => process.env.ATLAS_AIRLLM_PYTHON || path.join(process.resourcesPath || '', 'airllm-python', 'python.exe');

function setupAirllm() {
  air = airllmLib.create({ scriptPath: airllmScript(), overlayDir: path.join(app.getPath('userData'), 'airllm-cuda'), bundledPython: bundledPython(), getOverride: () => readSettings().airllmPython || null, onState: (s) => { win?.webContents.send('airllm:state', s); if (['ready', 'stopped'].includes(s.phase)) buildMenu(); } });
  ipcMain.handle('airllm:status', () => air.status());
  ipcMain.handle('airllm:stop', () => air.stop());
}

const AIRLLM_NOTE = 'AirLLM runs a model that is too big for this PC by loading one layer at a time from disk. It is much slower than the normal engine: expect seconds to minutes for each word of a big model, so use it only when a model will not fit any other way. It needs a model in Hugging Face format (not GGUF) and free disk space about the size of the model for its layer files (a flash drive works). The Python and PyTorch it needs come with Atlas. That PyTorch uses the processor; for an NVIDIA graphics card Atlas offers to download the CUDA version (about 2.5 GB) when you enable AirLLM. Its authors do not list Windows as a supported system.';

/** Downloads the CUDA build of PyTorch for an NVIDIA card (about 2.5 GB, about 5 GB on disk) after the person agrees, and says how it went. */
async function downloadCuda(gpu) {
  const st = await air.status();
  if (!st.bundled) { dialog.showMessageBox(win, { type: 'info', message: 'This is for the Python inside Atlas.', detail: 'You chose your own Python. Install the CUDA build of PyTorch into it yourself.' }); return; }
  const r = await dialog.showMessageBox(win, { type: 'question', message: 'Download the CUDA version of PyTorch?', detail: `${gpu ? `Your graphics card: ${gpu.name} (driver ${gpu.driver}).\n\n` : ''}It lets AirLLM use the graphics card, which is much faster than the processor. The download is about 2.5 GB and takes about 5 GB of disk. It is saved in Atlas's data folder and kept until you remove it from the menu.\n\nAtlas would run:\n${air.cudaCommand()}\n\nNothing is downloaded without your yes.`, buttons: ['Download', 'Not now'], defaultId: 1, cancelId: 1, noLink: true });
  if (r.response !== 0) return;
  new Notification({ title: 'Atlas', body: 'Downloading the CUDA version of PyTorch. This can take a while.' }).show();
  win?.setProgressBar(2, { mode: 'indeterminate' });
  try { await air.installCuda(st.python); dialog.showMessageBox(win, { type: 'info', message: 'AirLLM can now use your graphics card.' }); }
  catch (e) { dialog.showErrorBox('Atlas', `The CUDA download did not work: ${e.message}\n\nAirLLM still works on the processor.`); }
  finally { win?.setProgressBar(-1); }
}

/** When AirLLM is switched on and there is an NVIDIA card whose driver is new enough, offers the CUDA download once. */
async function offerCuda() {
  const st = await air.status();
  if (!st.bundled || st.cudaDownloaded || st.cuda) return;
  const gpu = await air.detectGpu();
  if (!gpu) return;
  if (!gpu.cudaReady) { dialog.showMessageBox(win, { type: 'info', message: 'Your NVIDIA driver is too old for the CUDA version of PyTorch.', detail: `${gpu.name}, driver ${gpu.driver}. Update the graphics driver (version 525 or newer), then use Models > Big models with AirLLM > Download CUDA PyTorch. Until then AirLLM uses the processor.` }); return; }
  await downloadCuda(gpu);
}

/** Makes sure Python and AirLLM are there; offers to install AirLLM (showing the exact command). Returns the status, or null when the person stops. */
async function ensureAirllm() {
  let st = await air.status();
  if (!st.python) { await dialog.showMessageBox(win, { type: 'info', message: 'No Python was found for AirLLM.', detail: `${AIRLLM_NOTE}\n\nThis build of Atlas has no Python inside it. Install Python 3.10 or newer from python.org (tick "Add to PATH"), or choose a Python from Models > Big models with AirLLM.` }); return null; }
  if (st.airllm) return st;
  const cmd = air.installCommand(st.python);
  const r = await dialog.showMessageBox(win, { type: 'question', message: 'Install AirLLM?', detail: `It is not installed in your Python (${st.version}).\n\nAtlas would run this command for you:\n${cmd}\n\nIt downloads AirLLM and its requirements (PyTorch is large if you do not have it yet). Nothing is installed without your yes.`, buttons: ['Install', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true });
  if (r.response !== 0) return null;
  try { await air.install(st.python); } catch (e) { dialog.showErrorBox('Atlas', `Installing AirLLM failed: ${e.message}`); return null; }
  st = await air.status();
  return st.airllm ? st : null;
}

/** Asks for the settings, then starts AirLLM; the app lists it under Models when it is ready (loading a big model the first time splits it into layer files, which can take a long while). */
async function startAirllm(model) {
  if (!model || !airllmEnabled()) return;
  const st = await ensureAirllm();
  if (!st) return;
  const c = await dialog.showMessageBox(win, { type: 'question', message: 'Compress the layers?', detail: 'Compression makes each word up to about 3 times faster with a small loss of accuracy. It needs the bitsandbytes package (pip install -U bitsandbytes).', buttons: ['No compression', '4-bit', '8-bit', 'Cancel'], defaultId: 0, cancelId: 3, noLink: true });
  if (c.response === 3) return;
  const w = await dialog.showMessageBox(win, { type: 'question', message: 'Where should the layer files go?', detail: 'AirLLM saves the model again, split by layer. That needs about the size of the model in free space. A flash drive or an external disk works.', buttons: ['The usual place', 'Choose a folder...', 'Cancel'], defaultId: 0, cancelId: 2, noLink: true });
  if (w.response === 2) return;
  let shards;
  if (w.response === 1) { const f = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }); if (f.canceled || !f.filePaths.length) return; shards = f.filePaths[0]; }
  new Notification({ title: 'Atlas', body: 'Loading the big model. The first time can take a long while.' }).show();
  air.start({ python: st.python, model, compression: [undefined, '4bit', '8bit'][c.response], shards })
    .then(() => new Notification({ title: 'Atlas', body: 'AirLLM is ready. Choose it under Models.' }).show())
    .catch((e) => dialog.showErrorBox('Atlas', `AirLLM could not start: ${e.message}`));
}

/** A small window with one text box (Electron has no built-in text prompt). Resolves with the text, or null. */
function askText(title, label) {
  return new Promise((resolve) => {
    const w = new BrowserWindow({ parent: win, modal: true, width: 520, height: 190, resizable: false, minimizable: false, title, autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'promptPreload.cjs'), contextIsolation: true, sandbox: false } });
    const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const html = `<body style="font:14px sans-serif;padding:16px"><p>${esc(label)}</p><input id=t style="width:100%;padding:6px" autofocus><p style="text-align:right"><button id=ok>OK</button> <button id=no>Cancel</button></p><script>const t=document.getElementById('t');ok.onclick=()=>promptDone(t.value);no.onclick=()=>promptDone(null);t.onkeydown=e=>{if(e.key==='Enter')promptDone(t.value)}</script></body>`;
    let answered = false;
    const done = (_e, v) => { if (answered) return; answered = true; ipcMain.removeListener('prompt:done', done); resolve(typeof v === 'string' && v.trim() ? v.trim() : null); w.destroy(); };
    ipcMain.on('prompt:done', done);
    w.on('closed', () => done(null, null));
    void w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  });
}

async function airllmAbout() {
  const st = await air.status();
  const lines = [airllmEnabled() ? 'AirLLM is switched on.' : 'AirLLM is switched off (Models > Big models with AirLLM > Enable AirLLM).', st.python ? `Python ${st.version} (${st.bundled ? 'inside Atlas' : readSettings().airllmPython ? 'the one you chose' : 'found on this PC'}).` : 'No Python was found.', st.airllm ? 'AirLLM is installed.' : 'AirLLM is not installed.', st.torch ? `PyTorch is installed${st.cuda ? ` with CUDA${st.cudaDownloaded ? ' (the downloaded version)' : ''}: AirLLM uses the graphics card` : ': AirLLM uses the processor'}.` : 'PyTorch is not installed.', st.running ? `Running now with ${st.model}.` : 'Not running.'];
  await dialog.showMessageBox(win, { type: 'info', message: 'Big models with AirLLM (experimental)', detail: `${lines.join('\n')}\n\n${AIRLLM_NOTE}` });
}

/** Where models are read from now, whether that place can be read, and what is in it. */
function modelsFolderInfo() {
  const dir = mounts.modelsFolder() || path.join(diskfs.getRoot(), 'atlas', 'files', 'models');
  return { folder: dir, custom: !!mounts.modelsFolder(), ready: mounts.modelsFolder() ? mounts.modelsFolderReady() : true, models: mounts.scanModels(dir) };
}

/** Points the app at a models folder (or back at the default), then reloads the window so it looks at the new place. */
function applyModelsFolder(dir) {
  try { mounts.setModelsFolder(dir); } catch (e) { dialog.showErrorBox('Atlas', `Cannot use that folder: ${e.message}`); return modelsFolderInfo(); }
  win?.webContents.reload();
  return modelsFolderInfo();
}

async function chooseModelsFolder() {
  const r = await dialog.showOpenDialog(win, { title: 'Choose the folder that holds your model files (.gguf)', properties: ['openDirectory', 'createDirectory'], defaultPath: mounts.modelsFolder() || undefined });
  return r.canceled || !r.filePaths.length ? modelsFolderInfo() : applyModelsFolder(r.filePaths[0]);
}

/** Lists the drives that are plugged in and uses the one the person picks: models already on it are used where they are. */
async function chooseDrive() {
  const drives = mounts.listDrives().filter((d) => d.kind === 'removable' || d.kind === 'fixed');
  if (!drives.length) { dialog.showMessageBox(win, { message: 'No drives were found.', detail: 'Plug in the flash drive and try again, or choose a folder instead.' }); return modelsFolderInfo(); }
  const gb = (n) => (n ? `${(n / 1e9).toFixed(0)} GB` : '');
  const r = await dialog.showMessageBox(win, {
    type: 'question', title: 'Models on a drive', message: 'Which drive holds your models?',
    detail: 'Atlas reads model files straight from the drive. Nothing is copied. If the drive has no model folder yet, a folder called "Atlas models" is made on it.',
    buttons: [...drives.map((d) => `${d.letter} ${d.label || d.kind} ${gb(d.size)}`.trim()), 'Cancel'], cancelId: drives.length, defaultId: 0,
  });
  return r.response >= drives.length ? modelsFolderInfo() : applyModelsFolder(mounts.modelsFolderOn(drives[r.response].root));
}

function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Atlas', submenu: [{ role: 'reload' }, { role: 'forceReload' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools', accelerator: 'F12' }, { type: 'separator' }, { role: 'quit' }] },
    { label: 'Models', submenu: [
      { label: 'Big models with AirLLM (experimental)', submenu: [
        { label: 'Enable AirLLM', type: 'checkbox', checked: airllmEnabled(), click: (item) => { writeSetting('airllmEnabled', item.checked); if (!item.checked) void air.stop(); buildMenu(); if (item.checked) void offerCuda(); } },
        { type: 'separator' },
        { label: 'About, and what is installed...', click: () => void airllmAbout() },
        { label: 'Start with a model folder...', enabled: airllmEnabled(), click: async () => { const r = await dialog.showOpenDialog(win, { title: 'Choose the folder of a Hugging Face model', properties: ['openDirectory'] }); if (!r.canceled && r.filePaths.length) void startAirllm(r.filePaths[0]); } },
        { label: 'Start with a Hugging Face name...', enabled: airllmEnabled(), click: async () => void startAirllm(await askText('AirLLM', 'Model name on Hugging Face, such as Qwen/Qwen3-32B')) },
        { label: 'Stop AirLLM', enabled: !!air?.isRunning(), click: () => void air.stop() },
        { type: 'separator' },
        { label: 'Download CUDA PyTorch for my NVIDIA card...', enabled: airllmEnabled(), click: async () => void downloadCuda(await air.detectGpu()) },
        { label: 'Remove the downloaded CUDA PyTorch', click: () => { try { air.removeCuda(); } catch (e) { dialog.showErrorBox('Atlas', e.message); } } },
        { label: 'Use my own Python...', click: async () => { const r = await dialog.showOpenDialog(win, { title: 'Choose python.exe (with PyTorch and AirLLM installed)', properties: ['openFile'], filters: [{ name: 'Python', extensions: ['exe'] }] }); if (!r.canceled && r.filePaths.length) writeSetting('airllmPython', r.filePaths[0]); } },
        { label: 'Use the Python inside Atlas', click: () => writeSetting('airllmPython', null) },
      ] },
      { type: 'separator' },
      { label: 'Use a flash drive or disk...', click: () => void chooseDrive() },
      { label: 'Choose a models folder...', click: () => void chooseModelsFolder() },
      { label: 'Open the models folder', click: () => shell.openPath(modelsFolderInfo().folder) },
      { label: 'Use the default folder', click: () => applyModelsFolder(null) },
    ] },
    { label: 'Control', submenu: [
      { label: 'Let the AI control this PC', type: 'checkbox', checked: policy?.isEnabled() ?? false, click: (item) => void toggleControl(item.checked) },
      { label: `Stop everything (${STOP_KEYS})`, click: () => { policy?.halt(); control?.closeAll(); refreshControlUi(); } },
      { type: 'separator' },
      { label: 'Show what the AI has done', click: () => shell.openPath(path.join(app.getPath('userData'), 'control-log.txt')) },
    ] },
    { label: 'Window', submenu: [
      { label: 'Keep Atlas on top', type: 'checkbox', checked: !!win?.isAlwaysOnTop(), click: (item) => win?.setAlwaysOnTop(item.checked) },
      { label: 'Show or hide Atlas (Ctrl+Alt+Space)', click: () => { if (win?.isVisible()) win.hide(); else showWindow(); } },
      { label: 'Minimize to the tray', click: () => win?.hide() },
    ] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }] },
    { label: 'Help', submenu: [{ label: 'Open the data folder', click: () => shell.openPath(diskfs.getRoot()) }, { label: 'Atlas on GitHub', click: () => shell.openExternal('https://github.com/coolchan03/Atlas') }] },
  ]));
}

app.on('second-instance', (_e, argv) => {
  if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  for (const a of argv.slice(1)) if (/^atlas:\/\//i.test(a)) sendOpenUrl(a);
  for (const a of argv.slice(1)) if (/\.(gguf|txt|md|pdf|json)$/i.test(a) && fs.existsSync(a)) sendOpenFile(a);
});
app.on('open-url', (e, url) => { e.preventDefault(); sendOpenUrl(url); });
app.on('open-file', (e, p) => { e.preventDefault(); if (win) sendOpenFile(p); else pendingOpen.push(p); });

app.whenReady().then(async () => {
  nativeTheme.themeSource = 'dark';
  try { app.setAsDefaultProtocolClient('atlas'); } catch { /* not allowed (portable build, dev run) */ }
  const data = app.getPath('userData');
  mounts.init(data);
  diskfs.init(path.join(data, 'data'));
  secrets.init(data);
  nearby = nearbyLib.create({ store: secrets, onMessage: (m) => win?.webContents.send('nearby:message', m) });
  llama.init(llamaDir(), (id, pct) => win?.webContents.send('llama:progress', id, pct));
  sd.init(sdDir(), { real: diskfs.real, virtual: diskfs.virtualFor, onProgress: (e) => win?.webContents.send('image:progress', e) });
  proto.registerHandlers(webDir());
  setupSession();
  registerIpc();
  setupControl();
  setupAirllm();
  buildMenu();
  createWindow();
  if (!isDev) setTimeout(() => void checkForUpdates(), 15000);
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { llama.stopAll(); sd.stopAll(); void nearby?.stop(); if (process.platform !== 'darwin') app.quit(); });
app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch { /* ignore */ } });
app.on('before-quit', () => { quitting = true; void air?.stop(); policy?.halt(); llama.stopAll(); sd.stopAll(); });
