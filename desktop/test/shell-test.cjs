'use strict';
// Shell access draft: refuses unless on and approved; runs a command in a folder and returns its output.
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { runShell, startShell, folderAllowed, blockedReason } = require('../lib/shell.cjs');

(async () => {
  await assert.rejects(runShell({ command: 'echo hi', cwd: os.tmpdir(), enabled: false, approved: true }), /off/);
  await assert.rejects(runShell({ command: 'echo hi', cwd: os.tmpdir(), enabled: true, approved: false }), /approved/);
  await assert.rejects(runShell({ command: 'echo hi', cwd: '/no/such/folder', enabled: true, approved: true }), /folder/);
  for (const bad of ['Remove-Item -Recurse -Force C:\\', 'rm -rf /', 'rd /s /q C:\\', 'rd /s /q C:\\Windows', 'rd C:\\Users', 'Format-Volume -DriveLetter D', 'shutdown /s /t 0', 'Stop-Computer', 'Set-ExecutionPolicy Unrestricted', 'diskpart', 'del /s /q C:\\Windows\\System32', 'bcdedit /set']) {
    assert.ok(blockedReason(bad), `should block: ${bad}`);
    await assert.rejects(runShell({ command: bad, cwd: os.tmpdir(), enabled: true, approved: true }), /does not run commands/);
  }
  for (const fine of ['npm install', 'git status', 'Get-ChildItem', 'Remove-Item build -Recurse', 'rm -rf node_modules', 'rd build', 'node card.js', 'echo order', 'dir C:\\Users\\me\\project']) {
    assert.strictEqual(blockedReason(fine), null, `should allow: ${fine}`);
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-shell-'));
  const inside = path.join(root, 'project');
  fs.mkdirSync(inside);
  assert.ok(folderAllowed(inside, [root]));
  assert.ok(folderAllowed(root, [root]));
  assert.ok(folderAllowed(os.tmpdir(), []));
  assert.ok(!folderAllowed(os.tmpdir(), [inside]));
  assert.ok(!folderAllowed(`${root}-other`, [root]));
  await assert.rejects(runShell({ command: 'echo hi', cwd: os.tmpdir(), enabled: true, approved: true, folders: [inside] }), /outside the folders/);
  const echo = process.platform === 'win32' ? 'Write-Output hello' : 'echo hello';
  const chunks = [];
  const ran = await startShell({ command: echo, cwd: inside, enabled: true, approved: true, folders: [root] }, (c) => chunks.push(c)).done;
  assert.strictEqual(ran.code, 0); assert.match(chunks.join(''), /hello/); assert.match(ran.output, /hello/); assert.strictEqual(ran.stopped, false);
  const slow = process.platform === 'win32' ? 'Start-Sleep -Seconds 30' : 'sleep 30';
  const long = startShell({ command: slow, cwd: inside, enabled: true, approved: true });
  await new Promise((r) => setTimeout(r, 300));
  const started = Date.now();
  assert.ok(long.stop());
  const end = await long.done;
  assert.ok(end.stopped); assert.ok(Date.now() - started < 10000, 'stop ends the command quickly');
  assert.strictEqual(long.stop(), false);
  // A command that runs past its limit is stopped and says so.
  const limited = await startShell({ command: slow, cwd: inside, enabled: true, approved: true, timeoutMs: 300 }).done;
  assert.strictEqual(limited.timedOut, true, 'timeout is reported');
  assert.strictEqual(limited.stopped, false, 'a timeout is not a person stop');
  if (process.platform === 'win32') {
    const r = await runShell({ command: 'Write-Output hello', cwd: os.tmpdir(), enabled: true, approved: true });
    assert.strictEqual(r.code, 0); assert.match(r.output, /hello/);
  }
  console.log('shell-test ok');
})().catch((e) => { console.error(e); process.exit(1); });
