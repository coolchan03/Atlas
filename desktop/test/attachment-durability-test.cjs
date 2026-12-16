'use strict';
// A picked file is copied into app data before its chat attachment is considered durable.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

async function run() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas attachment '));
  try {
    const source = path.join(base, 'bank statement with spaces.txt');
    const data = path.join(base, 'user data');
    fs.mkdirSync(data);
    fs.writeFileSync(source, 'UNIQUE-ATTACHMENT-SENTENCE-82D4');

    const diskfsPath = require.resolve('../lib/diskfs.cjs');
    let diskfs = require(diskfsPath);
    diskfs.init(data);
    diskfs.allow(source);
    const picked = diskfs.virtualFor(source);
    const saved = '/atlas/files/attachments/chat-copy_statement.txt';
    await diskfs.ops.copy(picked, saved);
    assert.match(Buffer.from(await diskfs.ops.read(saved)).toString('utf8'), /UNIQUE-ATTACHMENT-SENTENCE-82D4/);

    // A new main-process module has an empty allow-list, as it does after an app restart.
    delete require.cache[diskfsPath];
    diskfs = require(diskfsPath);
    diskfs.init(data);
    assert.match(Buffer.from(await diskfs.ops.read(saved)).toString('utf8'), /UNIQUE-ATTACHMENT-SENTENCE-82D4/);
    await assert.rejects(diskfs.ops.read(picked), /not been granted/);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}

run().then(() => console.log('attachment-durability-test ok'), (error) => { console.error(error); process.exitCode = 1; });
