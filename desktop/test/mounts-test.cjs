'use strict';
// node desktop/test/mounts-test.cjs : the models folder can be moved (to a flash drive), and the app's own paths follow it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const mounts = require('../lib/mounts.cjs');
const diskfs = require('../lib/diskfs.cjs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-mounts-'));
const userData = path.join(tmp, 'user');
const drive = path.join(tmp, 'E-drive');
fs.mkdirSync(userData); fs.mkdirSync(path.join(drive, 'LLMs'), { recursive: true });
fs.writeFileSync(path.join(drive, 'LLMs', 'tiny-Q4.gguf'), Buffer.alloc(1234));
fs.writeFileSync(path.join(drive, 'LLMs', 'notes.txt'), 'x');

(async () => {
  mounts.init(userData);
  diskfs.init(path.join(userData, 'data'));
  const V = '/atlas/files/models';

  // Default: inside the app's data.
  assert.equal(mounts.modelsFolder(), null);
  assert.equal(diskfs.real(`${V}/a.gguf`), path.join(userData, 'data', 'atlas', 'files', 'models', 'a.gguf'));

  // The drive holds models in "LLMs": that folder is the one chosen.
  const chosen = mounts.modelsFolderOn(drive);
  assert.equal(chosen, path.join(drive, 'LLMs'));
  mounts.setModelsFolder(chosen);
  assert.equal(diskfs.real(`${V}/tiny-Q4.gguf`), path.join(drive, 'LLMs', 'tiny-Q4.gguf')); // read in place
  assert.equal(diskfs.real('/atlas/files/notes/x.txt').startsWith(userData), true);          // everything else stays put
  const list = await diskfs.ops.readdir(V);
  assert.deepEqual(list.map((e) => e.name).sort(), ['notes.txt', 'tiny-Q4.gguf']);
  assert.equal((await diskfs.ops.stat(`${V}/tiny-Q4.gguf`)).size, 1234);
  assert.equal(await diskfs.ops.exists(`${V}/tiny-Q4.gguf`), true);
  assert.deepEqual(mounts.scanModels(chosen), [{ name: 'tiny-Q4.gguf', size: 1234 }]);

  // A download lands on the drive, not in the default folder.
  await diskfs.ops.write(`${V}/new.gguf`, 'abc');
  assert.equal(fs.existsSync(path.join(drive, 'LLMs', 'new.gguf')), true);

  // The choice is remembered across restarts.
  mounts.init(userData);
  assert.equal(mounts.modelsFolder(), chosen);

  // Drive unplugged: the path still points at the drive (nothing is written to the default folder behind the person's back).
  fs.renameSync(drive, `${drive}-gone`);
  assert.equal(mounts.modelsFolderReady(), false);
  assert.equal(await diskfs.ops.exists(`${V}/tiny-Q4.gguf`), false);
  assert.equal(diskfs.real(`${V}/tiny-Q4.gguf`).startsWith(drive), true);
  fs.renameSync(`${drive}-gone`, drive);
  assert.equal(mounts.modelsFolderReady(), true);

  // A drive with no models gets a new folder name; back to the default.
  assert.equal(mounts.modelsFolderOn(path.join(tmp, 'empty')), path.join(tmp, 'empty', 'Atlas models'));
  mounts.setModelsFolder(null);
  assert.equal(diskfs.real(`${V}/a.gguf`).startsWith(path.join(userData, 'data')), true);

  // Drives as Windows reports them: removable and fixed only.
  const found = mounts.parseDrives([{ DeviceID: 'C:', DriveType: 3, VolumeName: 'OS', Size: '500', FreeSpace: '100' }, { DeviceID: 'e:', DriveType: 2, VolumeName: 'STICK', Size: '64', FreeSpace: '60' }, { DeviceID: 'D:', DriveType: 5 }, { DeviceID: 'Z:', DriveType: 4 }]);
  assert.deepEqual(found.map((d) => [d.letter, d.kind]), [['C:', 'fixed'], ['E:', 'removable']]);
  console.log('MOUNTS TEST PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
