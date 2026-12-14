'use strict';
// Flash-drive mode: which copies keep their data beside the app, and that every Electron folder moves there.
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const portable = require('../lib/portable.cjs');

const drive = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-usb-'));
const exe = path.join(drive, 'Atlas', 'Atlas.exe');
fs.mkdirSync(path.dirname(exe), { recursive: true });
const none = () => false;

// An installed copy keeps using the usual folders.
assert.strictEqual(portable.portableDir({ env: {}, execPath: exe, exists: none }), null);
// The portable exe: data goes beside the exe on the drive, not the temp folder it unpacks to.
assert.strictEqual(portable.portableDir({ env: { PORTABLE_EXECUTABLE_DIR: 'E:\\Apps' }, execPath: 'C:\\Temp\\x\\Atlas.exe', exists: none }), path.join('E:\\Apps', 'AtlasData'));
// The zip: the marker it ships with, or an AtlasData folder someone made, turns it on.
fs.writeFileSync(path.join(drive, 'Atlas', 'portable.txt'), 'x');
assert.strictEqual(portable.portableDir({ env: {}, execPath: exe }), path.join(drive, 'Atlas', 'AtlasData'));
fs.rmSync(path.join(drive, 'Atlas', 'portable.txt'));
fs.mkdirSync(path.join(drive, 'Atlas', 'AtlasData'));
assert.strictEqual(portable.portableDir({ env: {}, execPath: exe }), path.join(drive, 'Atlas', 'AtlasData'));
// An explicit folder wins.
assert.strictEqual(portable.portableDir({ env: { ATLAS_DATA_DIR: path.join(drive, 'elsewhere') }, execPath: exe, exists: none }), path.join(drive, 'elsewhere'));

// setup moves every folder Electron and its child programs write to, and clears last run's temp files.
const set = {};
const logs = [];
const app = { setPath: (k, v) => { set[k] = v; }, setAppLogsPath: (v) => logs.push(v) };
const dataDir = path.join(drive, 'Atlas', 'AtlasData');
fs.mkdirSync(path.join(dataDir, 'temp', 'old'), { recursive: true });
fs.writeFileSync(path.join(dataDir, 'temp', 'stale.tmp'), 'x');
const env = {};
assert.strictEqual(portable.setup(app, { env, execPath: exe }), dataDir);
assert.deepStrictEqual(Object.keys(set).sort(), ['crashDumps', 'sessionData', 'temp', 'userData']);
for (const v of [...Object.values(set), ...logs, env.TEMP, env.TMP, env.UV_CACHE_DIR]) assert.ok(v.startsWith(dataDir), `${v} is on the drive`);
assert.deepStrictEqual(fs.readdirSync(path.join(dataDir, 'temp')), []);

// No portable signs: nothing changes. A drive that can't be written to: runs as installed.
const untouched = { setPath: () => assert.fail('should not move folders'), setAppLogsPath: () => assert.fail('no') };
assert.strictEqual(portable.setup(untouched, { env: {}, execPath: exe, exists: none }), null);
const blocked = path.join(drive, 'file-not-folder');
fs.writeFileSync(blocked, 'x');
assert.strictEqual(portable.setup(untouched, { env: { ATLAS_DATA_DIR: path.join(blocked, 'AtlasData') }, execPath: exe }), null);

fs.rmSync(drive, { recursive: true, force: true });
console.log('portable-test: ok');

// Updates for a flash-drive copy: the newest published Windows release, skipping drafts and Android ones.
(async () => {
  const list = [
    { tag_name: 'atlas-570', html_url: 'a' },
    { tag_name: 'atlas-windows-0.0.266-61', draft: true, html_url: 'd' },
    { tag_name: 'atlas-windows-latest', html_url: 'l' },
    { tag_name: 'atlas-windows-0.0.265-60', html_url: 'https://github.com/coolchan03/Atlas/releases/tag/atlas-windows-0.0.265-60' },
  ];
  const ok = async () => ({ ok: true, json: async () => list });
  assert.deepStrictEqual(await portable.latestWindows('0.0.264', ok), { available: true, version: '0.0.265', url: list[3].html_url, portable: true });
  assert.deepStrictEqual(await portable.latestWindows('0.0.265', ok), { available: false, portable: true });
  assert.deepStrictEqual(await portable.latestWindows('0.1.0', ok), { available: false, portable: true });
  await assert.rejects(portable.latestWindows('0.0.1', async () => ({ ok: false, status: 403 })), /403/);
  console.log('portable-test: updates ok');
})();
