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
  // Keys: text is literal, combos are a short known list, closing a window is not sent.
  assert.strictEqual(screen.literalKeys('a+b (c) {x} ^%~[y]'), 'a{+}b {(}c{)} {{}x{}} {^}{%}{~}{[}y{]}');
  assert.strictEqual(screen.literalKeys('line1\nline2'), 'line1{ENTER}line2');
  assert.strictEqual(screen.comboKeys('ctrl+s'), '^s');
  assert.strictEqual(screen.comboKeys('Enter'), '{ENTER}');
  assert.strictEqual(screen.comboKeys('ctrl+shift+t'), '^+t');
  assert.strictEqual(screen.comboKeys('alt+f4'), null);
  assert.strictEqual(screen.comboKeys('win+r'), null);
  assert.strictEqual(screen.comboKeys('ctrl+'), null);

  // Click targets: need a fresh look, an element from it or a point on its screen.
  const look = { at: 1000, screen: { x: 0, y: 0, w: 1920, h: 1080 }, elements: [{ name: 'Save', type: 'Button', x: 100, y: 200, w: 80, h: 30, enabled: true }, { name: 'Off', type: 'Button', x: 0, y: 0, w: 10, h: 10, enabled: false }] };
  assert.throws(() => screen.clickTarget(null, { element: 1 }), /Look at the screen first/);
  assert.throws(() => screen.clickTarget(look, { element: 1 }, 1000 + screen.LOOK_MAX_AGE_MS + 1), /two minutes old/);
  assert.deepStrictEqual(screen.clickTarget(look, { element: 1 }, 2000), { x: 140, y: 215, button: 'left', times: 1, label: 'Button "Save"' });
  assert.throws(() => screen.clickTarget(look, { element: 3 }, 2000), /no element 3/);
  assert.throws(() => screen.clickTarget(look, { element: 2 }, 2000), /greyed out/);
  assert.throws(() => screen.clickTarget(look, { x: 1920, y: 5 }, 2000), /off the screen/);
  assert.throws(() => screen.clickTarget(look, { x: 1.5, y: 5 }, 2000), /whole-number/);
  assert.strictEqual(screen.clickTarget(look, { x: 5, y: 5, button: 'right', double: true }, 2000).times, 2);

  // The controller: off and unapproved calls are refused before any script runs; a click clears the look.
  const ran = [];
  const fake = async (script, input) => { ran.push(input); return { code: 0, out: script.includes('UIAutomation') ? JSON.stringify({ window: 'Notepad', screen: look.screen, elements: look.elements, windows: [{ app: 'notepad', title: 'a.txt - Notepad', hwnd: 1234 }] }) : '{"ok":true}' }; };
  const ctl = screen.create({ run: fake });
  await assert.rejects(ctl.look({ enabled: false, approved: true }), /off/);
  await assert.rejects(ctl.look({ enabled: true, approved: false }), /approved/);
  assert.strictEqual(ran.length, 0);
  const seen = await ctl.look({ enabled: true, approved: true });
  assert.strictEqual(seen.window, 'Notepad');
  const clicked = await ctl.click({ enabled: true, approved: true, element: 1 });
  assert.strictEqual(clicked.x, 140);
  await assert.rejects(ctl.click({ enabled: true, approved: true, element: 1 }), /Look at the screen first/);
  await ctl.type({ enabled: true, approved: true, text: '50% off' });
  assert.strictEqual(ran[ran.length - 1].keys, '50{%} off');
  await assert.rejects(ctl.type({ enabled: true, approved: true, text: 'x'.repeat(screen.MAX_TYPE + 1) }), /more than/);

  // Scroll: needs up or down and 1 to 20 notches; a point needs a fresh look; a look is not used up by scrolling.
  await assert.rejects(ctl.scroll({ enabled: true, approved: true, direction: 'sideways' }), /up or down/);
  await assert.rejects(ctl.scroll({ enabled: true, approved: true, direction: 'up', times: 0 }), /1 to 20/);
  await assert.rejects(ctl.scroll({ enabled: true, approved: true, direction: 'up', x: 5, y: 5 }), /Look at the screen first/);
  const scrolled = await ctl.scroll({ enabled: true, approved: true, direction: 'down', times: 2 });
  assert.deepStrictEqual(scrolled, { scrolled: 'down', times: 2 });
  assert.strictEqual(ran[ran.length - 1].delta, 4294967176);
  assert.strictEqual(ran[ran.length - 1].times, 2);
  await ctl.look({ enabled: true, approved: true });
  await ctl.scroll({ enabled: true, approved: true, direction: 'up', x: 5, y: 5 });
  assert.strictEqual(ran[ran.length - 1].delta, 120);
  assert.strictEqual(ran[ran.length - 1].x, 5);

  // Drag: both points come from a fresh look and must be on the screen; the look is used up by the drag.
  const dragged = await ctl.drag({ enabled: true, approved: true, fromX: 10, fromY: 20, toX: 100, toY: 80 });
  assert.deepStrictEqual(dragged, { fromX: 10, fromY: 20, toX: 100, toY: 80 });
  await assert.rejects(ctl.drag({ enabled: true, approved: true, fromX: 10, fromY: 20, toX: 100, toY: 80 }), /Look at the screen first/);
  await ctl.look({ enabled: true, approved: true });
  await assert.rejects(ctl.drag({ enabled: true, approved: true, fromX: 10, fromY: 20, toX: 5000, toY: 80 }), /off the screen/);
  await assert.rejects(ctl.drag({ enabled: true, approved: true, fromX: 10.5, fromY: 20, toX: 100, toY: 80 }), /whole-number/);

  // Launch, focus and wait: each needs a yes; focus needs a fresh look and uses the window's handle; launch takes no options.
  await assert.rejects(ctl.launch({ enabled: true, approved: false, target: 'notepad' }), /approved/);
  await assert.rejects(ctl.launch({ enabled: true, approved: true, target: '   ' }), /Give an app/);
  await assert.rejects(ctl.launch({ enabled: true, approved: true, target: '-x' }), /not an option/);
  await assert.rejects(ctl.launch({ enabled: true, approved: true, target: 'a\nb' }), /characters/);
  assert.deepStrictEqual(await ctl.launch({ enabled: true, approved: true, target: ' notepad ' }), { launched: 'notepad' });
  assert.strictEqual(ran[ran.length - 1].target, 'notepad');
  await assert.rejects(ctl.focus({ enabled: true, approved: true, window: 1 }), /Look at the screen first/);
  await ctl.look({ enabled: true, approved: true });
  await assert.rejects(ctl.focus({ enabled: true, approved: true, window: 2 }), /no open window 2/);
  assert.deepStrictEqual(await ctl.focus({ enabled: true, approved: true, window: 1 }), { focused: 'a.txt - Notepad', app: 'notepad' });
  assert.strictEqual(ran[ran.length - 1].hwnd, 1234);
  await assert.rejects(ctl.focus({ enabled: true, approved: true, window: 1 }), /Look at the screen first/);
  assert.deepStrictEqual(await ctl.wait({ enabled: true, approved: true, seconds: 2 }), { seconds: 2 });
  assert.strictEqual(ran[ran.length - 1].ms, 2000);
  await assert.rejects(ctl.wait({ enabled: true, approved: true, seconds: 11 }), /0 to 10/);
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
  const { screenFrame, ocrScreenText } = require('../lib/extras.cjs');
  const ocr = ocrScreenText({ screen: { w: 1000, h: 500 } }, { lines: [{ text: 'Save', left: 0.1, top: 0.2, width: 0.1, height: 0.04 }, { text: 'Cancel', left: 0.5, top: 0.2, width: 0.1, height: 0.04 }] });
  assert.strictEqual(ocr, 'Save at 150,110 | Cancel at 550,110');
  const thumb = { resize: () => ({ toDataURL: () => 'data:image/png;base64,AAA' }), toJPEG: () => Buffer.from('jpeg') };
  const fakeElectron = {
    screen: { getPrimaryDisplay: () => ({ id: 1, size: { width: 2560, height: 1440 }, scaleFactor: 1 }) },
    desktopCapturer: { getSources: async (o) => { assert.deepStrictEqual(o.thumbnailSize, { width: 1280, height: 720 }); return [{ display_id: '1', thumbnail: thumb }]; } },
  };
  const frameDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frames-'));
  const diskfs = { real: (v) => path.join(frameDir, v) };
  const only = await screenFrame(fakeElectron, diskfs, { previewOnly: true });
  assert.deepStrictEqual(only, { preview: 'data:image/png;base64,AAA' });
  const frame = await screenFrame(fakeElectron, diskfs, {});
  assert.match(frame.path, /^\/atlas\/cache\/live-frames\/screen-\d+\.jpg$/);
  assert.strictEqual(fs.readFileSync(diskfs.real(frame.path), 'utf8'), 'jpeg');

  console.log('extras-test ok');
})().catch((e) => { console.error(e); process.exit(1); });
