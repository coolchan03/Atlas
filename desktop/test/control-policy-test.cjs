'use strict';
// node desktop/test/control-policy-test.cjs : the rules for letting the AI act on this PC.
const assert = require('node:assert/strict');
const { createPolicy, describe, capOutput, checkArgs } = require('../lib/control/policy.cjs');

(async () => {
  const asked = [];
  let answer = 'yes';
  const lines = [];
  const p = createPolicy({ ask: async (t, d, o) => { asked.push({ t, d, o }); return answer; }, log: (l) => lines.push(l) });

  // Off until switched on: nothing is even asked.
  assert.match(await p.authorize('shell.run', { command: 'dir' }), /switched off/);
  assert.equal(asked.length, 0);

  p.setEnabled(true);
  assert.equal(await p.authorize('shell.run', { command: 'dir' }), null);
  assert.equal(asked.length, 1);
  assert.match(asked[0].d, /Run this command \(PowerShell\):\ndir/);
  assert.equal(asked[0].o.canRemember, false);

  // Doing asks every time, even after "session".
  answer = 'session';
  assert.equal(await p.authorize('keys.type', { text: 'hi' }), null);
  assert.equal(await p.authorize('keys.type', { text: 'hi' }), null);
  assert.equal(asked.length, 3);

  // Looking can be remembered for the session; asked once.
  assert.equal(await p.authorize('screen.capture', {}), null);
  assert.equal(await p.authorize('screen.capture', {}), null);
  assert.equal(asked.length, 4);
  assert.equal(asked[3].o.canRemember, true);
  assert.ok(p.log().some((e) => e.outcome === 'allowed (earlier yes)'));

  // "No" is a sentence the model can read, and is logged.
  answer = 'no';
  assert.equal(await p.authorize('mouse.click', { x: 1, y: 2 }), 'The person said no.');
  assert.equal(p.log().at(-1).outcome, 'refused by the person');

  // Unknown actions are refused without asking.
  const before = asked.length;
  assert.match(await p.authorize('format.disk', {}), /no such action/);
  assert.equal(asked.length, before);

  // The stop shortcut halts what is running, switches control off and forgets earlier yeses.
  let stopped = 0;
  p.onHalt(() => { stopped++; });
  p.halt();
  assert.equal(stopped, 1);
  assert.equal(p.isEnabled(), false);
  p.setEnabled(true);
  answer = 'yes';
  const n = asked.length;
  await p.authorize('screen.capture', {});
  assert.equal(asked.length, n + 1); // asked again: the earlier "session" yes did not survive
  assert.ok(lines.length >= 8 && lines.every((l) => JSON.parse(l).at));

  // Descriptions show exactly what will happen.
  assert.match(describe('mouse.click', { x: 10, y: 20, button: 'right', double: true }), /Double-click the right mouse button at 10, 20/);
  assert.match(describe('browser.open', { url: 'https://example.com' }), /https:\/\/example\.com/);

  // Arguments are checked before anything runs.
  assert.equal(checkArgs('shell.run', { command: 'dir' }), null);
  assert.match(checkArgs('shell.run', {}), /command is required/);
  assert.match(checkArgs('shell.run', { command: 'x', shell: 'bash' }), /powershell or cmd/);
  assert.match(checkArgs('mouse.move', { x: 'a', y: 1 }), /x must be a number/);
  assert.match(checkArgs('mouse.move', { x: 99999, y: 1 }), /between/);
  assert.equal(checkArgs('keys.press', { keys: 'ctrl+shift+t' }), null);
  assert.equal(checkArgs('keys.press', { keys: 'alt+f4' }), null);
  assert.match(checkArgs('keys.press', { keys: 'ctrl+alt+del+x' }), /should look like|must look like/);
  assert.match(checkArgs('browser.open', { url: 'file:///C:/secret' }), /http/);
  assert.match(checkArgs('browser.open', { url: 'javascript:alert(1)' }), /http/);

  // What is shown is what runs: nothing longer than the dialog shows in full is accepted, and the question has the whole text.
  const long = 'a'.repeat(2000);
  assert.equal(checkArgs('shell.run', { command: long }), null);
  assert.match(checkArgs('shell.run', { command: `${long}b` }), /longer than 2000/);
  assert.match(checkArgs('skill.run', { skill: 's', name: 'x.ps1', content: 'x'.repeat(8001) }), /longer than 8000/);
  assert.match(checkArgs('files.write', { path: 'C:\\a.txt', text: 'x'.repeat(5001) }), /longer than 5000/);
  assert.ok(describe('shell.run', { command: `${long}TAIL` }).endsWith('TAIL'));
  assert.ok(describe('skill.run', { skill: 's', name: 'x.ps1', content: `${'y'.repeat(7000)}END` }).includes('END'));

  // A stale question: stop is pressed while the question is open, then Allow is clicked. Nothing runs, nothing is remembered.
  {
    let release; let q = 0;
    const p2 = createPolicy({ ask: () => new Promise((r) => { release = () => r('session'); q++; }) });
    p2.setEnabled(true);
    const pending = p2.authorize('screen.capture', {});
    p2.halt();
    release();
    assert.match(await pending, /switched off while/);
    p2.setEnabled(true);
    const again = p2.authorize('screen.capture', {});
    release(); await again;
    assert.equal(q, 2); // asked again: the stale "session" answer was not remembered
  }

  // Wildcards cannot stop many programs; file paths must be full paths and are shown as they will really be used; notify asks every time with its text.
  assert.match(checkArgs('processes.stop', { name: '*' }), /no wildcards/);
  assert.equal(checkArgs('processes.stop', { name: 'notepad' }), null);
  assert.match(checkArgs('files.trash', { path: 'Documents' }), /full path/);
  assert.match(checkArgs('files.read', { path: '..\\x' }), /full path/);
  assert.equal(checkArgs('files.read', { path: 'C:\\Users\\me\\a.txt' }), null);
  assert.ok(describe('files.trash', { path: '/tmp/a/../b' }).includes(JSON.stringify(require('node:path').resolve('/tmp/a/../b'))));
  assert.match(checkArgs('files.read', { path: ' /tmp/a' }), /no spaces before or after/);
  assert.match(describe('notify', { title: 'Alert', body: 'Your account is locked' }), /Message: "Your account is locked"/);
  {
    const asks = [];
    const p3 = createPolicy({ ask: async (t, d, o) => { asks.push(o.canRemember); return 'session'; } });
    p3.setEnabled(true);
    await p3.authorize('notify', { title: 'a' }); await p3.authorize('notify', { title: 'b' });
    assert.deepEqual(asks, [false, false]); // asked each time, never "until I quit"
  }

  // Long output is cut with a note.
  const big = 'a'.repeat(20000);
  const cut = capOutput(big, 1000);
  assert.ok(cut.length < 1100 && /19000 characters left out/.test(cut));
  assert.equal(capOutput('short'), 'short');
  console.log('CONTROL POLICY TEST PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
