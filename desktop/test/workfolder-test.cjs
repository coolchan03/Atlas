'use strict';
// The work folder is opened to the file layer on its own: its files are reachable, the folder around it is not.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const diskfs = require('../lib/diskfs.cjs');

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'workfolder-'));
const work = path.join(base, 'shop');
fs.mkdirSync(path.join(work, 'src'), { recursive: true });
fs.writeFileSync(path.join(work, 'src', 'app.js'), 'x');
fs.writeFileSync(path.join(base, 'secret.txt'), 's');
fs.writeFileSync(path.join(base, 'picked.txt'), 'p');
diskfs.init(path.join(base, 'data'));

assert.throws(() => diskfs.allowFolder(path.join(base, 'missing')), /not found/);
assert.throws(() => diskfs.allowFolder(path.join(work, 'src', 'app.js')), /not found/);
assert.strictEqual(diskfs.allowFolder(work), path.resolve(work));

const virtual = (p) => diskfs.virtualFor(p);
assert.strictEqual(diskfs.real(virtual(path.join(work, 'src', 'app.js'))), path.join(work, 'src', 'app.js'));
// On Windows an ungranted drive path throws; on a POSIX dev run it falls back to the data folder. Either way it never reaches the real file.
let reached = null;
try { reached = diskfs.real(virtual(path.join(base, 'secret.txt'))); } catch (e) { assert.match(String(e.message), /not been granted/); }
assert.notStrictEqual(reached, path.join(base, 'secret.txt'));

// Picking one file grants that file only, never every file beside it.
diskfs.allow(path.join(base, 'picked.txt'));
assert.strictEqual(diskfs.real(virtual(path.join(base, 'picked.txt'))), path.join(base, 'picked.txt'));
assert.throws(() => diskfs.real(virtual(path.join(base, 'secret.txt'))), /not been granted/);

// A link inside an allowed folder cannot reach a file outside that folder.
const outside = path.join(base, 'outside');
fs.mkdirSync(outside);
fs.writeFileSync(path.join(outside, 'private.txt'), 'private');
const appDataEscape = path.join(base, 'data', 'escape');
const link = path.join(work, 'escape');
try {
  fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => diskfs.real(virtual(path.join(link, 'private.txt'))), /not been granted/);
  fs.symlinkSync(outside, appDataEscape, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => diskfs.real('/escape/private.txt'), /leaves Atlas data/);
} catch (e) {
  if (e.code !== 'EPERM' && e.code !== 'EACCES' && e.code !== 'ENOTSUP') throw e;
}
fs.rmSync(base, { recursive: true, force: true });
console.log('workfolder-test ok');
