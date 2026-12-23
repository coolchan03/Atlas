'use strict';
// Audit D01: Windows job limits, budgets, folder boundary and cleanup rules for the desktop shell.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const shell = require('../lib/shell.cjs');

(async () => {
  // Budgets are clamped: a caller cannot ask for an unlimited job or no timeout.
  assert.deepStrictEqual(shell.budgetsFor({}), {
    timeoutMs: shell.TIMEOUT_MS, memoryLimitMb: shell.DEFAULT_BUDGETS.memoryLimitMb,
    cpuLimitMs: shell.DEFAULT_BUDGETS.cpuLimitMs, maxProcesses: shell.DEFAULT_BUDGETS.maxProcesses,
  });
  assert.deepStrictEqual(shell.budgetsFor({ timeoutMs: 1e12, memoryLimitMb: 1e9, cpuLimitMs: 1e12, maxProcesses: 9999 }), {
    timeoutMs: shell.TIMEOUT_MS, memoryLimitMb: 4096, cpuLimitMs: 30 * 60 * 1000, maxProcesses: 64,
  });
  assert.deepStrictEqual(shell.budgetsFor({ timeoutMs: 1, memoryLimitMb: 1, cpuLimitMs: 1, maxProcesses: 0 }), {
    timeoutMs: 100, memoryLimitMb: 128, cpuLimitMs: 1000, maxProcesses: 1,
  });

  // The launcher is a fixed script: it makes a job, sets the four limits, assigns itself, and reads the command from env.
  const script = shell.JOB_LAUNCHER_SCRIPT;
  for (const needle of ['CreateJobObject', 'SetInformationJobObject', 'AssignProcessToJobObject', 'GetCurrentProcess', '0x2000', '0x0200', '0x0004', '0x0008', 'ATLAS_SHELL_COMMAND', 'ATLAS_JOB_SPEC']) {
    assert.ok(script.includes(needle), `launcher must contain ${needle}`);
  }
  assert.match(shell.ISOLATION.windows, /Job Object/);
  assert.match(shell.ISOLATION.windows, /Not a filesystem sandbox/);

  // The child environment loses the app's own ATLAS_* variables but keeps the command and job limits.
  process.env.ATLAS_TEST_SECRET = 'do-not-leak';
  const env = shell.childEnv('echo hi', shell.budgetsFor({}), 'win32');
  delete process.env.ATLAS_TEST_SECRET;
  assert.strictEqual(env.ATLAS_TEST_SECRET, undefined);
  assert.strictEqual(env.ATLAS_SHELL_COMMAND, 'echo hi');
  assert.deepStrictEqual(JSON.parse(env.ATLAS_JOB_SPEC), { memoryLimitMb: shell.DEFAULT_BUDGETS.memoryLimitMb, cpuLimitMs: shell.DEFAULT_BUDGETS.cpuLimitMs, maxProcesses: shell.DEFAULT_BUDGETS.maxProcesses });
  const plain = shell.childEnv('echo hi', shell.budgetsFor({}), 'linux');
  assert.strictEqual(plain.ATLAS_JOB_SPEC, undefined);

  // A symlink inside an allowed folder that points outside is not inside it.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-iso-'));
  const allowed = path.join(root, 'allowed');
  const outside = path.join(root, 'outside');
  fs.mkdirSync(allowed);
  fs.mkdirSync(outside);
  const link = path.join(allowed, 'link');
  try { fs.symlinkSync(outside, link, 'dir'); } catch { /* some Windows setups need extra rights */ }
  if (fs.existsSync(link)) {
    assert.strictEqual(shell.folderAllowed(link, [allowed]), false, 'a symlink escaping the allowed folder is refused');
  }
  assert.strictEqual(shell.folderAllowed(outside, [allowed]), false);

  // A real command still runs inside the allowed folder and leaves no active child behind.
  const inside = path.join(allowed, 'project');
  fs.mkdirSync(inside);
  const echo = process.platform === 'win32' ? 'Write-Output iso' : 'echo iso';
  const ran = await shell.runShell({ command: echo, cwd: inside, enabled: true, approved: true, folders: [allowed] });
  assert.strictEqual(ran.code, 0);
  assert.match(ran.output, /iso/);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.strictEqual(shell.activeShellCount(), 0);

  // Stop and timeout both end the command and clean up the running count.
  const slow = process.platform === 'win32' ? 'Start-Sleep -Seconds 30' : 'sleep 30';
  const job = shell.startShell({ command: slow, cwd: inside, enabled: true, approved: true, folders: [allowed] });
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.ok(job.stop());
  const ended = await job.done;
  assert.strictEqual(ended.stopped, true);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.strictEqual(shell.activeShellCount(), 0, 'no child remains after stop');
  const limited = await shell.startShell({ command: slow, cwd: inside, enabled: true, approved: true, folders: [allowed], timeoutMs: 200 }).done;
  assert.strictEqual(limited.timedOut, true);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.strictEqual(shell.activeShellCount(), 0, 'no child remains after timeout');
  console.log('shell-isolation-test ok');
})().catch((e) => { console.error(e); process.exit(1); });
