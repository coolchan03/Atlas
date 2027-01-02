'use strict';
// Windows agent mode: one "Allow for this task" covers the task's clicks and typing, and the window the approval
// prompt pushed to the back is put in front again before the action.
const assert = require('node:assert/strict');
const grantsLib = require('../lib/grants.cjs');
const screenLib = require('../lib/screen.cjs');

const OWN = 111;
const page = (processId, hwnd, window) => ({
  window, hwnd, processId, process: window, screen: { x: 0, y: 0, w: 1920, h: 1080 }, windowBounds: { x: 0, y: 0, w: 800, h: 600 },
  elements: [{ name: 'Save', type: 'Button', x: 10, y: 10, w: 50, h: 20, enabled: true }], windows: [], focused: null,
});

(async () => {
  let prompts = 0;
  const grants = grantsLib.createGrants({ confirm: async (ask) => { prompts += 1; return ask.allowTask ? 'task' : true; } });
  const click = (params) => grants.authorize({ action: 'screen:click', params, senderId: 1 });
  await click({ leaseId: 'chat:a', element: 1 });
  await click({ leaseId: 'chat:a', element: 2 });
  await grants.authorize({ action: 'screen:type', params: { leaseId: 'chat:a', text: 'hi' }, senderId: 1 });
  assert.equal(prompts, 1, 'one yes covers the task');
  await click({ leaseId: 'chat:b', element: 1 });
  assert.equal(prompts, 2, 'another task asks again');
  await grants.authorize({ action: 'screen:launch', params: { leaseId: 'chat:a', target: 'powershell', args: ['-c', 'x'] }, senderId: 1 });
  await grants.authorize({ action: 'screen:clipboard', params: { leaseId: 'chat:a', action: 'get' }, senderId: 1 });
  assert.equal(prompts, 4, 'arguments and clipboard always ask');
  grants.endTask(1, 'chat:a');
  await click({ leaseId: 'chat:a', element: 1 });
  assert.equal(prompts, 5, 'an ended task asks again');
  grants.revokeAll();
  await click({ leaseId: 'chat:a', element: 1 });
  assert.equal(prompts, 6, 'turning control off forgets the yes');

  let front = page(222, 5, 'Notepad');
  const scripts = [];
  const run = async (text) => {
    if (text.includes('FindAll')) return { code: 0, out: JSON.stringify(front), err: '' };
    if (text.includes('IsIconic($h)')) { scripts.push('focus'); front = page(222, 5, 'Notepad'); }
    else if (text.includes('mouse_event($down')) scripts.push('click');
    return { code: 0, out: '{"ok":true}', err: '' };
  };
  const screen = screenLib.create({ run, isEnabled: () => true, ownProcessId: OWN });
  const req = (extra) => screenLib.hostRequest({ leaseId: 'chat:a', ...extra });
  let look = await screen.look(req());
  front = page(OWN, 9, 'Atlantis'); // the approval prompt closed and left Atlantis in front
  await screen.click(req({ observationId: look.observationId, element: 1 }));
  assert.deepEqual(scripts, ['focus', 'click']);

  scripts.length = 0;
  look = await screen.look(req());
  front = page(333, 7, 'Bank'); // the person switched to something else: never pull focus away or click
  await assert.rejects(screen.click(req({ observationId: look.observationId, element: 1 })), /changed/);
  assert.deepEqual(scripts, []);
  console.log('screen-task-approval-test ok');
})().catch((e) => { console.error(e); process.exit(1); });
