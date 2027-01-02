'use strict';
// Exposes the desktop capabilities to the web app as window.atlasHost. The web app checks for this object;
// when it is absent (plain browser) it uses browser APIs instead.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const inv = async (ch, ...a) => {
  const r = await ipcRenderer.invoke(ch, ...a);
  if (r && typeof r === 'object' && r.__err) throw Object.assign(new Error(r.__err.message), { code: r.__err.code });
  return r;
};
const listeners = new Map();
ipcRenderer.on('image:progress', (_e, ev) => { for (const cb of listeners.get('image:progress') || []) cb(ev); });
ipcRenderer.on('nearby:message', (_e, m) => { for (const cb of listeners.get('nearby:message') || []) cb(m); });
ipcRenderer.on('ext:event', (_e, ev) => { for (const cb of listeners.get('ext:event') || []) cb(ev); });
ipcRenderer.on('shell:data', (_e, id, chunk) => { for (const cb of listeners.get('shell:data') || []) cb(id, chunk); });
ipcRenderer.on('llama:progress', (_e, id, pct) => { for (const cb of listeners.get('llama:progress') || []) cb(id, pct); });
ipcRenderer.on('app:update-progress', (_e, fraction) => { for (const cb of listeners.get('app:update-progress') || []) cb(fraction); });
// Files opened before the page has registered a listener (a double click that launched the app) are kept and delivered later.
const waitingOpen = [];
ipcRenderer.on('app:open-file', (_e, p) => {
  const cbs = listeners.get('app:open-file');
  if (cbs && cbs.size) for (const cb of cbs) cb(p); else waitingOpen.push(p);
});
const waitingUrls = [];
ipcRenderer.on('app:open-url', (_e, url) => {
  const cbs = listeners.get('app:open-url');
  if (cbs && cbs.size) for (const cb of cbs) cb(url); else waitingUrls.push(url);
});
ipcRenderer.on('app:menu-action', (_e, action) => {
  if (typeof action === 'string' && /^[a-zA-Z]+$/.test(action)) {
    for (const cb of listeners.get('app:menu-action') || []) cb(action);
  }
});
ipcRenderer.on('app:quick-ask-open', (_e, text) => {
  if (typeof text === 'string') {
    for (const cb of listeners.get('app:quick-ask-open') || []) cb(text);
  }
});
// A request from the local API server (another program on this PC). The page answers it by id.
ipcRenderer.on('api:request', (_e, message) => {
  if (!message) return;
  const id = String(message.id || '');
  const cbs = listeners.get('api:request');
  if (!cbs || !cbs.size) {
    // No page handler is registered yet: answer at once instead of leaving the API client waiting.
    ipcRenderer.send('api:respond', id, { error: 'Atlantis is not ready to answer API requests yet. Open the app and try again.' });
    return;
  }
  const helpers = {
    sendToken: (token) => { if (typeof token === 'string' && token) ipcRenderer.send('api:token', id, token); },
    respond: (result) => ipcRenderer.send('api:respond', id, result || {}),
  };
  for (const cb of cbs) cb(message, helpers);
});
const on = (ev, cb) => {
  if (!listeners.has(ev)) listeners.set(ev, new Set());
  listeners.get(ev).add(cb);
  return () => listeners.get(ev).delete(cb);
};

contextBridge.exposeInMainWorld('atlasHost', {
  kind: 'electron',
  platform: process.platform,
  versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
  httpRequest: (url, init) => inv('http:request', url, init),
  fsRaw: {
    read: (p) => inv('fs:read', p), readRange: (p, pos, len) => inv('fs:readRange', p, pos, len), write: (p, d) => inv('fs:write', p, d),
    append: (p, d) => inv('fs:append', p, d), stat: (p) => inv('fs:stat', p), exists: (p) => inv('fs:exists', p), mkdir: (p) => inv('fs:mkdir', p),
    readdir: (p) => inv('fs:readdir', p), unlink: (p) => inv('fs:unlink', p), move: (a, b) => inv('fs:move', a, b), copy: (a, b) => inv('fs:copy', a, b),
    hash: (p, algo) => inv('fs:hash', p, algo), writerOpen: (p, keep) => inv('fs:writerOpen', p, keep), writerWrite: (id, c) => inv('fs:writerWrite', id, c),
    writerClose: (id) => inv('fs:writerClose', id), usage: () => inv('fs:usage'),
    // '#' and '?' are escaped too, so a file named "Invoice #12.pdf" is not cut at the '#'.
    fileUrl: (p) => 'atlas-file://local' + encodeURI(p.startsWith('/') ? p : '/' + p).replace(/#/g, '%23').replace(/\?/g, '%3F'),
  },
  // Code pages (playground, Python, TypeScript, previews) load from their own address instead of a srcdoc frame,
  // which would inherit this window's policy and could run no scripts (lib/sandboxPages.cjs).
  sandboxPages: { register: (html) => inv('sandbox:register', html), release: (id) => inv('sandbox:release', id) },
  pickFiles: (req) => inv('dialog:pick', req),
  pathForDroppedFile: (file) => {
    const path = webUtils.getPathForFile(file);
    if (!path) throw new Error('This dropped file has no local disk path.');
    return inv('fs:allowDroppedFile', path);
  },
  saveFile: (req) => inv('dialog:save', req),
  showItemInFolder: (p) => inv('shell:showItem', p),
  openExternal: (url) => inv('shell:openExternal', url),
  shell: { run: (req) => inv('shell:run', req), start: (req) => inv('shell:start', req), stop: (id) => inv('shell:stop', id), onData: (cb) => on('shell:data', cb), env: true },
  pickFolder: () => inv('dev:pickFolder'),
  grantFolder: (dir) => inv('dev:grantFolder', dir),
  db: { pick: () => inv('db:pick'), schema: (file) => inv('db:schema', file), preview: (file, table, page) => inv('db:preview', file, table, page), query: (file, sql, page) => inv('db:query', file, sql, page), change: (file, sql) => inv('db:change', file, sql) },
  voice: { start: (req) => inv('voice:start', req), request: (req) => inv('voice:request', req), stop: () => inv('voice:stop'), install: () => inv('voice:install'), status: () => inv('voice:status') },
  secrets: { get: (k) => inv('secrets:get', k), set: (k, v) => inv('secrets:set', k, v), remove: (k) => inv('secrets:remove', k) },
  llama: {
    capabilities: () => inv('llama:capabilities'), start: (o) => inv('llama:start', o), stop: (id) => inv('llama:stop', id),
    memory: () => inv('llama:memory'),
    onProgress: (cb) => on('llama:progress', cb),
  },
  ocr: { available: ipcRenderer.sendSync('ocr:available'), probe: (opts) => inv('ocr:probe', opts), read: (uris, opts) => inv('ocr:read', uris, opts), readDataUrl: (dataUrl) => inv('browser:ocr', dataUrl) },
  image: {
    available: ipcRenderer.sendSync('image:available'),
    probe: (api) => inv('image:probe', api), status: () => inv('image:status'), cancel: () => inv('image:cancel'),
    generate: (req) => inv('image:generate', req), onProgress: (cb) => on('image:progress', cb),
  },
  nearby: {
    available: true,
    start: () => inv('nearby:start'), stop: () => inv('nearby:stop'), invitation: () => inv('nearby:invitation'),
    pair: (uri, payload) => inv('nearby:pair', uri, payload), sync: (id, payload) => inv('nearby:sync', id, payload),
    respond: (requestId, payload) => inv('nearby:respond', requestId, payload), peers: () => inv('nearby:peers'), unpair: (id) => inv('nearby:unpair', id),
    setDeviceName: (name) => inv('nearby:setDeviceName', name), renamePeer: (id, alias) => inv('nearby:renamePeer', id, alias),
    rediscover: (id) => inv('nearby:rediscover', id),
    onMessage: (cb) => on('nearby:message', cb),
  },
  system: () => inv('system:info'),
  powerSaveBlocker: (on_) => inv('power:block', on_),
  notify: (title, body) => inv('notify', title, body),
  initialUrl: ipcRenderer.sendSync('app:initial-url'),
  version: ipcRenderer.sendSync('app:version'),
  downloadsDir: ipcRenderer.sendSync('app:downloads-dir'),
  onOpenUrl: (cb) => { const off = on('app:open-url', cb); for (const u of waitingUrls.splice(0)) cb(u); return off; },
  onMenuAction: (cb) => on('app:menu-action', cb),
  setBusy: (on_) => inv('app:busy', !!on_),
  setProgress: (f) => inv('app:progress', f),
  onOpenFile: (cb) => { const off = on('app:open-file', cb); for (const p of waitingOpen.splice(0)) cb(p); return off; },
  window: { minimize: () => inv('win:minimize'), toggleMaximize: () => inv('win:maximize'), close: () => inv('win:close'), setTitleBar: (c) => inv('win:titlebar', c) },
  // Screen control, local SearXNG and the VS Code link (lib/extras.cjs): ext('screen:look', req) and so on.
  ext: (name, req) => inv(`ext:${name}`, req), onExtEvent: (cb) => on('ext:event', cb),
  // Native approval grants (lib/grants.cjs). The main process shows its own Windows dialog; the page cannot mint a grant.
  grants: { request: (req) => inv('grant:request', req) },
  quickAsk: {
    configure: (settings) => inv('quickAsk:configure', settings),
    open: () => inv('quickAsk:open'),
    close: () => inv('quickAsk:close'),
    openInWorkspace: (text) => inv('quickAsk:openInWorkspace', text),
    onOpenInWorkspace: (cb) => on('app:quick-ask-open', cb),
  },
  update: { check: () => inv('update:check'), install: () => inv('update:install'), onProgress: (cb) => on('app:update-progress', cb) },
  api: {
    status: () => inv('api:status'), start: () => inv('api:start'), stop: () => inv('api:stop'),
    onRequest: (cb) => on('api:request', cb),
  },
});
