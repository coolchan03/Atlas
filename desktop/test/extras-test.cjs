'use strict';
// Screen control, local SearXNG and VS Code link: the rules, run with stand-ins for PowerShell, downloads and processes.
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const screen = require('../lib/screen.cjs');
const searxng = require('../lib/searxng.cjs');
const vscode = require('../lib/vscode.cjs');
const { lastJson, encode } = require('../lib/runps.cjs');

(async () => {
  // Keys: text is literal, combos are a short known list; Win shortcuts and media keys use virtual keys.
  assert.strictEqual(screen.literalKeys('a+b (c) {x} ^%~[y]'), 'a{+}b {(}c{)} {{}x{}} {^}{%}{~}{[}y{]}');
  assert.strictEqual(screen.literalKeys('line1\nline2'), 'line1{ENTER}line2');
  assert.strictEqual(screen.comboKeys('ctrl+s'), '^s');
  assert.strictEqual(screen.comboKeys('Enter'), '{ENTER}');
  assert.strictEqual(screen.comboKeys('ctrl+shift+t'), '^+t');
  assert.strictEqual(screen.comboKeys('alt+f4'), '%{F4}');
  assert.strictEqual(screen.comboKeys('win+r'), null);
  assert.deepStrictEqual(screen.keyPlan('win+r'), { kind: 'vk', vks: [0x5B, 0x52] });
  assert.deepStrictEqual(screen.keyPlan('volumeup'), { kind: 'vk', vks: [0xAF] });
  assert.strictEqual(screen.comboKeys('ctrl+'), null);

  // Click targets: need a fresh look, an element from it or a point on its screen.
  const look = { at: 1000, screen: { x: 0, y: 0, w: 1920, h: 1080 }, elements: [{ name: 'Save', type: 'Button', x: 100, y: 200, w: 80, h: 30, enabled: true }, { name: 'Off', type: 'Button', x: 500, y: 500, w: 10, h: 10, enabled: false }, { name: 'Toolbar', type: 'Button', x: 0, y: 0, w: 20, h: 20, enabled: true }] };
  assert.strictEqual(screen.LOOK_MAX_AGE_MS, 3 * 60 * 1000);
  assert.throws(() => screen.clickTarget(null, { element: 1 }), /Look at the screen first/);
  assert.throws(() => screen.clickTarget(look, { element: 1 }, 1000 + screen.LOOK_MAX_AGE_MS + 1), /3 minutes old/);
  assert.deepStrictEqual(screen.clickTarget(look, { element: 1 }, 2000), { x: 140, y: 215, button: 'left', times: 1, label: 'Button "Save"' });
  assert.throws(() => screen.clickTarget(look, { element: 9 }, 2000), /no element 9/);
  assert.throws(() => screen.clickTarget(look, { element: 2 }, 2000), /greyed out/);
  assert.throws(() => screen.clickTarget(look, { x: 1920, y: 5 }, 2000), /off the screen/);
  assert.throws(() => screen.clickTarget(look, { x: 1.5, y: 5 }, 2000), /whole-number/);
  assert.strictEqual(screen.clickTarget(look, { x: 5, y: 5, button: 'right', double: true }, 2000).times, 2);

  // The controller: off and unapproved calls are refused before any script runs; a click clears the look.
  const ran = [];
  let activeHwnd = 5678;
  const fake = async (script, input) => {
    if (script.includes('UIAutomation')) {
      return { code: 0, out: JSON.stringify({ window: 'Notepad', hwnd: activeHwnd, windowBounds: { x: 0, y: 0, w: 1200, h: 800 }, screen: look.screen, elements: look.elements, windows: [{ app: 'notepad', title: 'a.txt - Notepad', hwnd: 1234 }] }) };
    }
    ran.push(input || {});
    if (script.includes('SetForegroundWindow') && input && input.hwnd !== undefined) activeHwnd = input.hwnd;
    return { code: 0, out: '{"ok":true}' };
  };
  const rawCtl = screen.create({ run: fake, isEnabled: () => true });
  const offCtl = screen.create({ run: fake, isEnabled: () => false });
  await assert.rejects(rawCtl.look({ enabled: false, approved: true }), /host has not approved|must not carry/);
  await assert.rejects(rawCtl.look({ approved: true }), /host has not approved/);
  await assert.rejects(rawCtl.look({}), /host has not approved/);
  await assert.rejects(offCtl.look(screen.hostRequest({})), /off/);
  assert.strictEqual(ran.length, 0);
  let currentObs;
  const attach = (req) => (req && req.observationId !== undefined ? req : { observationId: currentObs, ...(req || {}) });
  const ctl = {
    look: async (req = {}) => { const seenLook = await rawCtl.look(screen.hostRequest(req)); currentObs = seenLook.observationId; return seenLook; },
    click: (req = {}) => rawCtl.click(screen.hostRequest(attach(req))),
    type: (req = {}) => rawCtl.type(screen.hostRequest(attach(req))),
    key: (req = {}) => rawCtl.key(screen.hostRequest(attach(req))),
    scroll: (req = {}) => rawCtl.scroll(screen.hostRequest(attach(req))),
    drag: (req = {}) => rawCtl.drag(screen.hostRequest(attach(req))),
    launch: (req = {}) => rawCtl.launch(screen.hostRequest(attach(req))),
    focus: (req = {}) => rawCtl.focus(screen.hostRequest(attach(req))),
    wait: (req = {}) => rawCtl.wait(screen.hostRequest(attach(req))),
  };
  const seen = await ctl.look({});
  assert.strictEqual(seen.window, 'Notepad');
  assert.match(seen.observationId, /^obs-/);
  assert.strictEqual(seen.hwnd, 5678);
  assert.deepStrictEqual(seen.windowBounds, { x: 0, y: 0, w: 1200, h: 800 });
  await assert.rejects(ctl.click({ element: 1, observationId: 'obs-old' }), /changed since that look/);
  assert.strictEqual(seen.observationId === 'obs-old', false);
  const clicked = await ctl.click({ element: 1 });
  assert.strictEqual(clicked.x, 140);
  assert.strictEqual(clicked.observationRequired, true);
  assert.strictEqual(ran[ran.length - 1].hwnd, 5678);
  assert.deepStrictEqual(ran[ran.length - 1].screen, look.screen);
  await assert.rejects(ctl.click({ element: 1 }), /Look at the screen first/);
  await assert.rejects(ctl.type({ text: '50% off' }), /Look at the screen first/);
  await ctl.look({});
  await ctl.type({ text: '50% off' });
  assert.strictEqual(ran[ran.length - 1].keys, '50{%} off');
  await ctl.look({});
  await assert.rejects(ctl.type({ text: 'x'.repeat(screen.MAX_TYPE + 1) }), /more than/);

  // Scroll: needs up or down and 1 to 20 notches; a point needs a named control and a fresh look; scroll clears the look.
  await assert.rejects(ctl.scroll({ direction: 'sideways' }), /up or down/);
  await assert.rejects(ctl.scroll({ direction: 'up', times: 0 }), /1 to 20/);
  await ctl.look({});
  await ctl.click({ element: 1 });
  await assert.rejects(ctl.scroll({ direction: 'up', x: 5, y: 5 }), /Look at the screen first/);
  await ctl.look({});
  const scrolled = await ctl.scroll({ direction: 'down', times: 2 });
  assert.strictEqual(scrolled.scrolled, 'down');
  assert.strictEqual(scrolled.times, 2);
  assert.strictEqual(scrolled.observationRequired, true);
  assert.strictEqual(scrolled.after.available, true);
  assert.strictEqual(scrolled.after.window, 'Notepad');
  assert.strictEqual(ran[ran.length - 1].delta, 4294967176);
  assert.strictEqual(ran[ran.length - 1].times, 2);
  await ctl.look({});
  await ctl.scroll({ direction: 'up', x: 5, y: 5 });
  assert.strictEqual(ran[ran.length - 1].delta, 120);
  assert.strictEqual(ran[ran.length - 1].x, 5);
  await assert.rejects(ctl.click({ x: 5, y: 5 }), /Look at the screen first/);
  await ctl.look({});
  await assert.rejects(ctl.click({ x: 900, y: 900 }), /not on a named control/);

  // Drag: both points come from a fresh look and must be on the screen; the look is used up by the drag.
  const dragged = await ctl.drag({ fromX: 10, fromY: 20, toX: 100, toY: 80 });
  assert.strictEqual(dragged.fromX, 10); assert.strictEqual(dragged.toY, 80);
  assert.strictEqual(dragged.observationRequired, true);
  assert.strictEqual(dragged.after.available, true);
  await assert.rejects(ctl.drag({ fromX: 10, fromY: 20, toX: 100, toY: 80 }), /Look at the screen first/);
  await ctl.look({});
  await assert.rejects(ctl.drag({ fromX: 10, fromY: 20, toX: 5000, toY: 80 }), /off the screen/);
  await assert.rejects(ctl.drag({ fromX: 10.5, fromY: 20, toX: 100, toY: 80 }), /whole-number/);

  // Launch, focus and wait: focus needs a fresh look and uses the window's handle; launch takes no options.
  await assert.rejects(ctl.launch({ target: '   ' }), /Give an app/);
  await assert.rejects(ctl.launch({ target: '-x' }), /not an option/);
  await assert.rejects(ctl.launch({ target: 'a\nb' }), /characters/);
  const launched = await ctl.launch({ target: ' notepad ' });
  assert.strictEqual(launched.launched, 'notepad');
  assert.strictEqual(launched.observationRequired, true);
  assert.strictEqual(launched.after.available, true);
  assert.strictEqual(ran[ran.length - 1].target, 'notepad');
  await assert.rejects(ctl.focus({ window: 1 }), /Look at the screen first/);
  await ctl.look({});
  await assert.rejects(ctl.focus({ window: 2 }), /no open window 2/);
  const focused = await ctl.focus({ window: 1 });
  assert.strictEqual(focused.focused, 'a.txt - Notepad');
  assert.strictEqual(focused.app, 'notepad');
  assert.strictEqual(focused.foregroundVerified, true);
  assert.strictEqual(ran[ran.length - 1].hwnd, 1234);
  await assert.rejects(ctl.focus({ window: 1 }), /Look at the screen first/);
  assert.deepStrictEqual(await ctl.wait({ seconds: 2 }), { seconds: 2 });
  assert.strictEqual(ran[ran.length - 1].ms, 2000);
  await assert.rejects(ctl.wait({ seconds: 11 }), /0 to 10/);
  assert.throws(() => screen.windowTarget({ at: 1000, windows: [{ title: 'No handle' }] }, { window: 1 }, 1500), /no handle/);

  // PowerShell helper plumbing.
  assert.deepStrictEqual(lastJson({ out: 'noise\n{"a":1}\n' }), { a: 1 });
  assert.throws(() => lastJson({ out: '', err: 'Boom\nat line 1', code: 1 }), /Boom/);
  assert.strictEqual(Buffer.from(encode('hi'), 'base64').toString('utf16le'), 'hi');

  // SearXNG: settings turn on JSON and loopback; setup runs uv, downloads both zips once, and writes the marker.
  const yaml = searxng.settingsYaml(8888, 'abc123; rm');
  assert.match(yaml, /bind_address: "127\.0\.0\.1"/);
  assert.match(yaml, /- json/);
  assert.match(yaml, /secret_key: "abc123"/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sx-'));
  const files = new Set();
  const calls = [];
  const spawnFn = (cmd, args) => {
    calls.push([path.basename(cmd), ...args]);
    const p = new EventEmitter(); p.stdout = new EventEmitter(); p.stderr = new EventEmitter(); p.kill = () => {};
    if (args[0] === 'venv') files.add(path.join(args[1], 'Scripts', 'python.exe'));
    setImmediate(() => p.emit('close', 0));
    return p;
  };
  const fetchFn = async (u) => ({ ok: !u.endsWith('/healthz') || calls.some((c) => c.includes('searx.webapp')), status: 200, arrayBuffer: async () => new ArrayBuffer(4) });
  const ps = async (_s, input) => {
    if (input.zip.endsWith('uv.zip')) files.add(path.join(input.dest, 'uv.exe'));
    else files.add(path.join(input.dest, 'searxng-master'));
    return { code: 0, out: '{"ok":true}' };
  };
  const sx = searxng.create({ dir, spawnFn, fetchFn, ps, exists: (p) => files.has(p) || fs.existsSync(p) });
  const st = await sx.install();
  assert.strictEqual(st.installed, true);
  assert.deepStrictEqual(calls.map((c) => c[1]), ['venv', 'pip']);
  assert.ok(fs.existsSync(path.join(dir, 'settings.yml')));
  const up = await sx.start();
  assert.strictEqual(up.running, true);
  assert.strictEqual(up.url, 'http://127.0.0.1:8888');
  sx.stop();

  // A venv made on another drive letter is made again before starting; one that still points home is left alone.
  const L = searxng.layout('E:\\Atlas\\AtlasData\\searxng');
  assert.strictEqual(searxng.venvMoved(L, () => 'home = F:\\Atlas\\python\n', () => false), true);
  assert.strictEqual(searxng.venvMoved(L, () => 'home = E:\\Atlas\\python\n', () => true), false);
  assert.strictEqual(searxng.venvMoved(L, () => { throw new Error('none'); }, () => false), false);
  const venvPython = path.join(dir, 'venv', 'Scripts', 'python.exe');
  files.delete(venvPython); // the real venv files on the drive stand in from here
  fs.mkdirSync(path.dirname(venvPython), { recursive: true });
  fs.writeFileSync(venvPython, '');
  fs.writeFileSync(path.join(dir, 'venv', 'pyvenv.cfg'), `home = ${path.join(dir, 'gone-python')}\n`);
  calls.length = 0;
  const again = await sx.start();
  assert.strictEqual(again.running, true);
  assert.deepStrictEqual(calls.map((c) => c[1]), ['venv', 'pip', '-m']);
  assert.ok(!fs.existsSync(path.join(dir, 'venv', 'pyvenv.cfg')));
  sx.stop();

  // A fresh data folder: the Windows app sets local SearXNG up by itself, so a search needs no manual setup step.
  const freshDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sx-auto-'));
  const freshFiles = new Set();
  const freshPs = async (_s, input) => {
    if (input.zip.endsWith('uv.zip')) freshFiles.add(path.join(input.dest, 'uv.exe'));
    else freshFiles.add(path.join(input.dest, 'searxng-master'));
    return { code: 0, out: '{"ok":true}' };
  };
  const freshSpawn = (cmd, args) => {
    calls.push([path.basename(cmd), ...args]);
    const p = new EventEmitter(); p.stdout = new EventEmitter(); p.stderr = new EventEmitter(); p.kill = () => {};
    if (args[0] === 'venv') freshFiles.add(path.join(args[1], 'Scripts', 'python.exe'));
    setImmediate(() => p.emit('close', 0));
    return p;
  };
  const fresh = searxng.create({ dir: freshDir, spawnFn: freshSpawn, fetchFn, ps: freshPs, exists: (p) => freshFiles.has(p) || fs.existsSync(p) });
  await fresh.start();
  assert.ok(fs.existsSync(path.join(freshDir, 'installed.json')));
  await fresh.autoInstall();
  fresh.stop();

  // VS Code: links use forward slashes and the line; only existing allowed paths open.
  assert.strictEqual(vscode.fileLink('C:\\Users\\me\\my app\\a.ts', 12), 'vscode://file/C:/Users/me/my%20app/a.ts:12');
  assert.strictEqual(vscode.fileLink('C:\\x', 0), 'vscode://file/C:/x');
  let opened = null;
  await vscode.open({ path: '/atlas/x', real: () => dir, openExternal: async (u) => { opened = u; } });
  assert.match(opened, /^vscode:\/\/file\//);
  await assert.rejects(vscode.open({ path: '/atlas/none', real: () => path.join(dir, 'none'), openExternal: async () => {} }), /does not exist/);
  assert.strictEqual(vscode.find({ env: { LOCALAPPDATA: 'C:\\L' }, exists: () => false }).installed, false);

  // A screen frame for a video call: a JPEG in the cache plus a small preview; previewOnly writes no file.
  const { screenFrame, ocrScreenText, readScreenText, captureScreen } = require('../lib/extras.cjs');
  const ocr = ocrScreenText({ screen: { w: 1000, h: 500 } }, { lines: [{ text: 'Save', left: 0.1, top: 0.2, width: 0.1, height: 0.04 }, { text: 'Cancel', left: 0.5, top: 0.2, width: 0.1, height: 0.04 }] });
  assert.strictEqual(ocr, 'Save at 150,110 | Cancel at 550,110');
  // OCR points on a left-hand monitor include its physical origin, so they match click coordinates.
  const leftScreen = ocrScreenText({ screen: { x: -1920, y: 0, w: 3840, h: 1080 }, image: { displayPhysical: { x: -1920, y: 0, w: 1920, h: 1080 } } }, { lines: [{ text: 'Save', left: 0.1, top: 0.2, width: 0.1, height: 0.04 }] });
  assert.strictEqual(leftScreen, 'Save at -1632,238');
  const thumb = { resize: () => ({ toDataURL: () => 'data:image/png;base64,AAA' }), toJPEG: () => Buffer.from('jpeg'), toPNG: () => Buffer.from('png') };
  const fakeElectron = {
    screen: { getPrimaryDisplay: () => ({ id: 1, size: { width: 2560, height: 1440 }, scaleFactor: 1 }) },
    desktopCapturer: { getSources: async (o) => { assert.deepStrictEqual(o.thumbnailSize, { width: 1280, height: 720 }); return [{ display_id: '1', thumbnail: thumb }]; } },
  };
  const frameDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frames-'));
  const diskfs = { real: (v) => path.join(frameDir, v) };
  const only = await screenFrame(fakeElectron, diskfs, { previewOnly: true });
  assert.strictEqual(only.preview, 'data:image/png;base64,AAA');
  assert.strictEqual(only.displayId, 1);
  assert.strictEqual(only.dpi, 96);
  assert.deepStrictEqual(only.origin, { x: 0, y: 0 });
  assert.deepStrictEqual(only.displayPhysical, { x: 0, y: 0, w: 2560, h: 1440 });
  const frame = await screenFrame(fakeElectron, diskfs, {});
  assert.match(frame.path, /^\/atlas\/cache\/live-frames\/screen-\d+\.jpg$/);
  assert.strictEqual(frame.displayId, 1);
  assert.strictEqual(fs.readFileSync(diskfs.real(frame.path), 'utf8'), 'jpeg');

  // A look captures the display that holds the active window, and reports its physical rectangle and origin.
  const twoDisplays = [
    { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, size: { width: 1920, height: 1080 }, scaleFactor: 1 },
    { id: 2, bounds: { x: -1280, y: 0, width: 1280, height: 1024 }, size: { width: 1280, height: 1024 }, scaleFactor: 1 },
  ];
  let captureAsk = null;
  const captureElectron = {
    screen: { getPrimaryDisplay: () => twoDisplays[0], getAllDisplays: () => twoDisplays },
    desktopCapturer: { getSources: async (o) => { captureAsk = o; return [{ display_id: '1', thumbnail: thumb }, { display_id: '2', thumbnail: thumb }]; } },
  };
  const shotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shots-'));
  const captureDisk = { real: (v) => path.join(shotDir, v) };
  // A shared screen frame must name the chosen display when more than one monitor exists (F09).
  const { listDisplays } = require('../lib/extras.cjs');
  const listed = listDisplays(captureElectron);
  assert.strictEqual(listed.length, 2);
  assert.strictEqual(listed[0].primary, true);
  assert.strictEqual(listed[1].label, 'Display 2');
  assert.deepStrictEqual(listed[1].physical, { x: -1280, y: 0, w: 1280, h: 1024 });
  await assert.rejects(screenFrame(captureElectron, captureDisk, { previewOnly: true }), (e) => e.code === 'DISPLAY_REQUIRED');
  await assert.rejects(screenFrame(captureElectron, captureDisk, { previewOnly: true, displayId: 99 }), (e) => e.code === 'DISPLAY_NOT_FOUND');
  const chosen = await screenFrame(captureElectron, captureDisk, { previewOnly: true, displayId: 2 });
  assert.strictEqual(chosen.displayId, 2);
  assert.deepStrictEqual(chosen.origin, { x: -1280, y: 0 });
  // A source list that lacks the chosen display never falls back to the other monitor.
  const wrongSource = { ...captureElectron, desktopCapturer: { getSources: async () => [{ display_id: '1', thumbnail: thumb }] } };
  assert.strictEqual(await screenFrame(wrongSource, captureDisk, { previewOnly: true, displayId: 2 }), null);
  const cap = await captureScreen(captureElectron, captureDisk, { windowBounds: { x: -1000, y: 100, w: 600, h: 400 } });
  assert.strictEqual(cap.displayId, 2);
  assert.deepStrictEqual(cap.displayPhysical, { x: -1280, y: 0, w: 1280, h: 1024 });
  assert.deepStrictEqual(cap.origin, { x: -1280, y: 0 });
  assert.deepStrictEqual(captureAsk.thumbnailSize, { width: 1280, height: 1024 });
  assert.ok(fs.existsSync(captureDisk.real(cap.path)));
  assert.strictEqual(typeof cap.sha256, 'string');
  assert.strictEqual(cap.sha256.length, 64);
  assert.ok(cap.bytes > 0);
  // With no window rectangle the primary display is used (also what single-display PCs do).
  const primaryCap = await captureScreen({ ...captureElectron, screen: { getPrimaryDisplay: () => ({ id: 1, size: { width: 2560, height: 1440 }, scaleFactor: 1 }) }, desktopCapturer: { getSources: async () => [{ display_id: '1', thumbnail: thumb }] } }, captureDisk, null);
  assert.strictEqual(primaryCap.displayId, 1);
  assert.deepStrictEqual(primaryCap.origin, { x: 0, y: 0 });
  assert.strictEqual(primaryCap.scale, 0.75);
  assert.deepStrictEqual(primaryCap.displayPhysical, { x: 0, y: 0, w: 2560, h: 1440 });

  // OCR status is always explicit: ok with text, ok with no text, unavailable with the probe reason, or error.
  const baseLook = { screen: { x: -1280, y: 0, w: 1280, h: 1024 }, image: { path: '/atlas/screens/s.png', displayPhysical: { x: -1280, y: 0, w: 1280, h: 1024 } } };
  const okRead = await readScreenText(baseLook, {
    probe: async () => ({ ok: true, engine: 'windows-media-ocr', language: 'en-US' }),
    readPictures: async (paths) => { assert.deepStrictEqual(paths, ['C:\\shot.png']); return [{ width: 1280, height: 1024, lines: [{ text: 'Save', left: 0.5, top: 0.5, width: 0.1, height: 0.04 }] }]; },
  }, () => 'C:\\shot.png');
  assert.strictEqual(okRead.ocr.status, 'ok');
  assert.strictEqual(okRead.ocr.textFound, true);
  assert.strictEqual(okRead.ocr.lines, 1);
  assert.strictEqual(okRead.screenText, 'Save at -576,532');
  const noText = await readScreenText(baseLook, {
    probe: async () => ({ ok: true, engine: 'windows-media-ocr', language: 'en-US' }),
    readPictures: async () => [{ width: 1280, height: 1024, lines: [] }],
  }, () => 'C:\\shot.png');
  assert.strictEqual(noText.ocr.status, 'ok');
  assert.strictEqual(noText.ocr.textFound, false);
  assert.strictEqual(noText.screenText, undefined);
  const noEngine = await readScreenText(baseLook, {
    probe: async () => ({ ok: false, engine: 'windows-media-ocr', error: 'Windows has no text recognition language installed.' }),
    readPictures: async () => { throw new Error('must not run'); },
  }, () => 'C:\\shot.png');
  assert.strictEqual(noEngine.ocr.status, 'unavailable');
  assert.match(noEngine.ocr.error, /no text recognition language/);
  assert.strictEqual(noEngine.screenText, undefined);
  const badRead = await readScreenText(baseLook, {
    probe: async () => ({ ok: true, engine: 'windows-media-ocr', language: 'en-US' }),
    readPictures: async () => [{ error: 'Bad picture' }],
  }, () => 'C:\\shot.png');
  assert.strictEqual(badRead.ocr.status, 'error');
  assert.match(badRead.ocr.error, /Bad picture/);
  assert.strictEqual(badRead.screenText, undefined);
  const noImage = await readScreenText({ ...baseLook, image: null }, { probe: async () => ({ ok: true }), readPictures: async () => [] }, () => 'x');
  assert.strictEqual(noImage.ocr.status, 'unavailable');

  // Mixed-DPI display geometry: DIP bounds become physical pixels with DPI and negative origins preserved.
  const geometry = require('../lib/screenGeometry.cjs');
  const mixed = geometry.describeDisplay({ id: 2, label: 'Left 150%', bounds: { x: -1920, y: -120, width: 1536, height: 864 }, size: { width: 1536, height: 864 }, scaleFactor: 1.5, primary: false });
  assert.deepStrictEqual(mixed.physical, { x: -2880, y: -180, w: 2304, h: 1296 });
  assert.strictEqual(mixed.dpi, 144);
  assert.deepStrictEqual(mixed.origin, { x: -2880, y: -180 });
  assert.strictEqual(geometry.displaysAtPoint([mixed], -2880, -180).length, 1);
  assert.strictEqual(geometry.displaysAtPoint([mixed], -2881, -180).length, 0);
  const overlapDisplays = [
    geometry.describeDisplay({ id: 1, bounds: { x: 0, y: 0, width: 100, height: 100 }, size: { width: 100, height: 100 }, scaleFactor: 1 }),
    geometry.describeDisplay({ id: 2, bounds: { x: 50, y: 0, width: 100, height: 100 }, size: { width: 100, height: 100 }, scaleFactor: 1 }),
  ];
  const measured = geometry.describeDisplay({ id: 2, bounds: { x: -1920, y: -120, width: 1536, height: 864 }, size: { width: 1536, height: 864 }, scaleFactor: 1.5 });
  const measuredLook = { at: 1000, display: geometry.describeCapture({ displayId: 2, displayPhysical: measured.physical, origin: measured.origin, scale: 0.75, scaleFactor: 1.5, width: 1728, height: 972 }), screen: { x: -3840, y: -1080, w: 3840, h: 2160 } };
  assert.throws(() => geometry.resolveScreenPoint({ look: measuredLook, x: -3000, y: 0, now: 1100, displays: [measured] }), /outside the display/);
  assert.throws(() => geometry.resolveScreenPoint({ look: measuredLook, x: -2500, y: 0, now: 1100, displays: overlapDisplays }), /display layout changed/);
  const overlapLook = { at: 1000, display: geometry.describeCapture({ displayId: 1, displayPhysical: { x: 0, y: 0, w: 100, h: 100 }, origin: { x: 0, y: 0 } }), screen: { x: 0, y: 0, w: 150, h: 100 } };
  assert.throws(() => geometry.resolveScreenPoint({ look: overlapLook, x: 75, y: 50, now: 1100, displays: overlapDisplays }), /more than one display/);
  assert.throws(() => geometry.resolveScreenPoint({ look: measuredLook, x: -2500, y: 0, displayId: 1, now: 1100 }), /different display/);
  assert.throws(() => geometry.resolveScreenPoint({ look: measuredLook, x: -2500, y: 0, now: 1000 + 4 * 60 * 1000 }), /3 minutes old/);
  assert.deepStrictEqual(geometry.imagePointToScreen({ width: 960, height: 648, origin: { x: -1920, y: -120 }, displayId: 2, displayPhysical: { x: -1920, y: -120, w: 1920, h: 1296 } }, { x: 480, y: 324 }), { x: -960, y: 528, displayId: 2 });
  assert.throws(() => geometry.imagePointToScreen({ width: 960, height: 648, displayPhysical: { x: -1920, y: -120, w: 1920, h: 1296 } }, { x: 961, y: 10 }), /outside the screenshot/);
  assert.strictEqual(geometry.chooseDisplayForWindow([
    { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, size: { width: 1920, height: 1080 }, scaleFactor: 1, primary: true },
    { id: 2, bounds: { x: -1920, y: 0, width: 1536, height: 864 }, size: { width: 1536, height: 864 }, scaleFactor: 1.25 },
  ], { x: -1600, y: 100, w: 500, h: 400 }).id, 2);

  // Screen controller carries display metadata into the observation and refuses points outside that display.
  const measuredDir = fs.mkdtempSync(path.join(os.tmpdir(), 'measured-'));
  const measuredDisk = { real: (v) => path.join(measuredDir, v) };
  const mixedElectron = {
    screen: { getPrimaryDisplay: () => ({ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, size: { width: 1920, height: 1080 }, scaleFactor: 1, primary: true }), getAllDisplays: () => [{ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, size: { width: 1920, height: 1080 }, scaleFactor: 1, primary: true }, { id: 2, bounds: { x: -1920, y: -120, width: 1536, height: 864 }, size: { width: 1536, height: 864 }, scaleFactor: 1.5 }] },
    desktopCapturer: { getSources: async () => [{ display_id: '2', thumbnail: thumb }] },
  };
  const mixedCap = await captureScreen(mixedElectron, measuredDisk, { windowBounds: { x: -2880, y: -180, w: 1000, h: 800 } });
  assert.strictEqual(mixedCap.displayId, 2);
  assert.strictEqual(mixedCap.scaleFactor, 1.5);
  assert.strictEqual(mixedCap.dpi, 144);
  const mixedLook = await screen.create({ isEnabled: () => true, run: async (script, input) => ({ code: 0, out: script.includes('UIAutomation') ? JSON.stringify({ window: 'Ledger', hwnd: 42, windowBounds: { x: -2880, y: -180, w: 1000, h: 800 }, screen: { x: -3840, y: -1080, w: 3840, h: 2160 }, elements: [{ name: 'Save', type: 'Button', x: -2800, y: -160, w: 100, h: 40, enabled: true }], windows: [] }) : '{"ok":true}', _input: input }), capture: async () => ({ ...mixedCap }) }).look(screen.hostRequest({}));
  assert.strictEqual(mixedLook.display.id, 2);
  assert.deepStrictEqual(mixedLook.display.physical, { x: -2880, y: -180, w: 2304, h: 1296 });
  assert.throws(() => screen.clickTarget(mixedLook, { x: -3000, y: 0 }, mixedLook.at + 10), /outside the display/);
  assert.strictEqual(screen.clickTarget(mixedLook, { element: 1 }, mixedLook.at + 10).x, -2750);

  require('./connected-projects-test.cjs');
  console.log('extras-test ok');
})().catch((e) => { console.error(e); process.exit(1); });
