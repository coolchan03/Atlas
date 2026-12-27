'use strict';
/**
 * Audit A04: desktop screen control uses one expiring lease per task, a controlled window identity, serialized
 * input, observation ownership and cancellation. Run: node desktop/test/screen-lease-test.cjs
 */
const assert = require('node:assert/strict');
const screen = require('../lib/screen.cjs');
const screenLease = require('../lib/screenLease.cjs');

const windowData = (hwnd, title = 'Notepad') => ({
  window: title, hwnd, processId: 900, windowBounds: { x: 0, y: 0, w: 1200, h: 800 },
  screen: { x: 0, y: 0, w: 1920, h: 1080 },
  focused: { name: 'Body', type: 'Edit', automationId: 'txtBody' },
  elements: [{ name: 'Save', type: 'Button', automationId: 'btnSave', x: 100, y: 200, w: 80, h: 30, enabled: true }],
  windows: [{ app: 'notepad', title, hwnd }],
});

function makeController({ now = () => 100000, leaseTtlMs = 30000 } = {}) {
  const state = { activeHwnd: 77, mouseGate: null, lookGate: null, mouseStarted: 0, aborted: 0 };
  const actions = [];
  state.openMouse = () => { state.mouseGate = new Promise((resolve) => { state.releaseMouse = resolve; }); };
  state.openLook = () => { state.lookGate = new Promise((resolve) => { state.releaseLook = resolve; }); };
  const wait = (gate, signal) => new Promise((resolve) => {
    if (!gate) { resolve(); return; }
    const onAbort = () => { state.aborted += 1; resolve(); };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    gate.then(() => { if (signal) signal.removeEventListener('abort', onAbort); resolve(); });
  });
  const run = async (script, input, opts = {}) => {
    if (script.includes('UIAutomation')) {
      if (state.lookGate) await wait(state.lookGate, opts.signal);
      if (opts.signal && opts.signal.aborted) return { code: -1, out: '', err: 'cancelled' };
      return { code: 0, out: JSON.stringify(windowData(state.activeHwnd)) };
    }
    if (script.includes('SetForegroundWindow') && input && input.hwnd) state.activeHwnd = input.hwnd;
    if (script.includes('mouse_event')) {
      state.mouseStarted += 1;
      if (state.mouseGate) await wait(state.mouseGate, opts.signal);
      if (opts.signal && opts.signal.aborted) return { code: -1, out: '', err: 'cancelled' };
    }
    actions.push({ script, input: input || {} });
    return { code: 0, out: '{"ok":true}' };
  };
  const ctl = screen.create({ run, isEnabled: () => true, now, leaseTtlMs });
  return {
    ctl, state, actions,
    look: (leaseId) => ctl.look(screen.hostRequest({ leaseId })),
    click: (leaseId, observationId, extra = {}) => ctl.click(screen.hostRequest({ leaseId, observationId, element: 1, ...extra })),
    cancel: (leaseId) => ctl.cancel(screen.hostRequest({ leaseId })),
    release: (leaseId) => ctl.release(screen.hostRequest({ leaseId })),
    status: () => ctl.leaseStatus(),
  };
}

const rejectsCode = async (promise, code, pattern) => {
  let error = null;
  try { await promise; } catch (caught) { error = caught; }
  assert.ok(error, `expected rejection with ${code}`);
  assert.equal(error.code, code);
  if (pattern) assert.match(error.message, pattern);
};

(async () => {
  // Lease-conflict and ownership: two agents cannot share one screen at once.
  let clock = 100000;
  const sim = makeController({ now: () => clock });
  const lookA = await sim.look('task-a');
  assert.equal(lookA.leaseId, 'task-a');
  assert.equal(lookA.windowIdentity.hwnd, 77);
  assert.equal(lookA.windowIdentity.title, 'Notepad');
  await rejectsCode(sim.look('task-b'), 'SCREEN_LEASE_CONFLICT', /Another task \(task-a\)/);
  await rejectsCode(sim.click('task-b', lookA.observationId), 'SCREEN_LEASE_CONFLICT', /Another task/);
  await rejectsCode(sim.release('task-b'), 'SCREEN_LEASE_CONFLICT', /does not own/);
  await rejectsCode(sim.cancel('task-b'), 'SCREEN_LEASE_CONFLICT', /does not own/);
  assert.equal(sim.actions.length, 0, 'a conflicting task never sends input');
  assert.equal(sim.status().leaseId, 'task-a');
  await sim.release('task-a');
  assert.equal(sim.status().active, false);
  await rejectsCode(sim.click('task-a', lookA.observationId), 'SCREEN_LEASE_REQUIRED', /Look at the screen first/);
  const lookB = await sim.look('task-b');
  assert.equal(lookB.leaseId, 'task-b');
  await rejectsCode(sim.click('task-b', lookA.observationId), 'SCREEN_OBSERVATION_STALE', /changed since that look/);
  assert.equal(sim.actions.length, 0, 'an old task observation cannot click under the new owner');
  await rejectsCode(sim.click('task-a', lookA.observationId), 'SCREEN_LEASE_CONFLICT');

  // Invalid lease ids fail closed before PowerShell runs.
  await rejectsCode(sim.look('bad lease id!'), 'SCREEN_LEASE_INVALID');

  // Inactivity expiry: a stale lease is released and a timed-out action is refused with a typed error.
  clock = 100000;
  const exp = makeController({ now: () => clock, leaseTtlMs: 5000 });
  const expLook = await exp.look('task-a');
  clock += 5001;
  await rejectsCode(exp.click('task-a', expLook.observationId), 'SCREEN_LEASE_EXPIRED', /lease expired/);
  const freshB = await exp.look('task-b');
  assert.equal(freshB.leaseId, 'task-b');

  // Serial input: two concurrent clicks under one lease cannot both use the same look or overlap PowerShell input.
  const serial = makeController();
  const serialLook = await serial.look('task-a');
  serial.state.openMouse();
  const first = serial.click('task-a', serialLook.observationId);
  const second = serial.click('task-a', serialLook.observationId);
  const secondCheck = rejectsCode(second, 'SCREEN_OBSERVATION_REQUIRED', /Look at the screen first/);
  secondCheck.catch(() => {});
  serial.state.releaseMouse();
  const firstResult = await first;
  assert.equal(firstResult.clicked, 'Button "Save"');
  await secondCheck;
  assert.equal(serial.actions.length, 1, 'only one mouse action reached Windows');
  assert.equal(serial.state.mouseStarted, 1);

  // Cancellation stops a queued action and an in-flight input before any success is reported.
  const cancelling = makeController();
  const cancelLook = await cancelling.look('task-a');
  cancelling.state.openMouse();
  const inFlight = cancelling.click('task-a', cancelLook.observationId);
  const queued = cancelling.click('task-a', cancelLook.observationId);
  const inFlightCheck = rejectsCode(inFlight, 'SCREEN_CANCELLED', /cancelled/);
  const queuedCheck = rejectsCode(queued, 'SCREEN_CANCELLED', /cancelled/);
  inFlightCheck.catch(() => {});
  queuedCheck.catch(() => {});
  await new Promise((resolve) => setImmediate(resolve));
  const cancelled = await cancelling.cancel('task-a');
  assert.equal(cancelled.cancelled, true);
  await inFlightCheck;
  await queuedCheck;
  assert.ok(cancelling.state.aborted >= 1, 'the active PowerShell call received an abort signal');
  assert.equal(cancelling.actions.length, 0, 'a cancelled action never completes an input step');
  await rejectsCode(cancelling.click('task-a', cancelLook.observationId), 'SCREEN_LEASE_REQUIRED', /Look at the screen first/);

  // Cancel also stops an in-flight look and frees the screen for the next task.
  const looking = makeController();
  looking.state.openLook();
  const blockedLook = looking.look('task-a');
  const blockedCheck = rejectsCode(blockedLook, 'SCREEN_CANCELLED', /cancelled/);
  blockedCheck.catch(() => {});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await looking.cancel('task-a')).cancelled, true);
  looking.state.releaseLook();
  await blockedCheck;
  const nextOwner = await looking.look('task-b');
  assert.equal(nextOwner.leaseId, 'task-b');

  // Controlled window identity: an observation from one window cannot match a lease bound to another window.
  const store = screenLease.createLeaseStore({ now: () => 10, ttlMs: 1000 });
  const lease = store.acquire({ leaseId: 'task-a' }, screenLease.windowIdentity(windowData(77)));
  const wrongWindow = { leaseId: 'task-a', windowIdentity: screenLease.windowIdentity(windowData(88, 'Other')) };
  assert.throws(() => store.assertObservationOwner(lease, wrongWindow, { leaseId: 'task-a' }), (error) => error.code === 'SCREEN_WINDOW_CHANGED');
  const wrongOwner = { leaseId: 'task-b', windowIdentity: screenLease.windowIdentity(windowData(77)) };
  assert.throws(() => store.assertObservationOwner(lease, wrongOwner, { leaseId: 'task-a' }), (error) => error.code === 'SCREEN_OBSERVATION_OWNER');

  // Focus changes the controlled window only after a fresh look, and a new task can take over after the old lease ends.
  const focus = makeController();
  const focusLook = await focus.look('task-a');
  await focus.release('task-a');
  const focusB = await focus.look('task-b');
  assert.equal(focusB.windowIdentity.hwnd, 77);
  assert.notEqual(focusLook.observationId, focusB.observationId);

  console.log('screen-lease-test ok');
})().catch((error) => { console.error(error); process.exit(1); });
