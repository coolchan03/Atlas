'use strict';
// Shell access draft: refuses unless on and approved; runs a command in a folder and returns its output.
const assert = require('node:assert');
const os = require('node:os');
const { runShell } = require('../lib/shell.cjs');

(async () => {
  await assert.rejects(runShell({ command: 'echo hi', cwd: os.tmpdir(), enabled: false, approved: true }), /off/);
  await assert.rejects(runShell({ command: 'echo hi', cwd: os.tmpdir(), enabled: true, approved: false }), /approved/);
  await assert.rejects(runShell({ command: 'echo hi', cwd: '/no/such/folder', enabled: true, approved: true }), /folder/);
  if (process.platform === 'win32') {
    const r = await runShell({ command: 'Write-Output hello', cwd: os.tmpdir(), enabled: true, approved: true });
    assert.strictEqual(r.code, 0); assert.match(r.output, /hello/);
  }
  console.log('shell-test ok');
})().catch((e) => { console.error(e); process.exit(1); });
