'use strict';
// OpenClaw command-line bridge: finds the program, sends a task by file, reads the answer from its JSON, and refuses unsafe names.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cli = require('../lib/openclawCli.cjs');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-openclaw-'));
const fake = path.join(dir, 'openclaw');
// A stand-in OpenClaw: prints a log line before its JSON, like the real one can.
fs.writeFileSync(fake, `#!/usr/bin/env node
const fs = require('fs');
const a = process.argv.slice(2);
if (a[0] === '--version') { console.log('OpenClaw 2026.1.0'); process.exit(0); }
if (a[0] === 'gateway') { console.log('{"rpc":"ok"}'); process.exit(0); }
if (a[0] === 'sleep') { setTimeout(() => {}, 60000); return; }
const file = a[a.indexOf('--message-file') + 1];
const task = fs.readFileSync(file, 'utf8');
if (task === 'FAIL') { console.error('model offline\\nmore detail'); process.exit(3); }
if (task === 'SILENT') { console.log('{"payloads":[]}'); process.exit(0); }
const agent = a.includes('--agent') ? a[a.indexOf('--agent') + 1] : '-';
const session = a.includes('--session-key') ? a[a.indexOf('--session-key') + 1] : '-';
console.log('[gateway] connected');
console.log(JSON.stringify({ payloads: [{ text: 'echo: ' + task + ' | ' + agent + ' | ' + session }] }));
`, { mode: 0o755 });

(async () => {
  // Finding the program.
  const env = { ATLAS_OPENCLAW_PATH: fake, PATH: '/nowhere' };
  assert.strictEqual(cli.findOpenClaw(env, 'linux'), fake);
  assert.strictEqual(cli.findOpenClaw({ PATH: '/nowhere' }, 'linux'), '');
  const winList = cli.candidatePaths({ PATH: 'C:\\Tools;C:\\Bin', APPDATA: 'C:\\Users\\me\\AppData\\Roaming' }, 'win32');
  assert.ok(winList.includes('C:\\Users\\me\\AppData\\Roaming\\npm\\openclaw.cmd'), 'npm global shim is searched on Windows');
  assert.ok(winList.includes('C:\\Tools\\openclaw.cmd') && winList.includes('C:\\Bin\\openclaw.exe'));

  // Reading the answer from every shape Street Advisory reads.
  assert.strictEqual(cli.projectAnswer({ final: ' done ' }), 'done');
  assert.strictEqual(cli.projectAnswer({ payloads: [{ text: 'a' }, { text: 'b' }] }), 'a\nb');
  assert.strictEqual(cli.projectAnswer({ choices: [{ message: { role: 'assistant', content: 'hi' } }] }), 'hi');
  assert.strictEqual(cli.projectAnswer({ result: { payloads: [{ text: 'deep' }] } }), 'deep');
  assert.strictEqual(cli.projectAnswer({ result: { meta: { finalAssistantVisibleText: 'meta' } } }), 'meta');
  assert.strictEqual(cli.projectAnswer({ model: 'x', usage: { text: 'not an answer' } }), '');
  assert.strictEqual(cli.projectAnswer(null), '');
  assert.deepStrictEqual(cli.extractJson('log line\n{"a":\n1}'), { a: 1 });
  assert.strictEqual(cli.extractJson('no json here'), null);

  // A real round trip through a real child process, with the task carried in a file.
  process.env.ATLAS_OPENCLAW_PATH = fake;
  const ok = await cli.agentTask({ task: 'say "hi" && echo $HOME', agent: 'main', session: 'atlas:chat1' });
  assert.deepStrictEqual(ok, { ok: true, text: 'echo: say "hi" && echo $HOME | main | atlas:chat1' });
  assert.match((await cli.agentTask({ task: 'plain' })).text, /\| - \| -$/);

  // Refusals that never start a process.
  assert.strictEqual((await cli.agentTask({ task: '  ' })).reason, 'empty');
  assert.strictEqual((await cli.agentTask({ task: 'x', agent: 'main; rm -rf /' })).reason, 'bad-agent');
  assert.strictEqual((await cli.agentTask({ task: 'x', session: 'a b' })).reason, 'bad-session');
  await assert.rejects(cli.runOpenClaw(fake, ['agent', '& calc']), /will not pass/);

  // Failure, empty reply, timeout, and not installed.
  const failed = await cli.agentTask({ task: 'FAIL' });
  assert.strictEqual(failed.reason, 'failed'); assert.strictEqual(failed.message, 'model offline');
  assert.strictEqual((await cli.agentTask({ task: 'SILENT' })).reason, 'bad-reply');
  const slow = await cli.runOpenClaw(fake, ['sleep'], { timeoutMs: 300 });
  assert.strictEqual(slow.timedOut, true);
  process.env.ATLAS_OPENCLAW_PATH = path.join(dir, 'missing');
  const none = await cli.agentTask({ task: 'x' }, { find: () => '' });
  assert.strictEqual(none.reason, 'not-installed');

  // Status.
  process.env.ATLAS_OPENCLAW_PATH = fake;
  const st = await cli.status();
  assert.deepStrictEqual([st.installed, st.version, st.gatewayReady], [true, 'OpenClaw 2026.1.0', true]);
  assert.strictEqual((await cli.status({ find: () => '' })).installed, false);

  // The task file is removed afterwards.
  const left = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('atlas-openclaw-'));
  assert.strictEqual(left.length, 0, 'no temp task folders left behind');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('openclaw-cli-test ok');
})().catch((e) => { console.error(e); process.exit(1); });
