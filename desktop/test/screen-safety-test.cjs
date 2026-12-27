'use strict';
// AG-006/AG-007: trusted host approval and fresh pre-action UI Automation checks for screen control.
const assert = require('node:assert');
const screen = require('../lib/screen.cjs');

const baseElements = [
  { name: 'Save', type: 'Button', automationId: 'btnSave', x: 100, y: 200, w: 80, h: 30, enabled: true },
  { name: 'Toolbar', type: 'Button', automationId: 'btnBar', x: 0, y: 0, w: 40, h: 20, enabled: true },
];
const baseLook = () => ({
  window: 'Invoice - Ledger', hwnd: 42, processId: 900, hung: false,
  windowBounds: { x: 0, y: 0, w: 1200, h: 800 }, screen: { x: 0, y: 0, w: 1920, h: 1080 },
  focused: { name: 'Amount', type: 'Edit', automationId: 'txtAmount' },
  elements: baseElements.map((el) => ({ ...el })), windows: [{ app: 'ledger', title: 'Invoice - Ledger', hwnd: 42 }],
});

function makeCtl({ freshFor = () => null, enabled = () => true } = {}) {
  const state = { enabled: true };
  const actions = [];
  let reads = 0;
  const run = async (script, input) => {
    if (script.includes('UIAutomation')) {
      // The first UIAutomation read is the observation; later reads are fresh pre-action re-reads.
      const fresh = reads++ === 0 ? baseLook() : freshFor(input, actions);
      return { code: 0, out: JSON.stringify(fresh || baseLook()) };
    }
    actions.push(input || {});
    return { code: 0, out: '{"ok":true}' };
  };
  const raw = screen.create({ run, isEnabled: () => enabled(state) });
  let currentObs;
  const attach = (req) => screen.hostRequest({ ...(req || {}), observationId: req && req.observationId !== undefined ? req.observationId : currentObs });
  const ctl = {
    look: async (req) => { const seenLook = await raw.look(req); currentObs = seenLook.observationId; return seenLook; },
    click: (req) => raw.click(attach(req)),
    type: (req) => raw.type(attach(req)),
    key: (req) => raw.key(attach(req)),
    scroll: (req) => raw.scroll(attach(req)),
    drag: (req) => raw.drag(attach(req)),
    launch: (req) => raw.launch(attach(req)),
    focus: (req) => raw.focus(attach(req)),
    wait: (req) => raw.wait(attach(req)),
  };
  return { ctl, actions, state };
}

(async () => {
  // Fresh look and element click pass, use the centre, require after-action observation, and consume the look.
  const ok = makeCtl();
  const seen = await ok.ctl.look(screen.hostRequest({}));
  assert.strictEqual(seen.elements[0].automationId, 'btnSave');
  const clicked = await ok.ctl.click(screen.hostRequest({ element: 1 }));
  assert.strictEqual(clicked.x, 140);
  assert.strictEqual(clicked.y, 215);
  assert.strictEqual(clicked.observationRequired, true);
  assert.strictEqual(ok.actions.length, 1);
  await assert.rejects(ok.ctl.click(screen.hostRequest({ element: 1 })), /Look at the screen first/);
  await assert.rejects(ok.ctl.type(screen.hostRequest({ text: 'x' })), /Look at the screen first/);

  // Fake/forged renderer fields and missing host mark are refused before any PowerShell runs.
  const raw = makeCtl();
  await assert.rejects(raw.ctl.look({ approved: true }), /host has not approved/);
  await assert.rejects(raw.ctl.look({ enabled: true }), /host has not approved/);
  const marked = screen.hostRequest({ observationId: 'x', approved: true, enabled: true });
  assert.strictEqual(marked.approved, undefined);
  assert.strictEqual(marked.enabled, undefined);
  assert.strictEqual(Object.keys(marked).includes('approved'), false);
  assert.strictEqual('approved' in marked, false);
  const overlapping = [{ name: 'One', type: 'Button', x: 0, y: 0, w: 20, h: 20 }, { name: 'Two', type: 'Button', x: 5, y: 5, w: 20, h: 20 }];
  assert.throws(() => screen.elementAtPoint({ elements: overlapping }, 10, 10), /more than one control/);
  assert.throws(() => screen.elementAtPoint({ elements: baseElements }, 900, 900), /not on a named control/);

  // A look older than 10 seconds is refused by the controller.
  const stale = makeCtl();
  await stale.ctl.look(screen.hostRequest({}));
  const oldAt = Date.now() - screen.LOOK_MAX_AGE_MS - 1;
  // clickTarget enforces the short TTL directly (used by the controller after checkObservation).
  assert.throws(() => screen.clickTarget({ ...baseLook(), at: oldAt }, { element: 1 }), /10 seconds old/);
  assert.strictEqual(screen.LOOK_MAX_AGE_MS, 10000);

  // Moved button: bounds differ in the fresh read -> refused, no click sent.
  const moved = makeCtl({ freshFor: () => ({ ...baseLook(), elements: baseElements.map((el, i) => (i === 0 ? { ...el, y: 260 } : el)) }) });
  await moved.ctl.look(screen.hostRequest({}));
  await assert.rejects(moved.ctl.click(screen.hostRequest({ element: 1 })), /moved or resized/);
  assert.strictEqual(moved.actions.length, 0);

  // Modal window appears: title/handle changed in fresh read -> refused.
  const modal = makeCtl({ freshFor: () => ({ ...baseLook(), window: 'Confirm save - Ledger', hwnd: 99 }) });
  await modal.ctl.look(screen.hostRequest({}));
  await assert.rejects(modal.ctl.click(screen.hostRequest({ element: 1 })), /title changed|active window changed/);
  assert.strictEqual(modal.actions.length, 0);

  // Delayed overlay: another interactive control covers the target centre -> refused.
  const overlay = makeCtl({ freshFor: () => ({
    ...baseLook(),
    elements: [...baseElements.map((el) => ({ ...el })), { name: 'Sign in', type: 'MenuItem', automationId: 'overlay', x: 110, y: 195, w: 90, h: 30, enabled: true }],
  }) });
  await overlay.ctl.look(screen.hostRequest({}));
  await assert.rejects(overlay.ctl.click(screen.hostRequest({ element: 1 })), /now covers the target/);
  assert.strictEqual(overlay.actions.length, 0);

  // Focus moved (dropdown/tab change) before typing -> refused.
  const focus = makeCtl({ freshFor: () => ({ ...baseLook(), focused: { name: 'Date', type: 'Edit', automationId: 'txtDate' } }) });
  await focus.ctl.look(screen.hostRequest({}));
  await assert.rejects(focus.ctl.type(screen.hostRequest({ text: 'hello' })), /Keyboard focus moved/);
  assert.strictEqual(focus.actions.length, 0);

  // Same window scrolls / zoom changes window bounds -> refused before scroll and drag.
  const zoom = makeCtl({ freshFor: () => ({ ...baseLook(), windowBounds: { x: 0, y: 0, w: 1280, h: 800 } }) });
  await zoom.ctl.look(screen.hostRequest({}));
  await assert.rejects(zoom.ctl.scroll(screen.hostRequest({ direction: 'down' })), /moved or resized/);
  assert.strictEqual(zoom.actions.length, 0);
  const zoomDrag = makeCtl({ freshFor: () => ({ ...baseLook(), windowBounds: { x: 0, y: 0, w: 1280, h: 800 } }) });
  await zoomDrag.ctl.look(screen.hostRequest({}));
  await assert.rejects(zoomDrag.ctl.drag(screen.hostRequest({ fromX: 10, fromY: 10, toX: 100, toY: 80 })), /moved or resized/);

  // A new element on the same point (dropdown/scroll changed the control under the point) -> refused.
  const pointChanged = makeCtl({ freshFor: () => ({
    ...baseLook(),
    elements: baseElements.map((el, i) => (i === 1 ? { ...el, name: 'Other', automationId: 'other' } : el)),
  }) });
  await pointChanged.ctl.look(screen.hostRequest({}));
  await assert.rejects(pointChanged.ctl.click(screen.hostRequest({ x: 10, y: 10 })), /no longer on the screen|changed or is ambiguous/);
  assert.strictEqual(pointChanged.actions.length, 0);

  // A unique named coordinate click works after fresh verification, and points to that control's current identity.
  const pointOk = makeCtl();
  await pointOk.ctl.look(screen.hostRequest({}));
  const pointClick = await pointOk.ctl.click(screen.hostRequest({ x: 10, y: 10 }));
  assert.strictEqual(pointClick.x, 10);
  assert.strictEqual(pointClick.clicked, 'the point 10, 10');

  // Hung window is refused; delayed answer is never treated as ready.
  const hung = makeCtl({ freshFor: () => ({ ...baseLook(), hung: true }) });
  await hung.ctl.look(screen.hostRequest({}));
  await assert.rejects(hung.ctl.click(screen.hostRequest({ element: 1 })), /not responding/);

  // Force-disabling screen control mid-run stops the next action before any pre-check or click.
  const disabled = makeCtl({ enabled: (state) => state.enabled });
  await disabled.ctl.look(screen.hostRequest({}));
  disabled.state.enabled = false;
  await assert.rejects(disabled.ctl.click(screen.hostRequest({ element: 1 })), /Screen control is off/);
  assert.strictEqual(disabled.actions.length, 0);

  // A look captured by a different observation id is refused.
  const observed = makeCtl();
  await observed.ctl.look(screen.hostRequest({}));
  await assert.rejects(observed.ctl.click(screen.hostRequest({ element: 1, observationId: 'obs-other' })), /changed since that look/);

  console.log('screen-safety-test ok');
})().catch((error) => { console.error(error); process.exit(1); });
