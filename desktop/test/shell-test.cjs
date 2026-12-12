'use strict';
// Shell access draft: refuses unless on and approved; runs a command in a folder and returns its output.
const assert = require('node:assert');
const os = require('node:os');
const { runShell, blockedReason } = require('../lib/shell.cjs');

(async () => {
  await assert.rejects(runShell({ command: 'echo hi', cwd: os.tmpdir(), enabled: false, approved: true }), /off/);
  await assert.rejects(runShell({ command: 'echo hi', cwd: os.tmpdir(), enabled: true, approved: false }), /approved/);
  await assert.rejects(runShell({ command: 'echo hi', cwd: '/no/such/folder', enabled: true, approved: true }), /folder/);
  for (const bad of ['Remove-Item -Recurse -Force C:\\', 'rm -rf /', 'Format-Volume -DriveLetter D', 'shutdown /s /t 0', 'Stop-Computer', 'Set-ExecutionPolicy Unrestricted', 'diskpart', 'del /s /q C:\\Windows\\System32', 'bcdedit /set']) {
    assert.ok(blockedReason(bad), `should block: ${bad}`);
    await assert.rejects(runShell({ command: bad, cwd: os.tmpdir(), enabled: true, approved: true }), /does not run commands/);
  }
  for (const fine of ['npm install', 'git status', 'Get-ChildItem', 'Remove-Item build -Recurse', 'rm -rf node_modules', 'dir C:\\Users\\me\\project']) {
    assert.strictEqual(blockedReason(fine), null, `should allow: ${fine}`);
  }
  if (process.platform === 'win32') {
    const r = await runShell({ command: 'Write-Output hello', cwd: os.tmpdir(), enabled: true, approved: true });
    assert.strictEqual(r.code, 0); assert.match(r.output, /hello/);
  }
  console.log('shell-test ok');
})().catch((e) => { console.error(e); process.exit(1); });
