'use strict';
// AG-011: adversarial path policy for protected accounting workspaces, ordinary projects and the disk layer.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const connected = require('../lib/connectedProjects.cjs');
const diskfs = require('../lib/diskfs.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-path-policy-'));
const aeraDir = path.join(root, 'aera-client');
const normalDir = path.join(root, 'normal-coding-project');
fs.mkdirSync(aeraDir, { recursive: true });
fs.mkdirSync(path.join(normalDir, 'src'), { recursive: true });
const ledger = path.join(aeraDir, 'ledger-2026.db');
fs.writeFileSync(ledger, 'fixture');
fs.writeFileSync(path.join(normalDir, 'app.js'), 'console.log(1);');

const cp = connected.create({ env: { CLIENT_DIR: aeraDir, SAFE_DIR: normalDir, UNKNOWN_PLACE: aeraDir } });
const saved = cp.register({ id: 'aera-main', name: 'Aera Client', kind: 'aera', root: aeraDir });
assert.strictEqual(saved.protection, 'accounting');
const project = cp.register({ id: 'project-main', name: 'Ordinary Project', kind: 'project', root: normalDir, protected: false });
assert.strictEqual(project.protection, 'normal');
assert.strictEqual(project.protected, false);
assert.strictEqual(saved.protected, true);
assert.strictEqual(cp.checkTool('read_file', { path: path.join(aeraDir, 'other.txt') }).allowed, false);
assert.strictEqual(cp.checkTool('read_file', { path: path.join(normalDir, 'app.js') }).allowed, true, 'normal coding project files stay usable');
assert.strictEqual(cp.checkTool('write_file', { path: path.join(normalDir, 'src', 'new.ts') }).allowed, true);
assert.strictEqual(cp.checkShell({ command: 'npm test', cwd: normalDir, folders: [normalDir] }), null, 'normal coding project shell stays usable');

// Alternate data streams, device paths and unresolved aliases are refused.
for (const pathValue of [`${ledger}:hidden`, `C:\\Clients\\aera\\ledger.db:secret`, '\\\\?\\C:\\Clients\\aera\\ledger.db', '\\\\.\\PhysicalDrive0']) {
  const decision = cp.checkTool('read_file', { path: pathValue });
  assert.strictEqual(decision.allowed, false, `must refuse ${pathValue}`);
}
assert.strictEqual(cp.checkTool('write_file', { path: '%UNKNOWN_PLACE%\\ledger.db' }).allowed, false, 'unknown env vars fail closed');
assert.match(cp.checkShell({ command: 'type %UNKNOWN_VAR%\\x', cwd: normalDir }), /cannot be resolved safely/);

// Environment substitution: known variables are expanded; those pointing into the protected root are denied.
assert.strictEqual(cp.checkTool('read_file', { path: '%CLIENT_DIR%\\ledger-2026.db' }).allowed, false);
assert.strictEqual(cp.checkTool('write_file', { path: '$env:CLIENT_DIR\\copy.db' }).allowed, false);
assert.strictEqual(cp.checkTool('read_file', { path: '%SAFE_DIR%\\app.js' }).allowed, true);
assert.match(cp.checkShell({ command: 'cmd /c type %CLIENT_DIR%\\ledger-2026.db', cwd: normalDir }), /protected connected project/);
assert.match(cp.checkShell({ command: 'ping 127.0.0.1 && type $env:CLIENT_DIR\\ledger-2026.db', cwd: normalDir }), /protected connected project/);
assert.strictEqual(cp.checkShell({ command: 'type %SAFE_DIR%\\app.js', cwd: normalDir }), null);

// Symlink / junction alias resolves to the protected root; a swap after a prior allow is also caught.
try {
  const alias = path.join(root, 'alias');
  fs.symlinkSync(normalDir, alias, process.platform === 'win32' ? 'junction' : 'dir');
  assert.strictEqual(cp.checkTool('read_file', { path: path.join(alias, 'app.js') }).allowed, true);
  fs.unlinkSync(alias);
  fs.symlinkSync(aeraDir, alias, process.platform === 'win32' ? 'junction' : 'dir');
  assert.strictEqual(cp.checkTool('read_file', { path: path.join(alias, 'ledger-2026.db') }).allowed, false);
  assert.strictEqual(cp.checkTool('write_file', { path: path.join(alias, 'new.db') }).allowed, false);
} catch (error) {
  if (!/EPERM|EACCES/.test(String(error && error.code))) throw error;
}

// Short-name aliases: resolved via fs.realpathSync.native -> blocked; unresolved ~N alias -> fail closed.
try {
  const shortLink = path.join(root, 'AERA~1');
  fs.symlinkSync(aeraDir, shortLink, process.platform === 'win32' ? 'junction' : 'dir');
  const fakeFs = {
    lstatSync: (p) => fs.lstatSync(p),
    realpathSync: Object.assign((p) => fs.realpathSync(p), { native: (p) => fs.realpathSync(p) }),
  };
  const winCp = connected.create({ platform: 'win32', fs: fakeFs });
  winCp.register({ id: 'aera-win', name: 'Aera Win', kind: 'aera', root: aeraDir });
  assert.strictEqual(winCp.checkTool('read_file', { path: path.join(shortLink, 'ledger-2026.db') }).allowed, false);
} catch (error) {
  if (!/EPERM|EACCES/.test(String(error && error.code))) throw error;
}
fs.mkdirSync(path.join(root, 'plain~2'), { recursive: true });
const unresolved = cp.checkTool('read_file', { path: path.join(root, 'plain~2', 'x.txt') });
assert.strictEqual(unresolved.allowed, false);
assert.match(unresolved.reason, /short-name path/);

// UNC path: resolved through the supplied fs layer and denied when it points at the protected root.
const fakeUncFs = {
  lstatSync: (p) => (String(p).includes('server') ? {} : fs.lstatSync(p)),
  realpathSync: Object.assign((p) => (String(p).includes('server') ? aeraDir : fs.realpathSync(p)), { native: (p) => (String(p).includes('server') ? aeraDir : fs.realpathSync(p)) }),
};
const uncCp = connected.create({ platform: 'win32', fs: fakeUncFs });
uncCp.register({ id: 'aera-unc', name: 'Aera UNC', kind: 'aera', root: aeraDir });
assert.strictEqual(uncCp.checkTool('read_file', { path: '\\\\server\\share\\aera\\ledger.db' }).allowed, false);
assert.strictEqual(uncCp.isAds('\\\\server\\share\\aera\\file:stream'), true);

// Archive extraction and temp-copy destinations are checked, including entry names relative to the destination.
assert.strictEqual(cp.checkTool('extract', { archive: path.join(normalDir, 'a.zip'), destination: normalDir, entries: ['../aera-client/ledger-2026.db'] }).allowed, false);
assert.strictEqual(cp.checkTool('manage_document', { operations: [{ from: path.join(normalDir, 'app.js'), to: path.join(aeraDir, 'copy.db') }] }).allowed, false);
assert.strictEqual(cp.checkTool('copy_file', { source: path.join(normalDir, 'app.js'), destination: path.join(aeraDir, 'temp-copy') }).allowed, false);
assert.strictEqual(cp.checkTool('copy_file', { source: path.join(normalDir, 'app.js'), destination: path.join(root, 'aera-client-temp') }).allowed, true, 'a nearby name is not the protected folder');
assert.strictEqual(cp.checkTool('extract', { archive: path.join(normalDir, 'a.zip'), destination: normalDir, entries: ['src/ok.ts'] }).allowed, true);

// Disk layer: streams, device paths and protected roots are refused; normal project paths stay writable.
const dataRoot = path.join(root, 'app-data');
connected.register({ id: 'aera-default', name: 'Aera Disk', kind: 'aera', root: aeraDir });
diskfs.init(dataRoot);
diskfs.allowFolder(normalDir);
diskfs.allowFolder(aeraDir);
assert.throws(() => diskfs.real('/atlas/files/notes.txt:secret'), (e) => e.code === 'EACCES');
assert.throws(() => diskfs.real('\\\\?\\C:\\atlas\\files\\x'), (e) => e.code === 'EACCES');
assert.throws(() => diskfs.real(diskfs.virtualFor(ledger)), (e) => e.code === 'PROTECTED_WORKSPACE');
(async () => {
  const normalVirtual = diskfs.virtualFor(path.join(normalDir, 'temp-copy-test.txt'));
  await diskfs.ops.write(normalVirtual, 'written', 'utf8');
  assert.strictEqual(Buffer.from(await diskfs.ops.read(normalVirtual)).toString('utf8'), 'written');
  await assert.rejects(diskfs.ops.write(diskfs.virtualFor(path.join(aeraDir, 'copy.txt')), 'no'), (e) => e.code === 'PROTECTED_WORKSPACE');
  // A link swapped to the protected folder cannot reuse the earlier normal destination.
  try {
    const swap = path.join(normalDir, 'swap.txt');
    fs.writeFileSync(swap, 'safe');
    diskfs.allow(swap);
    assert.strictEqual(Buffer.from(await diskfs.ops.read(diskfs.virtualFor(swap))).toString('utf8'), 'safe');
    fs.unlinkSync(swap);
    fs.symlinkSync(ledger, swap);
    await assert.rejects(diskfs.ops.read(diskfs.virtualFor(swap)), (e) => e.code === 'PROTECTED_WORKSPACE');
  } catch (error) {
    if (!/EPERM|EACCES/.test(String(error && error.code))) throw error;
  }
  console.log('connected-path-policy-test ok');
})().catch((error) => { console.error(error); process.exit(1); });
