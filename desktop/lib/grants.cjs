'use strict';
/**
 * Native approval grants for OS actions on the Windows host (audit D02).
 *
 * The renderer is not a trust boundary: it can send `approved: true` or any token it likes, but it cannot mint a grant.
 * A grant is made here, in the main process, only after the person answers a native Windows dialog that this module
 * fills in from the request. Each grant is single-use, short-lived, tied to one sender (one webContents), one action
 * and one exact set of parameters. Changing a command, folder, screen target or recipient makes the grant invalid.
 *
 * Two flows are supported:
 * - authorize({ action, params, senderId, grantId }): an endpoint calls this. With a valid grantId it consumes that
 *   grant and runs. With no grantId it asks the person now (native dialog), makes a one-time grant and consumes it.
 * - issue({ action, params, senderId }): the host approval flow asks the person now and returns a one-time grantId
 *   (available to the page through the `grant:request` channel for callers that want to ask first).
 *
 * Only actions listed in ACTIONS can be approved. Dialog text is built here from fixed words and clipped copies of
 * the parameters, never from a title or message supplied by the renderer.
 */
const crypto = require('node:crypto');

const DEFAULT_TTL_MS = 2 * 60 * 1000;
const MAX_GRANTS = 500;
const MAX_DETAIL_CHARS = 1800;
const MAX_VALUE_CHARS = 700;
const IGNORED_KEYS = new Set(['approved', 'enabled', 'grantId', 'id']);

/** Actions the native host can approve. Keep in step with the IPC endpoints that call authorize(). */
const ACTIONS = new Set([
  'shell:run', 'shell:start',
  'screen:click', 'screen:type', 'screen:key', 'screen:scroll', 'screen:drag',
  'screen:launch', 'screen:focus', 'screen:window', 'screen:clipboard', 'screen:frame',
  'file:open', 'mail:send', 'vscode:open', 'voice:start',
  'connected:save', 'connected:remove', 'ocr:provision',
]);

/** A short, single-line, control-character-free copy of a value for a dialog. */
function clean(value, max = MAX_VALUE_CHARS) {
  const text = String(value ?? '').replace(/[\x00-\x1f\x7f]/g, (c) => (c === '\n' || c === '\r' || c === '\t' ? ' ' : '')).replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

function list(value) {
  if (Array.isArray(value)) return value.filter((v) => typeof v === 'string' || typeof v === 'number').map((v) => clean(v, 260)).join(', ');
  return value === undefined || value === null || value === '' ? '' : clean(value, 260);
}

/** Host-written description of one action: what the person is agreeing to. Never uses renderer-written dialog text. */
function describeAction(action, rawParams) {
  const p = rawParams && typeof rawParams === 'object' ? rawParams : {};
  const command = clean(p.command, 900);
  const cwd = clean(p.cwd, 260);
  const folders = list(p.folders);
  switch (action) {
    case 'shell:run':
    case 'shell:start':
      return {
        title: 'Run this command on this PC?',
        detail: [
          `Command:\n${command || '(empty)'}`,
          `Folder:\n${cwd || '(home folder)'}`,
          folders ? `Allowed folders: ${folders}` : 'Allowed folders: no limit was set in the app.',
          'Atlantis will run it in PowerShell inside a Windows job and AppContainer sandbox with memory, CPU, process-count and time limits. The container can use only the trusted folders shown above (the working folder when no list is set) plus a private temp folder; system folders stay readable through Windows. Commands that wipe drives, change security settings or shut down the PC are refused.',
        ].join('\n\n'),
      };
    case 'screen:look':
      return { title: 'Let Atlantis look at the screen?', detail: 'Atlantis will read the controls and text of the active window and can save a screenshot in its own data folder.' };
    case 'screen:click':
      return {
        title: 'Click on the screen?',
        detail: p.element !== undefined && p.element !== null && p.element !== ''
          ? `Atlantis will click control number ${clean(p.element, 20)} from the last look with the ${p.button === 'right' ? 'right' : p.button === 'middle' ? 'middle' : 'left'} button.`
          : `Atlantis will click the point ${clean(p.x, 20)}, ${clean(p.y, 20)} with the ${p.button === 'right' ? 'right' : p.button === 'middle' ? 'middle' : 'left'} button.`,
      };
    case 'screen:type':
      return { title: 'Type into the focused window?', detail: `Atlantis will type ${clean(p.text, 2000).length} characters into whichever app has the focus:\n\n${clean(p.text, 240)}` };
    case 'screen:key':
      return { title: 'Press keys in the focused window?', detail: `Atlantis will press: ${clean(p.combo ?? p.keys, 80)}` };
    case 'screen:scroll':
      return { title: 'Scroll the screen?', detail: `Atlantis will scroll ${p.direction === 'up' ? 'up' : 'down'} ${clean(p.times ?? 3, 10)} notches.` };
    case 'screen:drag':
      return { title: 'Drag on the screen?', detail: `Atlantis will drag from ${clean(p.fromX, 12)}, ${clean(p.fromY, 12)} to ${clean(p.toX, 12)}, ${clean(p.toY, 12)}.` };
    case 'screen:launch': {
      const args = list(p.args);
      const folder = clean(p.workingFolder, 500);
      return {
        title: 'Open this on this PC?',
        detail: [`Atlantis will ask Windows to open:\n\n${clean(p.target, 500)}`, args ? `Arguments:\n${args}` : '', folder ? `Working folder:\n${folder}` : ''].filter(Boolean).join('\n\n'),
      };
    }
    case 'screen:focus':
      return { title: 'Switch to another window?', detail: `Atlantis will bring window number ${clean(p.window, 12)} from the last look to the front.` };
    case 'screen:wait':
      return { title: 'Wait on the screen?', detail: `Atlantis will wait ${clean(p.seconds ?? 1, 12)} seconds, then look at the screen.` };
    case 'screen:window': {
      const act = clean(p.action, 20);
      const target = p.window !== undefined && p.window !== null && p.window !== ''
        ? `window number ${clean(p.window, 12)} from the last look`
        : 'the active window';
      const position = p.x !== undefined && p.x !== null && p.x !== '' ? ` Position ${clean(p.x, 12)}, ${clean(p.y, 12)}.` : '';
      const size = p.width !== undefined && p.width !== null && p.width !== '' ? ` Size ${clean(p.width, 12)} by ${clean(p.height, 12)}.` : '';
      return {
        title: 'Change a window on this PC?',
        detail: `Atlantis will ${act === 'set-bounds' ? 'move and resize' : act || 'change'} ${target}.${position}${size}`,
      };
    }
    case 'screen:clipboard':
      return p.action === 'get'
        ? { title: 'Read the clipboard?', detail: 'Atlantis will read the text on the Windows clipboard.' }
        : { title: 'Change the clipboard?', detail: `Atlantis will put ${String(p.text ?? '').length} characters on the clipboard:\n\n${clean(p.text, 240)}` };
    case 'screen:frame':
      return { title: 'Share your screen with Atlantis?', detail: 'Atlantis will capture a small screen preview and one frame for the video call. Screen sharing in this call stops after 2 minutes and asks again after that.' };
    case 'file:open':
      return { title: 'Open this file or folder?', detail: `Atlantis will open it in its Windows app:\n\n${clean(p.path, 600)}` };
    case 'vscode:open':
      return { title: 'Open this path in VS Code?', detail: `Atlantis will open:\n\n${clean(p.path, 600)}` };
    case 'mail:send':
      return {
        title: 'Send this email?',
        detail: [
          `To: ${list(p.to) || '(none)'}`, `Cc: ${list(p.cc) || '(none)'}`, `Subject: ${clean(p.subject, 300) || '(none)'}`,
          `Message:\n${clean(p.body, 500)}`,
          'This sends the message from your connected mailbox.',
        ].join('\n\n'),
      };
    case 'connected:save':
      return {
        title: 'Connect a protected project?',
        detail: `Atlantis will mark "${clean(p.name, 120) || 'this project'}" (${clean(p.kind, 40) || 'project'}) at:\n\n${clean(p.root, 600)}\n\nBroad shell, file and database tools will be blocked from this folder. Only approved read and proposal calls through its local connection are allowed. The accounting app still asks before any change is posted.`,
      };
    case 'connected:remove':
      return { title: 'Remove this protected project connection?', detail: `Atlantis will stop protecting the connected project ${clean(p.id, 80) || '(unknown)'} at ${clean(p.root, 600) || 'its folder'}. Broad tools could reach it again.` };
    case 'ocr:provision':
      return { title: 'Download the local OCR package?', detail: `Atlantis will download the local text-recognition package ${clean(p.engine || 'selected package', 80)} to its data folder, check its size and SHA-256, and keep it for offline use. No screen or document data is uploaded.` };
    case 'voice:start':
      return { title: 'Start the voice service?', detail: `Atlantis will start:\n\n${clean(p.command, 400) || '(default voice program)'} ${list(Array.isArray(p.args) ? p.args : [])}\n\nData folder:\n${clean(p.dataDir, 500) || '(the Atlantis voice folder)'}` };
    default:
      throw grantError('This action cannot be approved by the host.', 'APPROVAL_UNSUPPORTED');
  }
}

function grantError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/** Stable canonical form: sorted keys, ignored UI fields removed, so the same action and inputs give the same print. */
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (IGNORED_KEYS.has(key)) continue;
      const item = value[key];
      if (item === undefined) continue;
      out[key] = canonical(item);
    }
    return out;
  }
  return value;
}

function fingerprint(action, params) {
  return crypto.createHash('sha256').update(`${action}\n${JSON.stringify(canonical(params))}`).digest('hex');
}

function clipDetail(text) {
  return text.length > MAX_DETAIL_CHARS ? `${text.slice(0, MAX_DETAIL_CHARS)}\n\n[more details left out]` : text;
}

// Screen actions one "Allow for this task" answer can cover. Reading or changing the clipboard, sharing frames, sending
// mail, running commands and opening a program with arguments keep their own prompt every time.
const TASK_ACTIONS = new Set(['screen:click', 'screen:type', 'screen:key', 'screen:scroll', 'screen:drag', 'screen:focus', 'screen:window', 'screen:launch']);
const TASK_TTL_MS = 15 * 60 * 1000;

/** The key of a task approval, or '' when this request must always be asked about. */
function taskKey(action, params, senderId) {
  const lease = typeof params?.leaseId === 'string' ? params.leaseId : '';
  if (!lease || !TASK_ACTIONS.has(action)) return '';
  if (action === 'screen:launch' && params.args !== undefined && params.args !== null && params.args.length) return '';
  return `${senderId}|${lease}`;
}

/**
 * Makes the grant store. `confirm({ action, title, detail })` must show a native prompt and resolve true only when the
 * person chose to allow it. `now` lets tests control the clock.
 */
function createGrants({ confirm, now = Date.now, ttlMs = DEFAULT_TTL_MS } = {}) {
  const grants = new Map();
  const taskApprovals = new Map();
  let promptQueue = Promise.resolve();

  function prune() {
    const at = now();
    for (const [id, grant] of grants) {
      if (grant.used || grant.expiresAt <= at) grants.delete(id);
    }
    // Bound memory if many grants are waiting: drop the oldest.
    while (grants.size > MAX_GRANTS) grants.delete(grants.keys().next().value);
  }

  function addGrantsMap(action, params, senderId, at) {
    const grant = {
      id: crypto.randomBytes(24).toString('hex'),
      action,
      fingerprint: fingerprint(action, params),
      senderId,
      expiresAt: at + ttlMs,
      used: false,
    };
    grants.set(grant.id, grant);
    return grant;
  }

  /** Asks the person with a native dialog. Prompts run one at a time so two dialogs never overlap. */
  function ask(description) {
    if (typeof confirm !== 'function') return Promise.resolve(false);
    const run = async () => {
      try {
        const answer = await confirm({ action: description.action, title: description.title, detail: clipDetail(description.detail), ...(description.allowTask ? { allowTask: true } : {}) });
        return answer === true || (description.allowTask && answer === 'task') ? answer : false;
      } catch { return false; }
    };
    const next = promptQueue.then(run, run);
    promptQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  function checkAction(action) {
    if (typeof action !== 'string' || !ACTIONS.has(action)) throw grantError('This action cannot be approved by the host.', 'APPROVAL_UNSUPPORTED');
  }

  function checkSender(senderId) {
    if (typeof senderId !== 'string' && typeof senderId !== 'number') {
      throw grantError('The sender of this action is not known.', 'APPROVAL_UNSUPPORTED');
    }
  }

  /** Asks the person now and returns one unused single-use grant. */
  async function issue({ action, params = {}, senderId } = {}) {
    prune();
    checkAction(action);
    checkSender(senderId);
    const description = { ...describeAction(action, params), action };
    if (!(await ask(description))) throw grantError('The person did not allow this action.', 'APPROVAL_DENIED');
    return addGrantsMap(action, params, senderId, now());
  }

  /**
   * Allows one action. A supplied grantId must be a real, unused, unexpired grant for the same sender, action and
   * exact inputs; otherwise the request is refused (no fallback prompt for a forged token). Without a grantId the
   * person is asked now and a one-time grant is made and consumed at once.
   */
  async function authorize({ action, params = {}, senderId, grantId } = {}) {
    prune();
    checkAction(action);
    checkSender(senderId);
    const task = taskKey(action, params, senderId);
    if (task && (taskApprovals.get(task) || 0) > now()) return { action, scope: 'task', expiresAt: taskApprovals.get(task) };
    if (grantId !== undefined && grantId !== null && grantId !== '') {
      const grant = typeof grantId === 'string' ? grants.get(grantId) : undefined;
      if (!grant || grant.used || grant.expiresAt <= now() || grant.senderId !== senderId
        || grant.action !== action || grant.fingerprint !== fingerprint(action, params)) {
        throw grantError('That approval is not valid for this action. Ask again so the person can approve it.', 'APPROVAL_INVALID');
      }
      grant.used = true;
      grants.delete(grant.id);
      return { grantId: grant.id, action, expiresAt: grant.expiresAt };
    }
    const description = { ...describeAction(action, params), action, ...(task ? { allowTask: true } : {}) };
    const answer = await ask(description);
    if (!answer) throw grantError('The person did not allow this action.', 'APPROVAL_DENIED');
    if (answer === 'task') taskApprovals.set(task, now() + TASK_TTL_MS);
    const grant = addGrantsMap(action, params, senderId, now());
    grant.used = true;
    grants.delete(grant.id);
    return { grantId: grant.id, action, expiresAt: grant.expiresAt };
  }

  function revokeAll() { grants.clear(); taskApprovals.clear(); }
  /** Ends one task's standing yes (its screen lease was released or cancelled). */
  function endTask(senderId, leaseId) { taskApprovals.delete(`${senderId}|${leaseId}`); }
  function pendingCount() { prune(); return grants.size; }

  return { issue, authorize, revokeAll, endTask, pendingCount };
}

module.exports = { createGrants, describeAction, fingerprint, canonical, clean, ACTIONS, DEFAULT_TTL_MS, IGNORED_KEYS };
