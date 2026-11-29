'use strict';
// The rules for letting the AI act on this PC. They live in the main process, not in the page, so text the AI read on a web page
// cannot talk its way past them. Control is OFF until the person switches it on from the Control menu (every launch starts off).
// Looking (a screenshot, the window list, the clipboard, reading a page) can be allowed for the rest of the session after one yes.
// Doing (running a command, typing, clicking, opening, writing the clipboard) asks every single time and shows exactly what will happen.
// One shortcut (Ctrl+Alt+Shift+X) stops everything running and switches control off. Every request, allowed or refused, is logged.

const path = require('node:path');
const ABSOLUTE = /^(?:[a-zA-Z]:[\\/]|\\\\|\/)/; // C:\\..., \\\\server\\..., or / (the last for tests and other systems)
const LOOKING = new Set(['system.tasks', 'system.network', 'system.startup', 'apps.installed', 'screen.capture', 'windows.list', 'mouse.position', 'clipboard.read', 'browser.read', 'browser.screenshot', 'system.info', 'processes.list', 'system.which']);
const KNOWN = new Set([
  ...LOOKING, 'shell.run', 'windows.focus', 'mouse.move', 'mouse.click', 'mouse.scroll', 'keys.type', 'keys.press', 'clipboard.write',
  'open.target', 'browser.open', 'browser.click', 'browser.type', 'browser.close',
  'notify', 'files.list', 'files.read', // reading a file or folder asks each time: which path is the point, so one yes cannot cover them all
  'processes.stop', 'apps.launch', 'files.write', 'files.trash', 'power.lock', 'power.sleep', 'audio.volume', 'skill.run',
  'files.scan', 'files.find', 'files.plan', 'files.organize', 'files.undo', 'files.zip', 'files.unzip', 'windows.arrange', 'system.tasks', // the organizer: looking at a folder asks each time (the path is the point); moving shows the whole plan

]);
const MAX_LOG = 500;
// What the person is shown is exactly what runs: these are the longest values an action may carry, and the question shows each IN FULL
// (a request longer than this is refused, never shown cut off).
const MAX = { command: 2000, typed: 2000, clipboard: 5000, fileText: 5000, browserText: 1000, args: 1000, target: 1000, script: 8000, path: 500 };

/** A path as it will really be used (dots and doubled separators resolved), so the question and the action name the same place. */
const shown = (p) => path.resolve(String(p ?? ''));

/** One line saying what an action will do, written for the person to read before they agree. */
function describe(action, args = {}) {
  const q = (v) => JSON.stringify(String(v ?? ''));
  switch (action) {
    case 'shell.run': return `Run this command${args.shell === 'cmd' ? ' (cmd)' : ' (PowerShell)'}${args.cwd ? ` in ${q(args.cwd)}` : ''}:\n${String(args.command ?? '')}`;
    case 'screen.capture': return 'Take a picture of your screen.';
    case 'windows.list': return 'List the windows that are open.';
    case 'windows.focus': return `Bring the window titled ${q(args.title)} to the front.`;
    case 'mouse.position': return 'Read where the mouse pointer is.';
    case 'mouse.move': return `Move the mouse pointer to ${Number(args.x)}, ${Number(args.y)}.`;
    case 'mouse.click': return `${args.double ? 'Double-click' : 'Click'} the ${args.button === 'right' ? 'right' : 'left'} mouse button${args.x === undefined ? ' where the pointer is' : ` at ${Number(args.x)}, ${Number(args.y)}`}.`;
    case 'mouse.scroll': return `Scroll the mouse wheel by ${Number(args.amount)}.`;
    case 'keys.type': return `Type this text into whatever has focus:\n${q(args.text)}`;
    case 'keys.press': return `Press the keys ${q(args.keys)}.`;
    case 'clipboard.read': return 'Read what is on the clipboard.';
    case 'clipboard.write': return `Put this on the clipboard:\n${q(args.text)}`;
    case 'open.target': return `Open ${q(args.target)} with its usual app.`;
    case 'browser.open': return `Open this page in the Atlas browser window: ${q(args.url)}`;
    case 'browser.read': return 'Read the text of the page in the Atlas browser window.';
    case 'browser.screenshot': return 'Take a picture of the Atlas browser window.';
    case 'browser.click': return `Click ${q(args.selector || args.text, 200)} on the page.`;
    case 'browser.type': return `Type ${q(args.text)} into ${q(args.selector)} on the page.`;
    case 'browser.close': return 'Close the Atlas browser window.';
    case 'system.info': return 'Read this PC\'s details: processor, memory, disks, battery and graphics card.';
    case 'system.which': return `Check whether the program ${q(args.program)} is installed.`;
    case 'processes.list': return 'List the programs that are running.';
    case 'processes.stop': return `Stop the running program ${args.pid ? `with id ${Number(args.pid)}` : q(args.name)}. Unsaved work in it is lost.`;
    case 'apps.launch': return `Start the program ${q(args.name)}${args.args ? ` with ${q(args.args)}` : ''}.`;
    case 'files.list': return `List the files in ${q(shown(args.path))}.`;
    case 'files.read': return `Read the file ${q(shown(args.path))}.`;
    case 'files.write': return `${args.append ? 'Add to' : 'Write'} the file ${q(shown(args.path))}${args.append ? '' : ' (replacing it if it exists)'}:\n${q(args.text)}`;
    case 'files.trash': return `Move ${q(shown(args.path))} to the Recycle Bin.`;
    case 'power.lock': return 'Lock this PC.';
    case 'power.sleep': return 'Put this PC to sleep.';
    case 'system.network': return 'Read this PC\'s network details (adapters, addresses, link speed).';
    case 'system.startup': return 'List the programs that start with Windows.';
    case 'apps.installed': return 'List the programs installed on this PC.';
    case 'files.scan': return `Look through ${q(shown(args.path))} and everything in it: counts and sizes by kind, the biggest and oldest files. Nothing is changed.`;
    case 'files.find': return `Search ${q(shown(args.path))} for files${args.name ? ` named like ${q(args.name)}` : ''}${args.extensions ? ` of type ${q([].concat(args.extensions).join(', '))}` : ''}${args.minMB ? ` over ${Number(args.minMB)} MB` : ''}${args.olderThanDays ? ` not changed for ${Number(args.olderThanDays)} days` : ''}. Nothing is changed.`;
    case 'files.plan': return `Work out how the files ${args.deep ? 'in' : 'directly in'} ${q(shown(args.path))} would be sorted (${String(args.by || 'type')}). This only makes a plan; no file is moved.`;
    case 'files.organize': return String(args.summary || 'Move the files of the plan.');
    case 'files.zip': return `Pack ${q(shown(args.path))} into the zip file ${q(shown(args.to || `${args.path}.zip`))}. Nothing is deleted; an existing zip with that name is not replaced.`;
    case 'files.unzip': return `Unpack ${q(shown(args.path))} into the folder ${q(shown(args.to))}. Existing files are not replaced.`;
    case 'windows.arrange': return `Move the window titled ${q(args.title)}: ${String(args.position)}.`;
    case 'system.tasks': return 'List the tasks Windows runs on a schedule.';
    case 'files.undo': return 'Put back the files that the last organize moved, where they were before.';
    case 'audio.volume': return `Change the volume: ${String(args.action)}${args.steps ? ` ${Number(args.steps)} steps` : ''}.`;
    case 'notify': return `Show a Windows notification.\nTitle: ${q(args.title)}\nMessage: ${q(args.body)}`;
    case 'skill.run': return `Run the script "${String(args.name)}" that came with the skill "${String(args.skill)}"${args.args ? ` with ${q(args.args)}` : ''}:\n${String(args.content ?? '')}`;
    default: return `Do ${action}.`;
  }
}

/** Keeps a long output to its start and end, saying how much was left out (a small model should not be flooded). */
function capOutput(text, max = 8000) {
  const s = String(text ?? '');
  return s.length <= max ? s : `${s.slice(0, Math.floor(max * 0.6))}\n[... ${s.length - max} characters left out ...]\n${s.slice(-Math.floor(max * 0.4))}`;
}

/**
 * ask(title, detail, { canRemember }) shows the person a native question and resolves 'no', 'yes' or 'session' (yes and do not ask again
 * for looking actions). log(line) records every request. The returned object is the only way an action gets permission.
 */
function createPolicy({ ask, log = () => {}, now = Date.now }) {
  let enabled = false;
  const remembered = new Set();
  const entries = [];
  const note = (action, outcome, detail) => {
    const line = { at: new Date(now()).toISOString(), action, outcome, detail: String(detail ?? '').slice(0, 12000) };
    entries.push(line);
    if (entries.length > MAX_LOG) entries.shift();
    try { log(JSON.stringify(line)); } catch { /* a full disk must not stop the check */ }
  };
  const halts = new Set();

  return {
    isEnabled: () => enabled,
    setEnabled(on) { enabled = !!on; if (!enabled) remembered.clear(); },
    /** Stops everything in flight (the caller registers a stopper per running action) and switches control off. */
    halt() { enabled = false; remembered.clear(); for (const stop of [...halts]) { try { stop(); } catch { /* already gone */ } } halts.clear(); note('halt', 'stopped', 'everything stopped and control switched off'); },
    onHalt(stop) { halts.add(stop); return () => halts.delete(stop); },
    log: () => entries.slice(),
    /** Returns null when the action may run, or a sentence saying why not. */
    async authorize(action, args) {
      if (!KNOWN.has(action)) { note(action, 'unknown', ''); return `There is no such action as "${action}".`; }
      const detail = describe(action, args);
      if (!enabled) { note(action, 'refused: control is off', detail); return 'Control of this PC is switched off. The person can turn it on from the Control menu in Atlas.'; }
      const looking = LOOKING.has(action);
      if (looking && remembered.has(action)) { note(action, 'allowed (earlier yes)', detail); return null; }
      const answer = await ask(looking ? 'Atlas wants to look' : 'Atlas wants to act on this PC', detail, { canRemember: looking });
      // The stop shortcut may have been pressed while the question was open: an answer to a stale question must not run anything.
      if (!enabled) { note(action, 'refused: control was switched off while asking', detail); return 'Control of this PC was switched off while the person was being asked. Nothing was done.'; }
      if (answer === 'no') { note(action, 'refused by the person', detail); return 'The person said no.'; }
      if (answer === 'session' && looking) remembered.add(action);
      note(action, 'allowed', detail);
      return null;
    },
  };
}

/** Checks an action's arguments before anything runs. Returns an error sentence or null. */
function checkArgs(action, a = {}) {
  const text = (v, name, max) => (typeof v !== 'string' || !v.trim() ? `${name} is required.` : v.length > max ? `${name} is longer than ${max} characters.` : null);
  const num = (v, name, lo, hi) => (!Number.isFinite(Number(v)) || v === null || v === '' ? `${name} must be a number.` : Number(v) < lo || Number(v) > hi ? `${name} must be between ${lo} and ${hi}.` : null);
  const abs = (v) => text(v, 'path', MAX.path) || (v === v.trim() && ABSOLUTE.test(v) ? null : 'path must be a full path such as C:\\Users\\me\\Documents, with no spaces before or after it.');
  switch (action) {
    case 'shell.run': return text(a.command, 'command', MAX.command) || (a.shell && !['powershell', 'cmd'].includes(a.shell) ? 'shell must be powershell or cmd.' : null) || (a.timeoutMs !== undefined ? num(a.timeoutMs, 'timeoutMs', 1000, 120000) : null);
    case 'screen.capture': return a.width || a.height || a.x || a.y ? num(a.x ?? 0, 'x', 0, 20000) || num(a.y ?? 0, 'y', 0, 20000) || num(a.width, 'width', 1, 20000) || num(a.height, 'height', 1, 20000) : null;
    case 'windows.focus': return text(a.title, 'title', 200);
    case 'mouse.move': return num(a.x, 'x', 0, 20000) || num(a.y, 'y', 0, 20000);
    case 'mouse.click': return (a.x !== undefined || a.y !== undefined ? num(a.x, 'x', 0, 20000) || num(a.y, 'y', 0, 20000) : null) || (a.button && !['left', 'right', 'middle'].includes(a.button) ? 'button must be left, right or middle.' : null);
    case 'mouse.scroll': return num(a.amount, 'amount', -100, 100);
    case 'keys.type': return text(a.text, 'text', MAX.typed);
    case 'keys.press': return text(a.keys, 'keys', 60) || (/^(?:(?:ctrl|alt|shift|win)\+)*[a-z0-9]$|^(?:(?:ctrl|alt|shift|win)\+)*(?:enter|tab|esc|escape|space|backspace|delete|home|end|pageup|pagedown|up|down|left|right|f[1-9]|f1[0-2])$/i.test(a.keys.trim()) ? null : 'keys must look like ctrl+c, alt+tab, enter or f5.');
    case 'clipboard.write': return text(a.text, 'text', MAX.clipboard);
    case 'open.target': return text(a.target, 'target', MAX.target);
    case 'browser.open': return text(a.url, 'url', 2000) || (/^https?:\/\//i.test(a.url) ? null : 'url must start with http:// or https://.');
    case 'browser.click': return a.selector || a.text ? null : 'Give a selector or the text of what to click.';
    case 'browser.type': return text(a.selector, 'selector', 300) || text(a.text, 'text', MAX.browserText);
    case 'system.which': return text(a.program, 'program', 80) || (/^[\w.+-]+$/.test(a.program) ? null : 'program must be a plain program name such as python or git.');
    case 'processes.stop': return a.pid ? num(a.pid, 'pid', 1, 4194304) : text(a.name, 'name', 80) || (/^[\w.-]+$/.test(a.name) ? null : 'name must be a plain program name (no wildcards such as *).');
    case 'apps.launch': return text(a.name, 'name', 200) || (a.args !== undefined && String(a.args).length > MAX.args ? `args is longer than ${MAX.args} characters.` : null);
    case 'files.list': return abs(a.path);
    case 'files.read': return abs(a.path) || (a.maxChars !== undefined ? num(a.maxChars, 'maxChars', 100, 200000) : null);
    case 'files.write': return abs(a.path) || (typeof a.text !== 'string' ? 'text is required.' : a.text.length > MAX.fileText ? `text is longer than ${MAX.fileText} characters. Write the file in parts with append.` : null);
    case 'files.trash': return abs(a.path);
    case 'files.scan': return abs(a.path);
    case 'files.find': return abs(a.path) || (a.minMB !== undefined ? num(a.minMB, 'minMB', 0, 1000000) : null) || (a.olderThanDays !== undefined ? num(a.olderThanDays, 'olderThanDays', 0, 36500) : null) || (a.newerThanDays !== undefined ? num(a.newerThanDays, 'newerThanDays', 0, 36500) : null) || (a.name !== undefined && String(a.name).length > 100 ? 'name is longer than 100 characters.' : null);
    case 'files.plan': return abs(a.path) || (a.by && !['type', 'date', 'type-date', 'duplicates', 'rename-lowercase', 'rename-dashes', 'rename-date-prefix', 'rename-number'].includes(a.by) ? 'by must be type, date, type-date, duplicates, rename-lowercase, rename-dashes, rename-date-prefix or rename-number.' : null);
    case 'files.organize': return text(a.planId, 'planId', 40);
    case 'files.zip': return abs(a.path) || (a.to !== undefined ? abs(a.to) || (/\.zip$/i.test(a.to) ? null : 'to must end in .zip.') : null);
    case 'files.unzip': return abs(a.path) || (/\.zip$/i.test(a.path) ? null : 'path must be a .zip file.') || abs(a.to);
    case 'windows.arrange': return text(a.title, 'title', 200) || (['left', 'right', 'top', 'bottom', 'maximize', 'minimize', 'restore'].includes(a.position) ? null : 'position must be left, right, top, bottom, maximize, minimize or restore.');
    case 'audio.volume': return (['up', 'down', 'mute'].includes(a.action) ? null : 'action must be up, down or mute.') || (a.steps !== undefined ? num(a.steps, 'steps', 1, 50) : null);
    case 'notify': return text(a.title, 'title', 100) || (a.body !== undefined && String(a.body).length > 300 ? 'body is longer than 300 characters.' : null);
    case 'skill.run': return text(a.skill, 'skill', 80) || text(a.name, 'name', 100) || (/\.(ps1|py|bat|cmd)$/i.test(a.name) ? null : 'The script must be a .ps1, .py, .bat or .cmd file.') || text(a.content, 'content', MAX.script) || (a.args !== undefined && String(a.args).length > MAX.args ? `args is longer than ${MAX.args} characters.` : null);
    default: return null;
  }
}

module.exports = { createPolicy, describe, capOutput, checkArgs, KNOWN, LOOKING };
