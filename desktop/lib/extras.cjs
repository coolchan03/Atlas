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

/** OCR lines as short text with screen x,y, so the model can read a window and click what it names. */
function ocrScreenText(result, read) {
  const w = result?.screen?.w || 0;
  const h = result?.screen?.h || 0;
  const pieces = Array.isArray(read?.lines) ? read.lines.filter((p) => p && p.text) : [];
  const lines = pieces.slice(0, 60).map((p) => {
    const cx = w ? Math.round((p.left + p.width / 2) * w) : 0;
    const cy = h ? Math.round((p.top + p.height / 2) * h) : 0;
    return cx && cy ? `${p.text} at ${cx},${cy}` : p.text;
  });
  return lines.join(' | ').slice(0, 4000);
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
  const screen = screenLib.create({ capture: () => captureScreen(electron, diskfs) });
  const lookWithText = async (req) => {
    const result = await screen.look(req);
    if (!result?.image?.path || !ocrLib.available()) return result;
    try {
      const [read] = await ocrLib.readPictures([diskfs.real(result.image.path)]);
      const text = ocrScreenText(result, read);
      if (text) result.screenText = text;
    } catch { /* OCR is extra detail; the controls and screenshot still work */ }
    return result;
  };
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
    'mcp:request': (req) => mcpStdio.request(req.server, req.payload),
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

module.exports = { register, stopAll, captureScreen, screenFrame, ocrScreenText, MAIL_CONFIG_KEY, MAIL_PASS_KEY, HOST_APPROVAL_ACTIONS };
