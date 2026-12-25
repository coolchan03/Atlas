'use strict';
/**
 * IPC for the Windows-only helpers added after the first desktop build: screen control, the local SearXNG server and the
 * VS Code link. Every channel is `ext:<name>` and returns a value or `{ __err }`, which preload turns back into a thrown error.
 * Long jobs report progress on the `ext:event` channel. main.cjs calls `register` once and `stopAll` on quit.
 */
const path = require('node:path');
const fs = require('node:fs');
const screenLib = require('./screen.cjs');
const ocrLib = require('./ocr.cjs');
const searxngLib = require('./searxng.cjs');
const vscodeLib = require('./vscode.cjs');
const mcpStdioLib = require('./mcpStdio.cjs');
const mailLib = require('./mail.cjs');
const connectedProjects = require('./connectedProjects.cjs');
const ocrProvisioning = require('./ocrProvisioning.cjs');
const screenGeometry = require('./screenGeometry.cjs');

let searx = null;
let mcpStdio = null;

/** The display's physical pixel rectangle in the Windows virtual screen (DIP bounds and size times scale factor). */
function displayPhysicalRect(d) {
  const sf = Number(d?.scaleFactor) || 1;
  const b = d?.bounds || { x: 0, y: 0, width: 0, height: 0 };
  const s = d?.size || { width: b.width || 0, height: b.height || 0 };
  return { x: Math.round((b.x || 0) * sf), y: Math.round((b.y || 0) * sf), w: Math.round((s.width || 0) * sf), h: Math.round((s.height || 0) * sf) };
}

function overlapArea(a, b) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  return Math.max(0, right - x) * Math.max(0, bottom - y);
}

/** All displays Electron reports, plus the primary one. */
function allDisplays(electron) {
  const { screen } = electron;
  const displays = typeof screen?.getAllDisplays === 'function' ? screen.getAllDisplays() : [];
  const primary = typeof screen?.getPrimaryDisplay === 'function' ? screen.getPrimaryDisplay() : displays[0];
  const list = displays.length ? displays : primary ? [primary] : [];
  return { list, primary: primary || list[0] || null };
}

/** Metadata for each display, including label, DIP bounds, physical rectangle, origin and DPI. */
function listDisplays(electron) {
  const { list, primary } = allDisplays(electron);
  return list.map((d, index) => {
    const bounds = d.bounds || { x: 0, y: 0, width: d.size?.width || 0, height: d.size?.height || 0 };
    const meta = screenGeometry.describeDisplay({ ...d, bounds, primary: !!primary && String(primary.id) === String(d.id) });
    return {
      id: d.id, label: d.label ? String(d.label) : `Display ${index + 1}`, primary: meta.primary,
      boundsDip: meta.boundsDip, physical: meta.physical, origin: meta.origin, scaleFactor: meta.scaleFactor, dpi: meta.dpi,
    };
  });
}

/** The display the caller explicitly chose. Fails closed when that display is no longer connected. */
function explicitDisplay(electron, displayId) {
  const { list } = allDisplays(electron);
  const chosen = list.find((d) => String(d.id) === String(displayId));
  if (!chosen) throw Object.assign(new Error('The chosen display is not connected. Choose a display again.'), { code: 'DISPLAY_NOT_FOUND' });
  return chosen;
}

/** The display holding the active window from the last look, or the primary display when there is no window rectangle. */
function chooseDisplay(electron, look) {
  const { list, primary } = allDisplays(electron);
  const wb = look?.windowBounds;
  if (wb && wb.w > 0 && wb.h > 0 && list.length > 1) {
    let best = null;
    let bestArea = 0;
    for (const d of list) {
      const area = overlapArea(wb, displayPhysicalRect(d));
      if (area > bestArea) { bestArea = area; best = d; }
    }
    if (best) return best;
  }
  return primary || list[0] || null;
}

/**
 * A screenshot of the display with the active window, saved under the data folder. Reports the display id, its physical
 * rectangle and origin so OCR points map back to the same screen coordinates as click and element points.
 */
async function captureScreen(electron, diskfs, look = null) {
  const { desktopCapturer } = electron;
  const d = chooseDisplay(electron, look);
  if (!d) return null;
  const phys = displayPhysicalRect(d);
  if (!phys.w || !phys.h) return null;
  const scale = Math.min(1, 1920 / phys.w);
  const size = { width: Math.max(1, Math.round(phys.w * scale)), height: Math.max(1, Math.round(phys.h * scale)) };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
  // Never fall back to a different monitor's source: capturing the wrong display is worse than failing.
  const src = sources.find((s) => String(s.display_id) === String(d.id)) || (sources.length === 1 && !sources[0].display_id ? sources[0] : null);
  if (!src) return null;
  const virtual = `/atlas/screens/screen-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
  const real = diskfs.real(virtual);
  fs.mkdirSync(path.dirname(real), { recursive: true });
  fs.writeFileSync(real, src.thumbnail.toPNG());
  const context = screenGeometry.describeDisplay({ ...d, bounds: d.bounds || { x: 0, y: 0, width: d.size?.width || 0, height: d.size?.height || 0 } });
  const capture = {
    path: virtual, width: size.width, height: size.height, scale, displayId: d.id, displayPhysical: phys, origin: { x: phys.x, y: phys.y },
    scaleFactor: context.scaleFactor, dpi: context.dpi, boundsDip: context.boundsDip, displayLabel: context.label || '',
    capturedAt: Date.now(), displays: listDisplays(electron),
  };
  const described = screenGeometry.describeCapture(capture);
  return described ? { ...capture, provenance: described.provenance, geometryVersion: described.geometryVersion } : capture;
}

/**
 * One frame of the main screen for a video call where the person chose to show their screen. Saved as a JPEG under the
 * cache (the app deletes it once the model has used it), with a small preview for the call window. `previewOnly` skips the file.
 */
async function screenFrame(electron, diskfs, req = {}) {
  const { desktopCapturer } = electron;
  const { list, primary } = allDisplays(electron);
  const wantedId = req.displayId !== undefined && req.displayId !== null && req.displayId !== '';
  if (!wantedId && list.length > 1) {
    throw Object.assign(new Error('Choose which display to share before sending a screen frame.'), { code: 'DISPLAY_REQUIRED' });
  }
  const d = wantedId ? explicitDisplay(electron, req.displayId) : primary;
  if (!d) return null;
  const sf = Number(d.scaleFactor) || 1;
  const width = Number(d.size?.width) || 0;
  const height = Number(d.size?.height) || 0;
  if (!width || !height) return null;
  const scale = Math.min(1, 1280 / (width * sf));
  const size = { width: Math.max(1, Math.round(width * sf * scale)), height: Math.max(1, Math.round(height * sf * scale)) };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
  const src = sources.find((s) => String(s.display_id) === String(d.id)) || (sources.length === 1 && !sources[0].display_id ? sources[0] : null);
  if (!src) return null;
  const meta = screenGeometry.describeDisplay({ ...d, bounds: d.bounds || { x: 0, y: 0, width, height } });
  const info = { displayId: d.id, displayLabel: d.label || '', displayPhysical: meta.physical, origin: meta.origin, boundsDip: meta.boundsDip, scaleFactor: meta.scaleFactor, dpi: meta.dpi };
  const preview = src.thumbnail.resize({ width: 480 }).toDataURL();
  if (req.previewOnly) return { preview, ...info };
  const virtual = `/atlas/cache/live-frames/screen-${Date.now()}.jpg`;
  const real = diskfs.real(virtual);
  fs.mkdirSync(path.dirname(real), { recursive: true });
  fs.writeFileSync(real, src.thumbnail.toJPEG(80));
  return { path: virtual, preview, ...info };
}

/** OCR lines as short text with screen x,y, mapped through the captured display's physical rectangle and origin. */
function ocrScreenText(result, read) {
  const area = result?.image?.displayPhysical || result?.screen || null;
  const w = area?.w || 0;
  const h = area?.h || 0;
  const ox = area?.x || 0;
  const oy = area?.y || 0;
  const pieces = Array.isArray(read?.lines) ? read.lines.filter((p) => p && p.text) : [];
  const lines = pieces.slice(0, 60).map((p) => {
    if (!w || !h) return p.text;
    const cx = Math.round(ox + (p.left + p.width / 2) * w);
    const cy = Math.round(oy + (p.top + p.height / 2) * h);
    return `${p.text} at ${cx},${cy}`;
  });
  return lines.join(' | ').slice(0, 4000);
}

/**
 * Adds a structured OCR result to a screen look. The result always says what happened: ok, unavailable (with the
 * reason from the probe) or error. A failed read is never hidden, and no text is claimed when none was found.
 */
async function readScreenText(result, ocr = ocrLib, realPath = (p) => p) {
  const engine = 'windows-media-ocr';
  if (!result?.image?.path) {
    return { ...result, ocr: { status: 'unavailable', engine, error: 'No screenshot was captured.' } };
  }
  let ready;
  try {
    ready = await ocr.probe();
  } catch (error) {
    ready = { ok: false, error: String(error && error.message || error) };
  }
  if (!ready || !ready.ok) {
    return { ...result, ocr: { status: 'unavailable', engine: ready?.engine || engine, error: String(ready?.error || 'Windows text recognition is not available.') } };
  }
  try {
    const [read] = await ocr.readPictures([realPath(result.image.path)], { language: ready.language || '' });
    if (!read || read.error) throw new Error(read?.error || 'The screenshot text could not be read.');
    const text = ocrScreenText(result, read);
    const lines = Array.isArray(read.lines) ? read.lines.length : 0;
    return { ...result, ...(text ? { screenText: text } : {}), ocr: { status: 'ok', engine: ready.engine || engine, language: ready.language || '', lines, textFound: !!text } };
  } catch (error) {
    return { ...result, ocr: { status: 'error', engine: ready.engine || engine, language: ready.language || '', error: String(error && error.message || error) } };
  }
}

const MAIL_CONFIG_KEY = 'mail.config';
const MAIL_PASS_KEY = 'mail.password';

/**
 * Extra channels that act on the PC or the outside world and therefore need a native, single-use approval grant
 * (audit D02/N17, lib/grants.cjs). `screen:frame` is the video-call preview/frame path: a native approval opens a
 * bounded 2-minute screen-sharing session for that sender so every frame is not a new prompt (audit N17). The
 * renderer's own `approved` flag is ignored: the host sets it only after the grant is consumed.
 */
const HOST_APPROVAL_ACTIONS = {
  'screen:look': 'screen:look', 'screen:click': 'screen:click', 'screen:type': 'screen:type', 'screen:key': 'screen:key',
  'screen:scroll': 'screen:scroll', 'screen:drag': 'screen:drag', 'screen:launch': 'screen:launch', 'screen:focus': 'screen:focus',
  'screen:wait': 'screen:wait', 'screen:frame': 'screen:frame', 'file:open': 'file:open', 'mail:send': 'mail:send', 'vscode:open': 'vscode:open',
  'connected:save': 'connected:save', 'connected:remove': 'connected:remove', 'ocr:provision': 'ocr:provision',
};
const SCREEN_APPROVAL_ACTION = /^screen:(look|click|type|key|scroll|drag|launch|focus|wait)$/;
const FRAME_SESSION_MS = 2 * 60 * 1000;

function register({ ipcMain, electron, diskfs, userData, send, secrets, grants, isTrustedSender }) {
  let frameSession = null;
  const secretStore = secrets || { get: () => null, set: () => { throw new Error('The secrets store is not ready.'); }, remove: () => {} };
  const mailConfig = () => {
    const raw = secretStore.get(MAIL_CONFIG_KEY);
    if (!raw) return null;
    try { return mailLib.validateConfig(JSON.parse(raw)); } catch { return null; }
  };
  const mailAuth = () => {
    const config = mailConfig();
    if (!config) throw new Error('No email account is connected yet. Open Coding rules, then Email account, and add your address and app password.');
    const password = secretStore.get(MAIL_PASS_KEY);
    if (!password) throw new Error('Add your mail app password under Coding rules, then Email account.');
    return { config, password };
  };
  // Protected connected-project decisions are appended to a small local audit file; secrets and raw arguments are never written.
  connectedProjects.setAuditSink((record) => {
    try { fs.appendFileSync(path.join(userData, 'connected-projects-audit.jsonl'), `${JSON.stringify(record)}\n`, 'utf8'); } catch { /* audit writes must not open access */ }
  });
  const screen = screenLib.create({ capture: (current) => captureScreen(electron, diskfs, current) });
  const lookWithText = async (req) => readScreenText(await screen.look(req), ocrLib, (p) => diskfs.real(p));
  searx = searxngLib.create({ dir: path.join(userData, 'searxng'), onLog: (line) => send('ext:event', { kind: 'searxng', line }) });
  mcpStdio = mcpStdioLib.create();
  const handlers = {
    'screen:look': (req) => lookWithText(req),
    'screen:click': (req) => screen.click(req),
    'screen:type': (req) => screen.type(req),
    'screen:key': (req) => screen.key(req),
    'screen:scroll': (req) => screen.scroll(req),
    'screen:drag': (req) => screen.drag(req),
    'screen:launch': (req) => screen.launch(req),
    'screen:focus': (req) => screen.focus(req),
    'screen:wait': (req) => screen.wait(req),
    'screen:frame': (req) => screenFrame(electron, diskfs, req),
    'screen:displays': () => listDisplays(electron),
    // Open a file or folder in its own Windows app (Word, Excel, Notepad, Explorer). Only paths the file layer allows.
    'file:open': async (req) => {
      const virtual = typeof req.path === 'string' ? req.path.trim() : '';
      if (!virtual) throw new Error('Give a file or folder to open.');
      const target = diskfs.real(virtual);
      const problem = await electron.shell.openPath(target);
      if (problem) throw new Error(problem);
      return { opened: target };
    },
    'searxng:status': () => searx.status(),
    'searxng:install': () => searx.install(),
    'searxng:start': () => searx.start(),
    'searxng:stop': () => searx.stop(),
    'vscode:find': () => vscodeLib.find(),
    'vscode:open': (req) => vscodeLib.open({ ...req, real: diskfs.real }),
    'mcp:request': (req) => {
      // Protected accounting connections (Aera, Taxora) allow read and proposal MCP calls only, and every decision is audited.
      connectedProjects.authorizeMcp(req.server, req.payload, { principal: req.principal, client: req.client || 'mcp' });
      return mcpStdio.request(req.server, req.payload);
    },
    'connected:list': () => connectedProjects.list(),
    'connected:audit': () => connectedProjects.getAudit(),
    'connected:save': (req) => ({ project: connectedProjects.register({ id: req.id, name: req.name, kind: req.kind, root: req.root, mcp: req.mcp }), projects: connectedProjects.list() }),
    'connected:remove': (req) => { const removed = connectedProjects.remove(String(req.id || '')); return { removed, projects: connectedProjects.list() }; },
    'ocr:provisioning': (req) => ocrProvisioning.readiness({ probe: () => ocrLib.probe({ language: req.language || '' }), cacheDir: path.join(userData, 'ocr-packages'), engineId: req.engine }),
    'ocr:provision': (req) => ocrProvisioning.provision({ consent: req.consent === true, cacheDir: path.join(userData, 'ocr-packages'), engineId: req.engine }),
    'mail:status': () => { const account = mailConfig(); return account ? { configured: true, account, hasPassword: !!secretStore.get(MAIL_PASS_KEY) } : { configured: false }; },
    'mail:save': (req) => {
      const clean = mailLib.validateConfig(req);
      const typed = typeof req.password === 'string' ? req.password.trim() : '';
      const password = typed || secretStore.get(MAIL_PASS_KEY);
      if (!password) throw new Error('Enter your app password.');
      secretStore.set(MAIL_CONFIG_KEY, JSON.stringify(clean));
      secretStore.set(MAIL_PASS_KEY, password);
      return { ok: true, account: clean, hasPassword: true };
    },
    'mail:clear': () => { secretStore.remove(MAIL_CONFIG_KEY); secretStore.remove(MAIL_PASS_KEY); return { ok: true }; },
    'mail:test': async () => { const { config, password } = mailAuth(); return mailLib.imapCheck({ config, password }); },
    'mail:list': async (req) => { const { config, password } = mailAuth(); return mailLib.imapList({ config, password, query: req.query || '', limit: req.limit, unreadOnly: !!req.unreadOnly }); },
    'mail:read': async (req) => { const { config, password } = mailAuth(); return mailLib.imapRead({ config, password, uid: req.uid }); },
    'mail:send': async (req) => { const { config, password } = mailAuth(); return mailLib.smtpSend({ config, password, to: req.to, cc: req.cc, subject: req.subject, body: req.body, inReplyTo: req.inReplyTo, references: req.references }); },
  };
  for (const [name, fn] of Object.entries(handlers)) {
    ipcMain.handle(`ext:${name}`, async (e, rawReq) => {
      try {
        let req = rawReq && typeof rawReq === 'object' ? rawReq : {};
        const action = HOST_APPROVAL_ACTIONS[name];
        if (name === 'screen:frame') {
          if (typeof isTrustedSender === 'function' && !isTrustedSender(e)) throw new Error('Only the Atlantis window can ask for this action.');
          const senderId = e && e.sender ? e.sender.id : undefined;
          if (!frameSession || frameSession.senderId !== senderId || frameSession.until <= Date.now()) {
            if (!grants || typeof grants.authorize !== 'function') throw new Error('Host approvals are not ready, so the action was not run.');
            await grants.authorize({ action: 'screen:frame', params: req, senderId, grantId: req.grantId });
            frameSession = { senderId, until: Date.now() + FRAME_SESSION_MS };
          }
          return await fn(req);
        }
        if (action) {
          if (typeof isTrustedSender === 'function' && !isTrustedSender(e)) throw new Error('Only the Atlantis window can ask for this action.');
          const screenAction = SCREEN_APPROVAL_ACTION.test(name);
          // Screen control turned off in settings is refused by screen.cjs without a dialog. Everything else asks first.
          if (!screenAction || req.enabled === true) {
            if (!grants || typeof grants.authorize !== 'function') throw new Error('Host approvals are not ready, so the action was not run.');
            await grants.authorize({ action, params: req, senderId: e && e.sender ? e.sender.id : undefined, grantId: req.grantId });
            if (screenAction) req = { ...req, approved: true };
          }
        }
        return await fn(req);
      } catch (err) {
        return { __err: { message: String(err && err.message || err), code: err && err.code } };
      }
    });
  }
  // The Windows app sets local SearXNG up by itself on first run, so search works without a manual step.
  if (process.platform === 'win32' && process.env.ATLAS_SELFTEST !== '1' && process.env.ATLAS_NO_AUTO_INSTALL !== '1' && !secretStore.__testNoAutoInstall) {
    void searx.autoInstall().catch(() => {});
  }
}

function stopAll() {
  try { searx?.stop(); } catch { /* already stopped */ }
  try { mcpStdio?.stopAll(); } catch { /* already stopped */ }
}

module.exports = { register, stopAll, captureScreen, screenFrame, listDisplays, explicitDisplay, ocrScreenText, readScreenText, displayPhysicalRect, chooseDisplay, MAIL_CONFIG_KEY, MAIL_PASS_KEY, HOST_APPROVAL_ACTIONS, connectedProjects, ocrProvisioning };
