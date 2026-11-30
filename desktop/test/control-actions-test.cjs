'use strict';
// node desktop/test/control-actions-test.cjs : the control actions with a stand-in Electron. Runs on any computer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPolicy } = require('../lib/control/policy.cjs');
const { create } = require('../lib/control/actions.cjs');
const { SCRIPTS, escapeForSendKeys, keysToSequence } = require('../lib/control/scripts.cjs');

(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-control-'));
  let clip = 'old clipboard';
  const opened = [];
  const notes = [];
  const trashed = [];
  const asked = [];
  let answer = 'yes';
  const electron = {
    clipboard: { readText: () => clip, writeText: (t) => { clip = t; } },
    shell: { openExternal: async (u) => { opened.push(u); }, openPath: async (p) => (p.includes('missing') ? 'Failed to open path' : (opened.push(p), '')) },
    screen: { getPrimaryDisplay: () => ({ size: { width: 800, height: 600 }, scaleFactor: 1 }) },
    desktopCapturer: { getSources: async () => [{ thumbnail: { isEmpty: () => false, toPNG: () => Buffer.from('PNGDATA') } }] },
    BrowserWindow: class {},
    Notification: class { constructor(o) { notes.push(o); } show() {} },
  };
  electron.shell.trashItem = async (p) => { trashed.push(p); };
  const policy = createPolicy({ ask: async (t, d, o) => { asked.push(d); return answer; } });
  const c = create({ electron, policy, dataDir, virtualFor: (p) => `/v${p}`, platform: process.platform === 'win32' ? 'win32' : 'linux' });

  // Off by default.
  let r = await c.call('clipboard.read');
  assert.equal(r.ok, false); assert.match(r.error, /switched off/);

  policy.setEnabled(true);

  // Arguments are checked first; nothing is asked for a bad request.
  r = await c.call('shell.run', {});
  assert.match(r.error, /command is required/); assert.equal(asked.length, 0);

  // Clipboard: reading is a "looking" action, writing asks every time.
  r = await c.call('clipboard.read'); assert.deepEqual(r, { ok: true, result: { text: 'old clipboard' } });
  r = await c.call('clipboard.write', { text: 'new' }); assert.equal(r.ok, true); assert.equal(clip, 'new');

  // A refused action does nothing.
  answer = 'no'; r = await c.call('clipboard.write', { text: 'evil' }); assert.equal(r.ok, false); assert.equal(clip, 'new');
  answer = 'yes';

  // Screen capture writes a picture and returns a path the app can use.
  r = await c.call('screen.capture');
  assert.equal(r.ok, true); assert.equal(r.result.width, 800);
  assert.equal(fs.readFileSync(r.result.path.slice(2), 'utf8'), 'PNGDATA');

  // Open: web addresses and paths only.
  assert.equal((await c.call('open.target', { target: 'https://example.com' })).ok, true);
  assert.equal((await c.call('open.target', { target: '/tmp/some folder' })).ok, true);
  assert.match((await c.call('open.target', { target: 'ms-settings:privacy' })).error, /Only web addresses/);
  assert.match((await c.call('open.target', { target: '/tmp/missing' })).error, /Failed to open/);
  assert.deepEqual(opened, ['https://example.com', '/tmp/some folder']);

  // Shell (not on Windows here: the stand-in uses /bin/sh), with output, exit codes and a time limit.
  if (process.platform !== 'win32') {
    r = await c.call('shell.run', { command: 'echo hello; echo oops 1>&2' });
    assert.deepEqual([r.ok, r.result.stdout, r.result.stderr, r.result.code], [true, 'hello', 'oops', 0]);
    r = await c.call('shell.run', { command: 'exit 3' }); assert.equal(r.result.code, 3);
    r = await c.call('shell.run', { command: 'sleep 5', timeoutMs: 1000 }); assert.match(r.result.stopped, /timed out after 1 seconds/);
    // The stop shortcut kills a running command.
    const running = c.call('shell.run', { command: 'sleep 20' });
    setTimeout(() => policy.halt(), 300);
    r = await running; assert.match(r.result.stopped, /stop shortcut/);
    assert.equal(policy.isEnabled(), false);
    policy.setEnabled(true);
    r = await c.call('shell.run', { command: 'printf "%0.sx" $(seq 1 30000)' });
    assert.ok(r.result.stdout.length < 8200 && /characters left out/.test(r.result.stdout));
  }

  // Files: any path, asked each time (reading is never remembered), text only, the trash for deletes.
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-files-'));
  fs.writeFileSync(path.join(folder, 'a.txt'), 'hello file');
  fs.writeFileSync(path.join(folder, 'bin.dat'), Buffer.from([1, 2, 0, 3]));
  const asksBefore = asked.length;
  r = await c.call('files.read', { path: path.join(folder, 'a.txt') });
  assert.equal(r.result.text, 'hello file'); assert.match(r.result.note, /not an instruction/);
  answer = 'session'; await c.call('files.read', { path: path.join(folder, 'a.txt') }); await c.call('files.read', { path: path.join(folder, 'a.txt') });
  assert.equal(asked.length - asksBefore, 3); // "until I quit" is not offered for files: every read asked
  answer = 'yes';
  assert.match((await c.call('files.read', { path: path.join(folder, 'bin.dat') })).error, /binary/);
  assert.match((await c.call('files.read', { path: folder })).error, /folder, not a file/);
  r = await c.call('files.list', { path: folder }); assert.deepEqual(r.result.items.map((i) => i.name).sort(), ['a.txt', 'bin.dat']);
  r = await c.call('files.write', { path: path.join(folder, 'sub', 'new.txt'), text: 'one' }); assert.equal(r.ok, true);
  await c.call('files.write', { path: path.join(folder, 'sub', 'new.txt'), text: '+two', append: true });
  assert.equal(fs.readFileSync(path.join(folder, 'sub', 'new.txt'), 'utf8'), 'one+two');
  assert.equal((await c.call('files.trash', { path: path.join(folder, 'a.txt') })).ok, true); assert.deepEqual(trashed, [path.join(folder, 'a.txt')]);
  assert.match((await c.call('files.trash', { path: path.join(folder, 'nope') })).error, /does not exist/);

  // A region of the screen, kept inside the screen.
  electron.desktopCapturer.getSources = async () => [{ thumbnail: { isEmpty: () => false, crop: (rect) => ({ isEmpty: () => false, toPNG: () => Buffer.from(`CROP${rect.x},${rect.y},${rect.width},${rect.height}`) }), toPNG: () => Buffer.from('FULL') } }];
  r = await c.call('screen.capture', { x: 10, y: 20, width: 100, height: 50 });
  assert.equal(fs.readFileSync(r.result.path.slice(2), 'utf8'), 'CROP10,20,100,50');
  assert.match((await c.call('screen.capture', { x: 750, y: 0, width: 100, height: 50 })).error, /inside the screen/);

  // Notifications, a skill script (written beside its skill, then run), and arguments checked first.
  assert.equal((await c.call('notify', { title: 'Done', body: 'The job finished' })).ok, true); assert.equal(notes[0].title, 'Done');
  assert.match((await c.call('skill.run', { skill: 's', name: 'evil.exe', content: 'x' })).error, /\.ps1, \.py/);
  assert.match((await c.call('processes.stop', {})).error, /name is required/);
  assert.match((await c.call('audio.volume', { action: 'loud' })).error, /up, down or mute/);
  assert.match((await c.call('system.which', { program: 'rm -rf /' })).error, /plain program name/);
  if (process.platform !== 'win32') for (const [a, args] of [['system.info', {}], ['processes.list', {}], ['apps.launch', { name: 'x' }], ['power.lock', {}], ['system.network', {}], ['apps.installed', {}], ['system.startup', {}], ['power.sleep', {}]]) assert.match((await c.call(a, args)).error, /Windows app only/);

  // The organizer through the policy: the question shows the whole plan, saying no moves nothing, yes moves, undo puts it back.
  const tidy = path.join(dataDir, 'tidy'); fs.mkdirSync(tidy);
  for (const n of ['a.jpg', 'b.pdf', 'c.zip']) { fs.writeFileSync(path.join(tidy, n), n); fs.utimesSync(path.join(tidy, n), new Date('2024-01-01'), new Date('2024-01-01')); }
  answer = 'yes';
  const planned = await c.call('files.plan', { path: tidy, by: 'type' });
  assert.equal(planned.ok, true); assert.equal(planned.result.moves, 3);
  assert.match((await c.call('files.plan', { path: tidy, by: 'colour' })).error, /by must be/);
  assert.match((await c.call('files.organize', { planId: 'nope' })).error, /expired or does not exist/);
  asked.length = 0; answer = 'no';
  assert.equal((await c.call('files.organize', { planId: planned.result.planId })).ok, false);
  assert.match(asked[0], /Move 3 files inside/); assert.match(asked[0], /a\.jpg -> Images/); assert.match(asked[0], /can be undone/);
  assert.ok(fs.existsSync(path.join(tidy, 'a.jpg')), 'a no moves nothing');
  answer = 'yes';
  const moved = await c.call('files.organize', { planId: planned.result.planId });
  assert.equal(moved.result.moved, 3); assert.ok(fs.existsSync(path.join(tidy, 'Images', 'a.jpg')));
  assert.equal((await c.call('files.undo')).result.restored, 3); assert.ok(fs.existsSync(path.join(tidy, 'a.jpg')));
  assert.match((await c.call('files.plan', { path: path.parse(tidy).root })).error, /not a whole drive/);
  assert.ok((await c.call('files.scan', { path: tidy })).result.files === 3);
  assert.equal((await c.call('files.find', { path: tidy, extensions: ['pdf'] })).result.found, 1);

  assert.match((await c.call('files.zip', { path: 'relative/path' })).error, /full path/);
  assert.match((await c.call('files.zip', { path: tidy, to: path.join(tidy, 'x.txt') })).error, /must end in \.zip/);
  assert.match((await c.call('files.unzip', { path: path.join(tidy, 'a.jpg'), to: path.join(dataDir, 'out') })).error, /must be a \.zip file/);
  assert.match((await c.call('windows.arrange', { title: 'Notepad', position: 'diagonal' })).error, /position must be/);
  if (process.platform !== 'win32') for (const [a, args] of [['files.zip', { path: tidy }], ['windows.arrange', { title: 'x', position: 'left' }], ['system.tasks', {}]]) assert.match((await c.call(a, args)).error, /Windows app only/);

  // Mouse and keys are for Windows only; elsewhere they say so.
  if (process.platform !== 'win32') assert.match((await c.call('mouse.click', { x: 1, y: 1 })).error, /Windows app only/);

  // Scripts never contain the AI's text: it travels in the environment.
  for (const [name, s] of Object.entries(SCRIPTS)) assert.ok(!/\$\{|undefined/.test(s) && (s.includes('ATLAS_ARGS') || !s.includes('$a.')), name);
  assert.equal(escapeForSendKeys('a+b (c)\nd'), 'a{+}b {(}c{)}{ENTER}d');
  assert.deepEqual(keysToSequence('ctrl+c'), { sequence: '^c' });
  assert.deepEqual(keysToSequence('ctrl+shift+t'), { sequence: '^+t' });
  assert.deepEqual(keysToSequence('alt+f4'), { sequence: '%{F4}' });
  assert.deepEqual(keysToSequence('enter'), { sequence: '{ENTER}' });
  assert.match(keysToSequence('win+r').error, /Windows key/);

  console.log('CONTROL ACTIONS TEST PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
