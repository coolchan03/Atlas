'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, session, Menu, Notification, powerSaveBlocker, nativeTheme, Tray, nativeImage, globalShortcut, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const diskfs = require('./lib/diskfs.cjs');
const llama = require('./lib/llama.cjs');
const { stopEnginesWhenPageResets } = require('./lib/pageReset.cjs');
const sd = require('./lib/sd.cjs');
const nearbyLib = require('./lib/nearby.cjs');
const shellRun = require('./lib/shell.cjs');
const grantsLib = require('./lib/grants.cjs');
const dbBrowse = require('./lib/dbbrowse.cjs');
const voicebox = require('./lib/voicebox.cjs');
const apiServerLib = require('./lib/apiServer.cjs');
const crypto = require('node:crypto');
let nearby = null; // created once the secrets store is ready
let quickAsk = null; // compact Windows Quick Ask window and optional global shortcut
let apiServer = null; // local OpenAI-compatible API, started on request from Settings
const pendingApiRequests = new Map();
const API_REQUEST_TIMEOUT_MS = 10 * 60 * 1000;
const secrets = require('./lib/secrets.cjs');
const windowState = require('./lib/windowState.cjs');
const proto = require('./lib/protocol.cjs');
const { guardFrameNavigation } = require('./lib/frameNavigation.cjs');
const { installSessionPermissions } = require('./lib/sessionPermissions.cjs');
const extras = require('./lib/extras.cjs'); // screen control, local SearXNG, VS Code link
const portable = require('./lib/portable.cjs');
const portableUpdateLib = require('./lib/portableUpdate.cjs');
const appUpdater = require('./lib/appUpdater.cjs');
const ocr = require('./lib/ocr.cjs'); // text in pictures with the reader built into Windows
const { appVersionLabel } = require('./lib/versionLabel.cjs'); // version shown in the app, matching the release title
const browserVisual = require('./lib/browserVisual.cjs'); // browser screenshot validation for OCR
const { createApplicationMenu, textContextMenu } = require('./lib/applicationMenu.cjs');
const { allowDroppedFile } = require('./lib/droppedFile.cjs');
const quickAskLib = require('./lib/quickAsk.cjs');
const { registerGracefulShutdown } = require('./lib/gracefulShutdown.cjs');
const { protectIpc } = require('./lib/ipcGuard.cjs');
const { createHttpBridge } = require('./lib/httpBridge.cjs');
const trustedFoldersLib = require('./lib/trustedFolders.cjs');
const userFolders = require('./lib/userFolders.cjs');
const protectedPaths = require('./lib/protectedPaths.cjs');

// Flash-drive mode moves every folder Atlantis writes to beside the app. It has to run before anything reads them.
const portableData = portable.setup(app);
// Preserve installed Atlas data after the visible product name changes; portable mode already points at AtlasData.
portable.preserveInstalledUserData(app, portableData, 'Atlas');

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
let updating = false; // an update is installing: never hide in the tray or ask about unsaved changes on the way out
let installingUpdate = false; // an install request is in flight (download/staging), so a second click cannot start a second one
let busy = false; // the page reports downloads / generation in flight: closing the window then hides it instead of quitting
let toldAboutTray = false;
let portableUpdate = null; // the newest release a flash-drive copy was told about
let installedUpdater = null; // electron-updater wrapper for the installed copy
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

/** A file Windows opened with Atlantis (double click on a .gguf): made reachable, then handed to the app as a virtual path. */
function sendOpenFile(p) {
  try { diskfs.allow(p); win?.webContents.send('app:open-file', diskfs.virtualFor(p)); } catch { /* ignore */ }
}

/** An atlas:// link (launcher shortcut, "Open with"): handed to the page, which routes it like the phone's shortcuts. */
function sendOpenUrl(url) {
  if (!/^atlas:\/\//i.test(url)) return;
  if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); win.webContents.send('app:open-url', url); }
}

/** Download progress for the update card, as a fraction 0..1. */
function sendUpdateProgress(fraction) {
  const f = Math.max(0, Math.min(1, Number(fraction) || 0));
  win?.webContents.send('app:update-progress', f);
}

function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/** The native Windows yes/no prompt used for every host-approved action. The default button is Deny. */
function confirmHostAction({ title, detail, allowTask }) {
  return new Promise((resolve) => {
    if (!win || win.isDestroyed()) { resolve(false); return; }
    dialog.showMessageBox(win, {
      type: 'question', buttons: allowTask ? ['Allow once', 'Deny', 'Allow for this task'] : ['Allow once', 'Deny'], defaultId: 1, cancelId: 1, noLink: true,
      title: 'Atlantis needs your approval', message: title,
      detail: allowTask ? `${detail}\n\n"Allow for this task" lets Atlantis click, type and manage windows without asking again until this reply ends (15 minutes at most). Turning Screen control off stops it at once.` : detail,
    }).then((result) => resolve(allowTask && result.response === 2 ? 'task' : result.response === 0)).catch(() => resolve(false));
  });
}
const grants = grantsLib.createGrants({ confirm: confirmHostAction });

/** True only for the top frame of Atlantis's own window: guest webviews, iframes and other senders cannot act. */
function isTrustedSender(e) {
  try {
    return !!e && !!win && !win.isDestroyed() && !!e.sender && e.sender === win.webContents
      && !!e.senderFrame && e.senderFrame === e.sender.mainFrame;
  } catch { return false; }
}

/** The bearer token for the local API. Made once and kept in the encrypted secrets store. */
function apiToken() {
  let token = secrets.get('api.token');
  if (!token) { token = crypto.randomBytes(24).toString('hex'); secrets.set('api.token', token); }
  return token;
}

/** Sends one API request (chat or model list) to the page and waits for its answer, with live tokens for chat. */
function askRenderer(kind, payload, onToken) {
  return new Promise((resolve, reject) => {
    if (!win || win.isDestroyed()) { reject(new Error('Atlantis is not open, so no model can answer.')); return; }
    const id = crypto.randomUUID();
    const timer = setTimeout(() => { pendingApiRequests.delete(id); reject(new Error('The model did not answer in time.')); }, API_REQUEST_TIMEOUT_MS);
    pendingApiRequests.set(id, {
      resolve: (value) => { clearTimeout(timer); resolve(value); },
      reject: (error) => { clearTimeout(timer); reject(error); },
      onToken,
    });
    win.webContents.send('api:request', { id, kind, payload });
  });
}

function apiStatus() {
  if (apiServer) return apiServer.status();
  return { running: false, host: apiServerLib.HOST, port: apiServerLib.DEFAULT_PORT, url: `http://${apiServerLib.HOST}:${apiServerLib.DEFAULT_PORT}/v1` };
}

/** Makes the local API server on first use. The page answers its chat and model requests. */
function ensureApiServer() {
  if (apiServer) return apiServer;
  apiServer = apiServerLib.create({
    token: () => apiToken(),
    chat: (request, onToken) => askRenderer('chat', request, onToken),
    models: async () => {
      try { const answer = await askRenderer('models', {}); return Array.isArray(answer && answer.models) ? answer.models : []; }
      catch { return []; }
    },
    log: (line) => console.log(line),
  });
  return apiServer;
}

function createTray() {
  if (tray) return;
  const icon = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip('Atlantis');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Atlantis', click: showWindow },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', showWindow);
}

function createWindow() {
  const ws = windowState(app.getPath('userData'));
  win = new BrowserWindow({
    ...ws.state,
    minWidth: 900, minHeight: 600,
    show: false,
    backgroundColor: '#0F131A',
    title: 'Atlantis',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
      webviewTag: true, // the in-app browser uses a guest <webview> so Atlas can read and click real sites on Windows
      backgroundThrottling: false, // generation and audio keep running when the window is hidden
    },
  });
  // Only the in-app browser may create a guest page, and a guest page never gets Node or a preload script.
  win.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webviewTag = false;
    const src = String(params.src || '');
    if (!/^(about:blank|https?:\/\/)/i.test(src)) event.preventDefault();
  });
  ws.track(win);
  win.webContents.on('context-menu', (_e, params) => {
    const items = textContextMenu(params);
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
  if (ws.state.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.loadURL('app://atlas/index.html');
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  guardFrameNavigation(win.webContents);
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/i.test(url)) void shell.openExternal(url); } });
  win.webContents.on('did-finish-load', () => { for (const p of pendingOpen.splice(0)) sendOpenFile(p); });
  // The page cancels unload while something is unsaved (unsavedChanges.startUnsavedWindowGuard). Electron shows no prompt
  // for that by itself, so the window would just refuse to close: ask here, and close only when the person chooses to.
  win.webContents.on('will-prevent-unload', (e) => {
    if (updating) { e.preventDefault(); return; } // the installer is waiting for the app to exit
    const choice = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Discard and close', 'Keep editing'], defaultId: 1, cancelId: 1, title: 'Unsaved changes', message: 'You have unsaved changes.', detail: 'Close anyway and lose them?' });
    if (choice === 0) e.preventDefault();
  });
  stopEnginesWhenPageResets(win.webContents, () => Promise.all([llama.stopAll(), Promise.resolve().then(() => sd.stopAll())]));
  // While a download or a reply is in progress, closing the window keeps Atlantis running in the tray so the work finishes.
  win.on('close', (e) => {
    if (updating || quitting || !busy) return;
    e.preventDefault();
    win.hide();
    createTray();
    if (!toldAboutTray && Notification.isSupported()) {
      toldAboutTray = true;
      new Notification({ title: 'Atlantis is still working', body: 'It keeps running in the tray until the work is done. Quit from the tray icon.' }).show();
    }
  });
  win.on('closed', () => { win = null; });
  if (process.env.ATLAS_SELFTEST) require('./lib/selftest.cjs').run(win, app);
}

function setupSession() {
  const ses = session.defaultSession;
  // The app asks for the microphone (voice), camera (photos), location (maps) and notifications.
  installSessionPermissions(ses);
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
        // atlas-sandbox: the app's code pages, which need their own policy (lib/sandboxPages.cjs).
        "frame-src 'self' atlas-file: blob: atlas-sandbox:",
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
  // Every channel below is limited to the top frame of Atlantis's own window (audit N17).
  protectIpc(ipcMain, isTrustedSender);
  const trustedFolders = trustedFoldersLib.create({ storeFile: path.join(app.getPath('userData'), 'trusted-folders.json'), fs, path });
  ipcMain.on('app:initial-url', (e) => { e.returnValue = launchUrl; });
  const ops = diskfs.ops;
  for (const name of ['read', 'readRange', 'write', 'append', 'stat', 'exists', 'mkdir', 'readdir', 'unlink', 'move', 'copy', 'hash', 'writerOpen', 'writerWrite', 'writerClose', 'usage']) {
    // Errors travel as data so Electron does not log a stack for every ordinary ENOENT; preload re-throws them.
    ipcMain.handle(`fs:${name}`, async (_e, ...a) => {
      try { return await ops[name](...a); } catch (e) { return { __err: { message: String(e && e.message || e), code: e && e.code } }; }
    });
  }
  const httpRequest = createHttpBridge({ fetch: (url, init) => net.fetch(url, init) });
  ipcMain.handle('http:request', (_e, url, init) => httpRequest(url, init));
  ipcMain.handle('sandbox:register', (_e, html) => {
    try { return proto.sandboxPages.register(html); }
    catch (e) { return { __err: { message: String(e && e.message || e) } }; }
  });
  ipcMain.handle('sandbox:release', (_e, id) => { proto.sandboxPages.release(id); return true; });
  ipcMain.handle('fs:allowDroppedFile', (_e, p) => {
    try { return allowDroppedFile(p, diskfs, fs); }
    catch (e) { return { __err: { message: String(e && e.message || e), code: e && e.code } }; }
  });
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
      if (req.directory) trustedFolders.remember(diskfs.allowFolder(p));
      else diskfs.allow(p);
      let size = 0;
      try { size = fs.statSync(p).size; } catch { /* folder */ }
      out.push({ path: diskfs.virtualFor(p), name: path.basename(p), size, type: null });
    }
    return out;
  });
  ipcMain.handle('dialog:save', async (_e, { path: src, fileName } = {}) => {
    const safeName = path.basename(String(fileName || 'file'));
    if (!safeName || safeName === '.' || safeName === '..') throw new Error('Give the file a name.');
    const from = diskfs.real(src);
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), safeName) });
    if (r.canceled || !r.filePath) return null;
    protectedPaths.assertNotProtected(r.filePath);
    fs.copyFileSync(from, r.filePath);
    return diskfs.virtualFor(r.filePath);
  });
  ipcMain.handle('shell:showItem', (_e, p) => { try { shell.showItemInFolder(diskfs.real(p)); } catch { /* ignore */ } });
  ipcMain.handle('shell:openExternal', (_e, url) => { if (/^(https?|mailto|tel|sms):/i.test(url)) return shell.openExternal(url); });
  // Shell access for the coding tools: the renderer passes whether it is on and that the person approved this command.
  // Database browser: read only. The person picks the file; every call returns { ok, ... } so a bad query shows a message, not a crash.
  const dbCall = (fn) => (_e, ...args) => { try { return { ok: true, ...fn(...args) }; } catch (e) { return { ok: false, error: String(e && e.message || e) }; } };
  ipcMain.handle('dev:pickFolder', async () => {
    const r = await dialog.showOpenDialog({ title: 'Choose the folder to code in', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    return trustedFolders.remember(diskfs.allowFolder(r.filePaths[0]));
  });
  // A folder chosen in an earlier native dialog may be opened again without a dialog (audit N17). A renderer path that
  // was never picked by the person is refused, so the page cannot grant itself access to another folder.
  // Downloads is always allowed without a dialog: people ask for files there (for example a new text document). Other
  // folders still need a native pick. The renderer may send the virtual form (/C:/Users/Me/Downloads).
  ipcMain.handle('dev:grantFolder', (_e, dir) => {
    try {
      const realDir = userFolders.toRealPath(dir);
      let trusted = false;
      try { trusted = trustedFolders.includes(realDir); } catch { trusted = false; }
      const isDownloads = userFolders.isDownloadsFolder(realDir, app.getPath('downloads'));
      if (!trusted && !isDownloads) throw new Error('Pick this folder in the folder dialog first. Only folders the person picked can be opened.');
      const folder = diskfs.allowFolder(realDir);
      // Remembering Downloads lets the same access reopen after a restart, like a folder picked in the dialog.
      trustedFolders.remember(folder);
      return { ok: true, folder };
    } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  });
  const pickedDatabases = new Set();
  ipcMain.handle('db:pick', async () => {
    const r = await dialog.showOpenDialog({ title: 'Open a database', properties: ['openFile'], filters: [{ name: 'SQLite', extensions: ['db', 'sqlite', 'sqlite3', 'db3'] }, { name: 'All files', extensions: ['*'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    protectedPaths.assertNotProtected(r.filePaths[0]);
    pickedDatabases.add(r.filePaths[0]);
    return r.filePaths[0];
  });
  // Edit mode can change only a file the person picked in the open dialog this session, and a backup copy is kept first.
  ipcMain.handle('db:change', dbCall((file, sql) => {
    if (!pickedDatabases.has(file)) throw new Error('Open this database in the Database screen first. Only a file you picked there can be changed.');
    return dbBrowse.change(file, sql, require('node:path').join(app.getPath('userData'), 'database-backups'));
  }));
  const pickedDb = (file) => { if (!pickedDatabases.has(file)) throw new Error('Open this database in the Database screen first. Only a file you picked there can be read.'); };
  ipcMain.handle('db:schema', dbCall((file) => { pickedDb(file); return { tables: dbBrowse.schema(file) }; }));
  ipcMain.handle('db:preview', dbCall((file, table, page) => { pickedDb(file); return dbBrowse.preview(file, table, page); }));
  ipcMain.handle('db:query', dbCall((file, sql, page) => { pickedDb(file); return dbBrowse.query(file, sql, page); }));
  // Shell access for the coding tools (audit D02): the renderer's `approved` flag is ignored. The top frame of the
  // Atlantis window asks the person in a native dialog; the host consumes a single-use grant for the exact command,
  // folder and budgets before the shell starts.
  const hostShellReq = (req) => ({
    command: req.command,
    cwd: req.cwd || require('node:os').homedir(),
    enabled: req.enabled === true,
    approved: true, // set by the trusted host after the grant; never copied from the renderer
    folders: Array.isArray(req.folders) ? req.folders.filter((f) => typeof f === 'string') : [],
    ...(Number.isFinite(req.timeoutMs) ? { timeoutMs: req.timeoutMs } : {}),
    ...(Number.isFinite(req.memoryLimitMb) ? { memoryLimitMb: req.memoryLimitMb } : {}),
    ...(Number.isFinite(req.cpuLimitMs) ? { cpuLimitMs: req.cpuLimitMs } : {}),
    ...(Number.isFinite(req.maxProcesses) ? { maxProcesses: req.maxProcesses } : {}),
    // Only the one allowlisted variable for SSH password login; never copy any other env key from the page.
    ...(req.env && typeof req.env === 'object' && typeof req.env.ATLAS_SSH_PASSWORD === 'string' && req.env.ATLAS_SSH_PASSWORD
      ? { env: { ATLAS_SSH_PASSWORD: req.env.ATLAS_SSH_PASSWORD } } : {}),
  });
  const shellApproval = async (e, action, raw) => {
    if (!isTrustedSender(e)) throw new Error('Only the Atlantis window can run a shell command.');
    const req = hostShellReq(raw && typeof raw === 'object' ? raw : {});
    // Refuse a command that the shell module will reject before the person is asked to approve it.
    const refusal = shellRun.refusalFor(req, process.platform);
    if (refusal) throw new Error(refusal);
    await grants.authorize({ action, params: req, senderId: e.sender.id, grantId: raw && raw.grantId });
    return req;
  };
  ipcMain.handle('shell:run', async (e, req = {}) => {
    try {
      const input = req && typeof req === 'object' ? req : {};
      const approvedReq = await shellApproval(e, 'shell:run', input);
      return await shellRun.runShell(approvedReq);
    } catch (err) { return { __err: { message: String(err && err.message || err), code: err && err.code } }; }
  });
  // The live command view: output is sent to the page as it arrives, and the Stop button ends the command by its id.
  const runningShells = new Map();
  ipcMain.handle('shell:start', async (e, req = {}) => {
    try {
      const input = req && typeof req === 'object' ? req : {};
      const id = String(input.id || '');
      if (!id || runningShells.has(id)) return { __err: { message: 'Each command needs its own id.' } };
      const approvedReq = await shellApproval(e, 'shell:start', input);
      const sender = e.sender;
      const job = shellRun.startShell(approvedReq, (chunk) => { if (!sender.isDestroyed()) sender.send('shell:data', id, chunk); });
      runningShells.set(id, job);
      try { return await job.done; } finally { runningShells.delete(id); }
    } catch (err) { return { __err: { message: String(err && err.message || err), code: err && err.code } }; }
  });
  ipcMain.handle('shell:stop', (e, id) => {
    if (!isTrustedSender(e)) return false;
    const job = runningShells.get(String(id));
    return job ? job.stop() : false;
  });
  // Optional first step for a caller that wants the native approval before building its request. The grant is
  // single-use and tied to this sender, the action and the exact params (lib/grants.cjs).
  ipcMain.handle('grant:request', async (e, req = {}) => {
    try {
      if (!isTrustedSender(e)) throw new Error('Only the Atlantis window can ask for this approval.');
      const input = req && typeof req === 'object' ? req : {};
      const rawParams = input.params && typeof input.params === 'object' ? input.params : {};
      // Shell requests are bound to the same host-normalized fields that shell:run / shell:start execute.
      const params = input.action === 'shell:run' || input.action === 'shell:start' ? hostShellReq(rawParams) : rawParams;
      if (input.action === 'shell:run' || input.action === 'shell:start') {
        const refusal = shellRun.refusalFor(params, process.platform);
        if (refusal) throw new Error(refusal);
      }
      const grant = await grants.issue({ action: input.action, params, senderId: e.sender.id });
      return { grantId: grant.id, expiresAt: grant.expiresAt };
    } catch (err) { return { __err: { message: String(err && err.message || err), code: err && err.code } }; }
  });
  // Voice lab and cloner: the voicebox server runs only when the renderer says voice is on, and is reached through allowed routes only.
  ipcMain.handle('voice:status', () => voicebox.status());
  ipcMain.handle('voice:install', async () => {
    try { return await voicebox.install(); } catch (e) { return { __err: { message: String(e && e.message || e) } }; }
  });
  ipcMain.handle('voice:start', async (e, req = {}) => {
    try {
      if (req.enabled !== true) throw new Error('The voice lab is off. Turn it on in Settings first.');
      if (!isTrustedSender(e)) throw new Error('Only the Atlantis window can start the voice service.');
      await grants.authorize({ action: 'voice:start', params: req, senderId: e.sender.id, grantId: req.grantId });
      return await voicebox.start({ command: req.command, args: Array.isArray(req.args) ? req.args : [], dataDir: req.dataDir });
    } catch (err) { return { __err: { message: String(err && err.message || err), code: err && err.code } }; }
  });
  ipcMain.handle('voice:request', async (_e, req = {}) => {
    try { return await voicebox.request(req); } catch (e) { return { __err: { message: String(e && e.message || e) } }; }
  });
  ipcMain.handle('voice:stop', () => { voicebox.stop(); return true; });
  // The page can use only its own keychain slots (atlas.kc.*), never host-only secrets such as the local API token or mail password.
  const rendererSecretKey = (k) => typeof k === 'string' && /^atlas\.kc\.[\x20-\x7e]{1,160}$/.test(k);
  ipcMain.handle('secrets:get', (_e, k) => (rendererSecretKey(k) ? secrets.get(k) : null));
  ipcMain.handle('secrets:set', (_e, k, v) => {
    if (!rendererSecretKey(k) || typeof v !== 'string' || v.length > 200000) throw new Error('That secret name or value is not allowed.');
    secrets.set(k, v);
  });
  ipcMain.handle('secrets:remove', (_e, k) => { if (rendererSecretKey(k)) secrets.remove(k); });
  ipcMain.handle('llama:capabilities', () => llama.capabilities());
  ipcMain.handle('llama:start', (_e, o) => {
    // Model and projector paths come in as virtual paths: resolve them to real files for the engine process.
    const resolved = { ...o, model: diskfs.real(o.model), ...(o.mmproj ? { mmproj: diskfs.real(o.mmproj) } : {}) };
    return llama.start(resolved);
  });
  ipcMain.handle('llama:stop', (_e, id) => llama.stop(id));
  ipcMain.handle('llama:memory', () => llama.memory());
  ipcMain.handle('system:info', () => llama.systemInfo());
  // Text in pictures (scanned statements, receipts): Windows' own reader, no download. Paths come in as virtual paths or file URIs.
  ipcMain.on('ocr:available', (e) => { e.returnValue = ocr.available(); });
  ipcMain.handle('ocr:probe', async (_e, opts = {}) => ocr.probe({ language: opts && opts.language }));
  ipcMain.handle('ocr:read', async (_e, uris, opts = {}) => {
    try {
      const list = (Array.isArray(uris) ? uris : [uris]).map((u) => diskfs.real(decodeURI(String(u).replace(/^file:\/\//i, ''))));
      return await ocr.readPictures(list, { language: opts && opts.language });
    } catch (e) { return { __err: { message: String(e && e.message || e), code: 'OCR' } }; }
  });
  // Browser visual fallback: the guest webview sends a screenshot data URL, OCR reads it from a temporary PNG
  // that is removed at once. Only the main Atlantis window can call this.
  ipcMain.handle('browser:ocr', async (e, dataUrl) => {
    try {
      if (!isTrustedSender(e)) throw new Error('Only the Atlantis window can read browser screenshots.');
      const ready = await ocr.probe();
      if (!ready.ok) throw new Error(`Screenshot text reading is not ready: ${ready.error || 'Windows text recognition is unavailable.'}`);
      const decoded = browserVisual.decodeScreenshotDataUrl(dataUrl);
      if (decoded.error) throw new Error(decoded.error);
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-browser-ocr-'));
      try {
        const file = path.join(dir, `screen.${decoded.ext}`);
        fs.writeFileSync(file, decoded.bytes, { mode: 0o600 });
        const [read] = await ocr.readPictures([file]);
        if (!read || read.error) throw new Error(read?.error || 'The screenshot text could not be read.');
        return read;
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    } catch (err) { return { __err: { message: String(err && err.message || err), code: 'OCR' } }; }
  });
  // Image generation (stable-diffusion.cpp). `available` is read synchronously at startup: it decides whether the app offers image models at all.
  ipcMain.on('image:available', (e) => { e.returnValue = sd.available(); });
  ipcMain.handle('image:probe', (_e, api) => sd.probe(api));
  ipcMain.handle('image:status', () => sd.status());
  ipcMain.handle('image:generate', (_e, req) => sd.generate(req));
  ipcMain.handle('image:cancel', () => sd.cancel());
  // Offline device sync with phones and other PCs on the same network (lib/nearby.cjs speaks the Android app's protocol).
  for (const name of ['start', 'stop', 'invitation', 'pair', 'sync', 'respond', 'peers', 'unpair', 'setDeviceName', 'renamePeer', 'rediscover']) {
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
  const isQuickAskSender = (e) => {
    try {
      const qw = quickAsk && quickAsk.getWindow();
      return !!e && !!qw && !qw.isDestroyed() && e.sender === qw.webContents && !!e.senderFrame && e.senderFrame === e.sender.mainFrame;
    } catch { return false; }
  };
  ipcMain.handle('quickAsk:configure', (e, settings) => {
    if (!isTrustedSender(e)) throw new Error('Only the Atlantis window can change Quick Ask.');
    return quickAsk.configure(settings);
  });
  ipcMain.handle('quickAsk:open', (e) => {
    if (!isTrustedSender(e)) return false;
    return quickAsk.show();
  });
  ipcMain.handle('quickAsk:close', (e) => {
    if (!isTrustedSender(e) && !isQuickAskSender(e)) return false;
    return quickAsk.hide();
  });
  ipcMain.handle('quickAsk:openInWorkspace', (e, text) => {
    if (!isQuickAskSender(e)) return false;
    return quickAsk.openInWorkspace(text);
  });
  ipcMain.handle('win:minimize', () => win?.minimize());
  ipcMain.handle('win:maximize', () => (win?.isMaximized() ? win.unmaximize() : win?.maximize()));
  ipcMain.handle('win:close', () => win?.close());
  ipcMain.handle('win:titlebar', () => undefined);
  ipcMain.on('app:downloads-dir', (e) => { try { e.returnValue = app.getPath('downloads'); } catch { e.returnValue = ''; } });
  ipcMain.on('app:version', (e) => {
    const build = Number(require('./package.json').atlasBuild);
    e.returnValue = appVersionLabel(app.getVersion(), build);
  });
  // Local API server: the page answers each forwarded chat or model request by id.
  ipcMain.on('api:respond', (_e, id, result = {}) => {
    const pending = pendingApiRequests.get(String(id));
    if (!pending) return;
    pendingApiRequests.delete(String(id));
    if (result && result.error) pending.reject(new Error(String(result.error)));
    else pending.resolve(result || {});
  });
  ipcMain.on('api:token', (_e, id, token) => {
    const pending = pendingApiRequests.get(String(id));
    if (pending && typeof token === 'string' && typeof pending.onToken === 'function') pending.onToken(token);
  });
  ipcMain.handle('api:status', () => ({ ...apiStatus(), token: apiToken() }));
  ipcMain.handle('api:start', async () => {
    try { const status = await ensureApiServer().start(); return { ok: true, ...status, token: apiToken() }; }
    catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  });
  ipcMain.handle('api:stop', async () => {
    try { if (apiServer) await apiServer.stop(); return { ok: true, ...apiStatus() }; }
    catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  });
  ipcMain.handle('update:check', async () => checkForUpdates());
  ipcMain.handle('update:install', async () => {
    if (updating || installingUpdate) return { error: 'Atlantis is already installing an update.' };
    installingUpdate = true;
    try {
      if (portableData) return await installPortableUpdate();
      return await installedUpdaterFor().install();
    } finally {
      installingUpdate = false;
    }
  });
}

/** The installed-copy updater. Marking the app as updating lets quitAndInstall close the window at once. */
function installedUpdaterFor() {
  if (installedUpdater) return installedUpdater;
  const { autoUpdater } = require('electron-updater');
  installedUpdater = appUpdater.createInstalledUpdater({
    autoUpdater,
    onProgress: sendUpdateProgress,
    onError: (error) => console.error('[Atlantis] Update error:', error),
    beforeQuit: () => { updating = true; quitting = true; },
  });
  return installedUpdater;
}

/** Flash-drive and portable-exe copies: download and unpack the new release now, swap the files after quit, then restart. */
async function installPortableUpdate() {
  const update = portableUpdate;
  if (!update?.available) return { error: 'No newer Windows version is known yet. Check for updates first.' };
  try {
    const tempDir = path.join(portableData, 'temp', `update-${update.version}`);
    await portableUpdateLib.installPortableUpdate({
      update, kind: portable.portableKind(), tempDir, logFile: path.join(portableData, 'update.log'), onProgress: sendUpdateProgress,
    });
    updating = true;
    setTimeout(() => { quitting = true; app.quit(); }, 800);
    return { started: true, restarting: true, version: update.version };
  } catch (e) { return { error: String(e.message || e) }; }
}

async function checkForUpdates() {
  if (isDev) return { available: false };
  // The updater installs into the PC's app folders, so a flash-drive or portable-exe copy downloads the release's zip or
  // Portable exe, then copies the new files over the old ones after quit; AtlasData beside them is kept.
  const build = Number(require('./package.json').atlasBuild);
  const currentBuild = Number.isFinite(build) && build > 0 ? build : null;
  if (portableData) {
    try { portableUpdate = await portable.latestWindows(app.getVersion(), undefined, currentBuild); return portableUpdate; } catch (e) { return { available: false, error: String(e.message || e) }; }
  }
  try { return await installedUpdaterFor().check(); } catch (e) { return { available: false, error: String(e.message || e) }; }
}

function buildMenu() {
  const sendAction = (action) => win?.webContents.send('app:menu-action', action);
  Menu.setApplicationMenu(Menu.buildFromTemplate(createApplicationMenu({
    sendAction,
    openDataFolder: () => shell.openPath(diskfs.getRoot()),
    openGitHub: () => shell.openExternal('https://github.com/coolchan03/Atlas'),
    quit: () => { quitting = true; app.quit(); },
  })));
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
  // A copy on a flash drive leaves no trace on the PC, so it doesn't claim atlas:// links in the registry.
  if (!portableData) try { app.setAsDefaultProtocolClient('atlas'); } catch { /* not allowed (dev run) */ }
  const data = app.getPath('userData');
  diskfs.init(path.join(data, 'data'));
  secrets.init(data);
  voicebox.configure({ dir: path.join(data, 'voicebox') });
  nearby = nearbyLib.create({ store: secrets, onMessage: (m) => win?.webContents.send('nearby:message', m) });
  llama.init(llamaDir(), (id, pct) => win?.webContents.send('llama:progress', id, pct));
  sd.init(sdDir(), { real: diskfs.real, virtual: diskfs.virtualFor, onProgress: (e) => win?.webContents.send('image:progress', e) });
  proto.registerHandlers(webDir());
  quickAsk = quickAskLib.create({
    app, BrowserWindow, globalShortcut,
    preload: path.join(__dirname, 'preload.cjs'),
    url: 'app://atlas/quick-ask.html',
    icon: path.join(__dirname, 'build', 'icon.png'),
    onOpenInWorkspace: (text) => {
      showWindow();
      if (!win || win.isDestroyed()) return;
      if (win.isMinimized()) win.restore();
      win.show(); win.focus();
      win.webContents.send('app:quick-ask-open', text);
    },
  });
  quickAsk.init();
  setupSession();
  registerIpc();
  extras.register({ ipcMain, electron: require('electron'), diskfs, userData: data, send: (ch, ev) => win?.webContents.send(ch, ev), secrets, grants, isTrustedSender });
  buildMenu();
  createWindow();
  if (!isDev) setTimeout(() => void checkForUpdates(), 15000);
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => {
  void llama.stopAll().catch((error) => console.error('[Atlantis] llama-server shutdown failed:', error));
  sd.stopAll(); voicebox.stop();
  if (process.platform === 'darwin') void nearby?.stop();
  else app.quit();
});
registerGracefulShutdown(app, async () => {
  quitting = true;
  grants.revokeAll();
  const shellStops = [...runningShells.values()].map(async (job) => { job.stop(); await job.done; });
  const results = await Promise.allSettled([
    llama.shutdown(), Promise.resolve().then(() => sd.stopAll()),
    Promise.resolve().then(() => nearby?.stop()), Promise.resolve().then(() => apiServer?.stop()), ...shellStops,
  ]);
  voicebox.stop(); extras.stopAll(); quickAsk?.dispose();
  for (const result of results) {
    if (result.status === 'rejected') console.error('[Atlantis] Shutdown task failed:', result.reason);
  }
});
