'use strict';
// In-app updates for a portable copy: unpack the release zip, download and check the asset, and hand over to a PowerShell
// helper that copies the new files after quit and restarts the app. The helper itself runs only on Windows.
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const pu = require('../lib/portableUpdate.cjs');

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
/** Writes a small zip like the release build does (stored and deflated entries). */
function makeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const raw = Buffer.from(e.data);
    const method = e.method === 'store' ? 0 : 8;
    const comp = method === 8 ? zlib.deflateRawSync(raw) : raw;
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800 | (e.descriptor ? 8 : 0), 6);
    local.writeUInt16LE(method, 8); local.writeUInt32LE(crc, 14);
    if (!e.descriptor) { local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(raw.length, 22); }
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, comp);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(method, 10); central.writeUInt32LE(crc, 16); central.writeUInt32LE(comp.length, 20); central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}
const reply = (buf, status = 200, chunk = 7) => ({
  ok: status < 400, status,
  body: new ReadableStream({ start(c) { for (let i = 0; i < buf.length; i += chunk) c.enqueue(new Uint8Array(buf.subarray(i, i + chunk))); c.close(); } }),
});

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-portable-update-'));
const zipBuf = makeZip([
  { name: 'Atlantis.exe', data: Buffer.from('MZnew-exe-binary'), descriptor: true },
  { name: 'resources/', data: '', method: 'store' },
  { name: 'resources/app.asar', data: Buffer.from('new app archive '.repeat(200)) },
  { name: 'portable.txt', data: Buffer.from('marker'), method: 'store' },
]);

(async () => {
  // 1. Unpacking the release zip: stored and deflated files, directories, and data-descriptor entries.
  const zipFile = path.join(root, 'release.zip');
  fs.writeFileSync(zipFile, zipBuf);
  const out = path.join(root, 'unpacked');
  assert.strictEqual(pu.extractZip(zipFile, out), 3);
  assert.strictEqual(fs.readFileSync(path.join(out, 'Atlantis.exe'), 'utf8'), 'MZnew-exe-binary');
  assert.strictEqual(fs.readFileSync(path.join(out, 'resources', 'app.asar'), 'utf8'), 'new app archive '.repeat(200));
  assert.strictEqual(fs.readFileSync(path.join(out, 'portable.txt'), 'utf8'), 'marker');
  assert.ok(fs.statSync(path.join(out, 'resources')).isDirectory());
  const bad = path.join(root, 'not-a-zip.zip');
  fs.writeFileSync(bad, 'this is an error page');
  assert.throws(() => pu.extractZip(bad, path.join(root, 'x')), /not a zip file/);
  const slip = path.join(root, 'slip.zip');
  fs.writeFileSync(slip, makeZip([{ name: '../outside.txt', data: 'x', method: 'store' }]));
  assert.throws(() => pu.extractZip(slip, path.join(root, 'y')), /unsafe file name/);
  assert.throws(() => pu.safeEntryPath('C:/Windows/evil.txt', root), /unsafe file name/);

  // 2. Downloading an asset: streams to disk with progress and checks the size; errors leave no .part file behind.
  const dl = path.join(root, 'dl', 'asset.zip');
  const seen = [];
  const got = await pu.downloadFile('https://dl/asset', dl, { expectedSize: zipBuf.length, fetchFn: async () => reply(zipBuf), onProgress: (f) => seen.push(f) });
  assert.strictEqual(got.bytes, zipBuf.length);
  assert.deepStrictEqual(fs.readFileSync(dl), zipBuf);
  assert.ok(seen.length > 1 && seen[seen.length - 1] === 1);
  const shortFile = path.join(root, 'dl', 'short.zip');
  await assert.rejects(pu.downloadFile('https://dl/short', shortFile, { expectedSize: 1000, fetchFn: async () => reply(Buffer.alloc(10)) }), /cut short/);
  assert.strictEqual(fs.existsSync(`${shortFile}.part`), false);
  await assert.rejects(pu.downloadFile('https://dl/403', path.join(root, 'dl', 'x'), { fetchFn: async () => ({ ok: false, status: 403 }) }), /403/);

  // 3. A folder (flash-drive / zip) copy: the zip is unpacked and targets the folder beside the exe.
  const appDir = path.join(root, 'FlashDrive');
  fs.mkdirSync(path.join(appDir, 'AtlasData', 'temp'), { recursive: true });
  fs.writeFileSync(path.join(appDir, 'Atlas.exe'), 'old');
  const update = {
    available: true, version: '0.0.276', url: 'https://github.com/coolchan03/Atlas/releases/tag/atlas-windows-0.0.276-70', portable: true,
    size: zipBuf.length, notes: 'Notes',
    assets: {
      exe: { name: 'Atlantis-0.0.276-Portable.exe', url: 'https://dl/portable.exe', size: 5 },
      zip: { name: 'Atlantis-0.0.276-FlashDrive.zip', url: 'https://dl/flash.zip', size: zipBuf.length },
    },
  };
  const captured = [];
  const spawnFn = (cmd, args, opts) => { captured.push({ cmd, args, opts }); return { on() {}, unref() {} }; };
  const progress = [];
  const tempDir = path.join(appDir, 'AtlasData', 'temp', 'update-0.0.276');
  const logFile = path.join(appDir, 'AtlasData', 'update.log');
  const prepared = await pu.installPortableUpdate({
    update, kind: 'folder', tempDir, logFile, execPath: path.join(appDir, 'Atlantis.exe'), pid: 4242,
    env: { SystemRoot: 'D:\\\\Windows' }, fetchFn: async () => reply(zipBuf), spawnFn, onProgress: (f) => progress.push(f),
  });
  assert.strictEqual(prepared.kind, 'folder');
  assert.strictEqual(prepared.targetDir, appDir);
  assert.strictEqual(prepared.launchExe, path.join(appDir, 'Atlantis.exe'));
  assert.strictEqual(fs.readFileSync(path.join(prepared.stagedDir, 'resources', 'app.asar'), 'utf8'), 'new app archive '.repeat(200));
  assert.ok(progress.length > 0 && progress[progress.length - 1] === 1);
  assert.strictEqual(captured.length, 1);
  assert.strictEqual(captured[0].cmd, path.join('D:\\\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'));
  assert.ok(captured[0].args.includes('-EncodedCommand'));
  assert.deepStrictEqual(captured[0].opts, { detached: true, stdio: 'ignore', windowsHide: true });
  const script = Buffer.from(captured[0].args[captured[0].args.length - 1], 'base64').toString('utf16le');
  assert.match(script, /Get-Process -Id 4242/);
  assert.match(script, /Get-ChildItem -LiteralPath '/);
  assert.ok(script.includes(prepared.stagedDir.replace(/'/g, "''")));
  assert.ok(script.includes(appDir.replace(/'/g, "''")));
  assert.ok(script.includes(path.join(appDir, 'Atlantis.exe').replace(/'/g, "''")));
  assert.ok(script.includes('Copy-Item -Destination'));
  assert.ok(!script.includes('Remove-Item -LiteralPath \'' + appDir + '\''), 'the app folder itself is never removed; AtlasData stays');
  assert.ok(script.includes('Remove-Item -LiteralPath \'' + tempDir.replace(/'/g, "''") + '\''), 'only the staging folder is removed');

  // 4. A single-file portable exe copy: the new Portable exe replaces the old exe.
  const exeDir = path.join(root, 'PortableDir');
  fs.mkdirSync(path.join(exeDir, 'AtlasData'), { recursive: true });
  const exeUpdate = { ...update, assets: { ...update.assets, exe: { name: 'Atlantis-0.0.276-Portable.exe', url: 'https://dl/p.exe', size: 4 } } };
  const exePrepared = await pu.prepareUpdate({
    update: exeUpdate, kind: 'exe', tempDir: path.join(root, 'exe-temp'),
    env: { PORTABLE_EXECUTABLE_FILE: path.join(exeDir, 'Atlantis (portable).exe') },
    fetchFn: async () => reply(Buffer.from('MZportable')),
  });
  assert.strictEqual(exePrepared.targetExe, path.join(exeDir, 'Atlantis (portable).exe'));
  assert.strictEqual(exePrepared.launchExe, exePrepared.targetExe);
  const exeScript = pu.updateScript({ prepared: exePrepared, pid: 99, logFile: path.join(root, 'u.log') });
  assert.ok(exeScript.includes(`Copy-Item -LiteralPath '${exePrepared.stagedExe.replace(/'/g, "''")}'`));
  assert.ok(exeScript.includes("Atlantis (portable).exe"));
  assert.ok(!exeScript.includes('Get-ChildItem'));

  // 5. Wrong files and missing pieces give clear errors.
  await assert.rejects(pu.prepareUpdate({
    update: exeUpdate, kind: 'exe', tempDir: path.join(root, 'bad-magic'),
    env: { PORTABLE_EXECUTABLE_FILE: path.join(exeDir, 'Atlantis.exe') },
    fetchFn: async () => reply(zipBuf),
  }), /something other than the update file/);
  await assert.rejects(pu.prepareUpdate({ update: { ...update, assets: { zip: null } }, kind: 'folder', tempDir: path.join(root, 'no-asset'), fetchFn: async () => reply(zipBuf) }), /has no FlashDrive zip/);
  await assert.rejects(pu.prepareUpdate({ update: exeUpdate, kind: 'exe', tempDir: path.join(root, 'no-target'), env: {}, fetchFn: async () => reply(Buffer.from('MZportable')) }), /cannot tell where the portable exe is/);
  await assert.rejects(pu.installPortableUpdate({ update: { available: false }, kind: 'folder', tempDir: path.join(root, 't'), logFile: path.join(root, 'l') }), /No newer Windows version/);
  await assert.rejects(pu.installPortableUpdate({ update, kind: null, tempDir: path.join(root, 't'), logFile: path.join(root, 'l') }), /not a portable copy/);

  // 6. A zip without Atlantis.exe is refused instead of copied over the app.
  const noExeZip = makeZip([{ name: 'readme.txt', data: 'x', method: 'store' }]);
  await assert.rejects(pu.prepareUpdate({
    update: { ...update, assets: { zip: { name: 'Atlantis-0.0.276-FlashDrive.zip', url: 'https://dl/z', size: noExeZip.length } } },
    kind: 'folder', tempDir: path.join(root, 'no-exe'), execPath: path.join(appDir, 'Atlantis.exe'), fetchFn: async () => reply(noExeZip),
  }), /did not contain Atlantis\.exe/);

  fs.rmSync(root, { recursive: true, force: true });
  console.log('portable-update-test: ok');
})().catch((e) => { console.error(e); process.exitCode = 1; });
