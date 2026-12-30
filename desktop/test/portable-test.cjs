'use strict';
// Flash-drive mode: which copies keep their data beside the app, and that every Electron folder moves there.
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const portable = require('../lib/portable.cjs');

const drive = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-usb-'));
const exe = path.join(drive, 'Atlantis', 'Atlantis.exe');
fs.mkdirSync(path.dirname(exe), { recursive: true });
const none = () => false;

// An installed copy keeps using the usual folders.
assert.strictEqual(portable.portableDir({ env: {}, execPath: exe, exists: none }), null);
// The portable exe: data goes beside the exe on the drive, not the temp folder it unpacks to.
assert.strictEqual(portable.portableDir({ env: { PORTABLE_EXECUTABLE_DIR: 'E:\\Apps' }, execPath: 'C:\\Temp\\x\\Atlantis.exe', exists: none }), path.join('E:\\Apps', 'AtlasData'));
// The zip: its marker or an AtlasData folder beside the renamed exe enables portable mode.
fs.writeFileSync(path.join(drive, 'Atlantis', 'portable.txt'), 'x');
assert.strictEqual(portable.portableDir({ env: {}, execPath: exe }), path.join(drive, 'Atlantis', 'AtlasData'));
fs.rmSync(path.join(drive, 'Atlantis', 'portable.txt'));
fs.mkdirSync(path.join(drive, 'Atlantis', 'AtlasData'));
assert.strictEqual(portable.portableDir({ env: {}, execPath: exe }), path.join(drive, 'Atlantis', 'AtlasData'));
// An explicit folder wins.
assert.strictEqual(portable.portableDir({ env: { ATLAS_DATA_DIR: path.join(drive, 'elsewhere') }, execPath: exe, exists: none }), path.join(drive, 'elsewhere'));
// The single-file portable exe is 'exe'; a folder with the data or marker beside it is 'folder'; an installed copy is null.
assert.strictEqual(portable.portableKind({ env: { PORTABLE_EXECUTABLE_FILE: 'E:\\Apps\\Atlantis.exe', PORTABLE_EXECUTABLE_DIR: 'E:\\Apps' }, execPath: 'C:\\Temp\\x\\Atlantis.exe', exists: none }), 'exe');
assert.strictEqual(portable.portableKind({ env: {}, execPath: exe, exists: none }), null);
assert.strictEqual(portable.portableKind({ env: {}, execPath: exe }), 'folder');

// setup moves every folder Electron and its child programs write to, and clears last run's temp files.
const set = {};
const logs = [];
const app = { setPath: (k, v) => { set[k] = v; }, setAppLogsPath: (v) => logs.push(v) };
const dataDir = path.join(drive, 'Atlantis', 'AtlasData');
fs.mkdirSync(path.join(dataDir, 'temp', 'old'), { recursive: true });
fs.writeFileSync(path.join(dataDir, 'temp', 'stale.tmp'), 'x');
const env = {};
assert.strictEqual(portable.setup(app, { env, execPath: exe }), dataDir);
assert.deepStrictEqual(Object.keys(set).sort(), ['crashDumps', 'sessionData', 'temp', 'userData']);
for (const v of [...Object.values(set), ...logs, env.TEMP, env.TMP, env.UV_CACHE_DIR]) assert.ok(v.startsWith(dataDir), `${v} is on the drive`);
assert.deepStrictEqual(fs.readdirSync(path.join(dataDir, 'temp')), []);

// Installed copies keep the old roaming data path; portable copies already use AtlasData.
let userDataPath;
let getPathCalls = 0;
const installedApp = {
  getPath: (key) => { assert.strictEqual(key, 'appData'); getPathCalls++; return path.join(drive, 'Roaming'); },
  setPath: (key, value) => { assert.strictEqual(key, 'userData'); userDataPath = value; },
};
portable.preserveInstalledUserData(installedApp, null);
assert.strictEqual(userDataPath, path.join(drive, 'Roaming', 'Atlas'));
assert.strictEqual(getPathCalls, 1);
portable.preserveInstalledUserData({ getPath: () => assert.fail('portable path is already set'), setPath: () => assert.fail('portable path must stay intact') }, dataDir);

// No portable signs: nothing changes. A drive that can't be written to: runs as installed.
const untouched = { setPath: () => assert.fail('should not move folders'), setAppLogsPath: () => assert.fail('no') };
assert.strictEqual(portable.setup(untouched, { env: {}, execPath: exe, exists: none }), null);
const blocked = path.join(drive, 'file-not-folder');
fs.writeFileSync(blocked, 'x');
assert.strictEqual(portable.setup(untouched, { env: { ATLAS_DATA_DIR: path.join(blocked, 'AtlasData') }, execPath: exe }), null);

fs.rmSync(drive, { recursive: true, force: true });
console.log('portable-test: ok');

// Updates for a flash-drive copy: the newest published Windows release, skipping drafts, prereleases and Android ones,
// with the download links for the Portable exe and the FlashDrive zip.
(async () => {
  const zip = { name: 'Atlantis-0.0.265-FlashDrive.zip', browser_download_url: 'https://dl/flash.zip', size: 120000000 };
  const exe = { name: 'Atlantis-0.0.265-Portable.exe', browser_download_url: 'https://dl/portable.exe', size: 110000000 };
  const list = [
    { tag_name: 'atlas-570', html_url: 'a' },
    { tag_name: 'atlas-windows-0.0.266-61', draft: true, html_url: 'd', assets: [zip, exe] },
    { tag_name: 'atlas-windows-0.0.267-62', prerelease: true, html_url: 'p', assets: [zip, exe] },
    { tag_name: 'atlas-windows-latest', html_url: 'l', assets: [zip, exe] },
    { tag_name: 'atlas-windows-0.0.263-58', html_url: 'old', assets: [] },
    { tag_name: 'atlas-windows-0.0.265-60', html_url: 'https://github.com/coolchan03/Atlas/releases/tag/atlas-windows-0.0.265-60', body: 'Windows build notes', assets: [zip, exe] },
  ];
  const ok = async () => ({ ok: true, json: async () => list });
  const found = await portable.latestWindows('0.0.264', ok);
  assert.strictEqual(found.available, true);
  assert.strictEqual(found.version, '0.0.265');
  assert.strictEqual(found.url, list[5].html_url);
  assert.strictEqual(found.portable, true);
  assert.strictEqual(found.size, zip.size);
  assert.strictEqual(found.notes, 'Windows build notes');
  assert.deepStrictEqual(found.assets, {
    exe: { name: exe.name, url: exe.browser_download_url, size: exe.size },
    zip: { name: zip.name, url: zip.browser_download_url, size: zip.size },
  });
  assert.deepStrictEqual(await portable.latestWindows('0.0.265', ok), { available: false, portable: true });
  assert.deepStrictEqual(await portable.latestWindows('0.1.0', ok), { available: false, portable: true });
  // A newer build of the same version is offered when the running build number is known.
  assert.deepStrictEqual(await portable.latestWindows('0.0.265', ok, 60), { available: false, portable: true });
  const newerBuild = await portable.latestWindows('0.0.265', ok, 59);
  assert.strictEqual(newerBuild.available, true);
  assert.strictEqual(newerBuild.version, '0.0.265');
  assert.strictEqual(newerBuild.build, 60);
  assert.strictEqual((await portable.latestWindows('0.0.265', ok, null)).available, false);
  await assert.rejects(portable.latestWindows('0.0.1', async () => ({ ok: false, status: 403 })), /403/);
  const bare = async () => ({ ok: true, json: async () => [{ tag_name: 'atlas-windows-0.9.0-1', html_url: 'u', assets: [] }] });
  const noAssets = await portable.latestWindows('0.0.265', bare);
  assert.deepStrictEqual(noAssets.assets, { exe: null, zip: null });
  assert.strictEqual(noAssets.size, 0);
  // The shorter 0.610 release tag and the packaged 0.610.0 compare as the same version.
  const { windowsPackageVersion } = require('../scripts/windows-version.cjs');
  assert.strictEqual(windowsPackageVersion('0.610'), '0.610.0');
  assert.strictEqual(windowsPackageVersion('0.0.605'), '0.0.605');
  const twoPart = async () => ({ ok: true, json: async () => [{ tag_name: 'atlas-windows-0.610-70', html_url: 'new', assets: [zip, exe] }] });
  const twoPartFound = await portable.latestWindows('0.0.609', twoPart);
  assert.strictEqual(twoPartFound.available, true);
  assert.strictEqual(twoPartFound.version, '0.610');
  assert.strictEqual(twoPartFound.build, 70);
  assert.strictEqual((await portable.latestWindows('0.610', twoPart)).available, false);
  assert.strictEqual((await portable.latestWindows('0.610.0', twoPart, 70)).available, false);
  const sameVersionNewer = await portable.latestWindows('0.610.0', twoPart, 69);
  assert.strictEqual(sameVersionNewer.available, true);
  assert.strictEqual(sameVersionNewer.build, 70);
  assert.strictEqual(portable.newer('0.610', '0.0.609'), true);
  assert.strictEqual(portable.newer('0.610.0', '0.610'), false);
  console.log('portable-test: updates ok');
})();
