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
    window: (req) => raw.window(attach(req)),
    clipboard: (req) => raw.clipboard(attach(req)),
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

  // Scrolling without a point uses the middle of the active window, not the mouse position.
  const scrollCtl = makeCtl();
  await scrollCtl.ctl.look(screen.hostRequest({}));
  const scrolled = await scrollCtl.ctl.scroll(screen.hostRequest({ direction: 'down', times: 2 }));
  assert.strictEqual(scrolled.x, 600);
  assert.strictEqual(scrolled.y, 400);
  assert.strictEqual(scrollCtl.actions.length, 1);
  assert.strictEqual(scrollCtl.actions[0].x, 600);
  assert.strictEqual(scrollCtl.actions[0].y, 400);
  assert.strictEqual(scrollCtl.actions[0].times, 2);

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

  // A look older than 3 minutes is refused by the controller.
  const stale = makeCtl();
  await stale.ctl.look(screen.hostRequest({}));
  const oldAt = Date.now() - screen.LOOK_MAX_AGE_MS - 1;
  // clickTarget enforces the short TTL directly (used by the controller after checkObservation).
  assert.throws(() => screen.clickTarget({ ...baseLook(), at: oldAt }, { element: 1 }), /3 minutes old/);
  assert.strictEqual(screen.LOOK_MAX_AGE_MS, 3 * 60 * 1000);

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

  // Middle click is allowed and the host passes the middle button to the click script.
  const middleLook = { ...baseLook(), at: 1000 };
  assert.strictEqual(screen.clickTarget(middleLook, { x: 10, y: 10, button: 'middle' }, 1001).button, 'middle');
  const middle = makeCtl();
  await middle.ctl.look(screen.hostRequest({}));
  const middleClick = await middle.ctl.click(screen.hostRequest({ element: 1, button: 'middle' }));
  assert.strictEqual(middleClick.button, 'middle');
  assert.strictEqual(middle.actions[0].button, 'middle');

  // Launch accepts checked arguments and a working folder, and quotes arguments with spaces.
  assert.strictEqual(screen.quoteWindowsArg('plain'), 'plain');
  assert.strictEqual(screen.quoteWindowsArg('a b'), '"a b"');
  assert.strictEqual(screen.quoteWindowsArg('C:\\x y\\'), '"C:\\x y\\\\"');
  assert.deepStrictEqual(screen.launchRequest({ target: 'notepad', args: 'C:\\My Notes.txt', workingFolder: ' C:\\Work ' }), {
    target: 'notepad', args: ['C:\\My Notes.txt'], argumentList: '"C:\\My Notes.txt"', workingFolder: 'C:\\Work',
  });
  assert.throws(() => screen.launchArgs({ args: ['a\nb'] }), /characters/);
  assert.throws(() => screen.launchArgs({ args: Array(21).fill('x') }), /20 arguments/);
  assert.throws(() => screen.launchArgs({ args: [12] }), /text/);
  assert.throws(() => screen.launchRequest({ target: 'notepad', workingFolder: '-bad' }), /folder path/);
  const argLaunch = makeCtl();
  const launchedWithArgs = await argLaunch.ctl.launch({ target: 'notepad', args: ['C:\\My Notes.txt'], workingFolder: 'C:\\Work' });
  assert.strictEqual(launchedWithArgs.launched, 'notepad');
  assert.strictEqual(launchedWithArgs.argCount, 1);
  assert.strictEqual(argLaunch.actions[0].argumentList, '"C:\\My Notes.txt"');
  assert.strictEqual(argLaunch.actions[0].workingFolder, 'C:\\Work');
  assert.strictEqual(argLaunch.actions[0].target, 'notepad');

  // Keys: Win shortcuts and media/volume keys use virtual keys; alt+f4 and ctrl+shift+esc use SendKeys; bad keys refuse.
  assert.deepStrictEqual(screen.keyPlan('win+r'), { kind: 'vk', vks: [0x5B, 0x52] });
  assert.deepStrictEqual(screen.keyPlan('win'), { kind: 'vk', vks: [0x5B] });
  assert.deepStrictEqual(screen.keyPlan('win+shift+s'), { kind: 'vk', vks: [0x5B, 0x10, 0x53] });
  assert.deepStrictEqual(screen.keyPlan('volumeup'), { kind: 'vk', vks: [0xAF] });
  assert.deepStrictEqual(screen.keyPlan('volumemute'), { kind: 'vk', vks: [0xAD] });
  assert.strictEqual(screen.keyPlan('alt+f4').keys, '%{F4}');
  assert.strictEqual(screen.keyPlan('ctrl+shift+esc').keys, '^+{ESC}');
  assert.strictEqual(screen.keyPlan('ctrl+period').keys, '^.');
  assert.strictEqual(screen.keyPlan('ctrl+plus').keys, '^{+}');
  assert.strictEqual(screen.keyPlan('bogus'), null);
  assert.strictEqual(screen.keyPlan('ctrl+'), null);
  const winKey = makeCtl();
  await winKey.ctl.look(screen.hostRequest({}));
  await winKey.ctl.key({ combo: 'win+r' });
  assert.deepStrictEqual(winKey.actions[0].vks, [0x5B, 0x52]);
  await winKey.ctl.look(screen.hostRequest({}));
  await winKey.ctl.key({ combo: 'volumeup' });
  assert.deepStrictEqual(winKey.actions[1].vks, [0xAF]);
  await winKey.ctl.look(screen.hostRequest({}));
  await assert.rejects(winKey.ctl.key({ combo: 'bogus' }), /not a key Atlas presses/);
  assert.strictEqual(winKey.actions.length, 2);

  // Window actions need a fresh look, check bounds, verify a chosen window is still open, and consume the look.
  const win = makeCtl();
  await win.ctl.look(screen.hostRequest({}));
  const minimized = await win.ctl.window({ action: 'minimize' });
  assert.strictEqual(minimized.action, 'minimize');
  assert.strictEqual(minimized.window, 'Invoice - Ledger');
  assert.strictEqual(minimized.observationRequired, true);
  assert.strictEqual(win.actions[0].action, 'minimize');
  assert.strictEqual(win.actions[0].hwnd, 42);
  assert.strictEqual(win.actions[0].foregroundHwnd, 42);
  await assert.rejects(win.ctl.window({ action: 'minimize' }), /Look at the screen first/);
  const movedWin = makeCtl();
  await movedWin.ctl.look(screen.hostRequest({}));
  const move = await movedWin.ctl.window({ action: 'move', x: 120, y: 90 });
  assert.strictEqual(move.x, 120); assert.strictEqual(move.y, 90);
  assert.strictEqual(movedWin.actions[0].x, 120); assert.strictEqual(movedWin.actions[0].y, 90);
  const badWin = makeCtl();
  await badWin.ctl.look(screen.hostRequest({}));
  await assert.rejects(badWin.ctl.window({ action: 'move', x: 5000, y: 0 }), /off the screen/);
  await assert.rejects(badWin.ctl.window({ action: 'resize', width: 50, height: 50 }), /window size/);
  await assert.rejects(badWin.ctl.window({ action: 'resize', width: 9000, height: 600 }), /window size/);
  await assert.rejects(badWin.ctl.window({ action: 'set-bounds', x: 1000, y: 0, width: 1500, height: 500 }), /does not fit/);
  await assert.rejects(badWin.ctl.window({ action: 'fly' }), /Say minimize/);
  assert.strictEqual(badWin.actions.length, 0);
  const resizeWindow = makeCtl();
  await resizeWindow.ctl.look(screen.hostRequest({}));
  const resized = await resizeWindow.ctl.window({ action: 'resize', window: 1, width: 800, height: 600 });
  assert.strictEqual(resized.width, 800); assert.strictEqual(resized.hwnd, 42);
  assert.strictEqual(resizeWindow.actions[0].width, 800); assert.strictEqual(resizeWindow.actions[0].height, 600);
  const closedTarget = makeCtl({ freshFor: () => ({ ...baseLook(), windows: [{ app: 'other', title: 'Other', hwnd: 99 }] }) });
  await closedTarget.ctl.look(screen.hostRequest({}));
  await assert.rejects(closedTarget.ctl.window({ action: 'minimize', window: 1 }), /no longer open/);
  assert.strictEqual(closedTarget.actions.length, 0);

  // Clipboard get/set: fresh look, protected window refusal, limits, safe receipt fields.
  function makeClipboardCtl({ clipboard = 'hello', first = baseLook(), disabled = false } = {}) {
    const actions = []; let reads = 0;
    const run = async (script, input) => {
      if (script.includes('UIAutomation')) return { code: 0, out: JSON.stringify(reads++ === 0 ? first : first) };
      actions.push(input || {});
      if (script.includes('Get-Clipboard')) return { code: 0, out: JSON.stringify({ text: clipboard, truncated: false }) };
      return { code: 0, out: '{"ok":true}' };
    };
    const raw = screen.create({ run, isEnabled: () => !disabled });
    let obs;
    const attach = (req) => screen.hostRequest({ ...(req || {}), observationId: obs });
    return {
      actions,
      look: async () => { const seen = await raw.look(screen.hostRequest({})); obs = seen.observationId; return seen; },
      get: () => raw.clipboard(attach({ action: 'get' })),
      set: (text) => raw.clipboard(attach({ action: 'set', text })),
    };
  }
  const clip = makeClipboardCtl({ clipboard: 'copied text' });
  await clip.look();
  const got = await clip.get();
  assert.strictEqual(got.action, 'get'); assert.strictEqual(got.text, 'copied text'); assert.strictEqual(got.length, 11);
  assert.strictEqual(got.truncated, false); assert.strictEqual(got.observationRequired, true);
  await assert.rejects(clip.get(), /Look at the screen first/);
  await clip.look();
  const set = await clip.set('hello\nworld');
  assert.strictEqual(set.action, 'set'); assert.strictEqual(set.length, 11);
  assert.strictEqual(clip.actions[1].text, 'hello\nworld');
  await assert.rejects(clip.set('again'), /Look at the screen first/);
  await clip.look();
  await assert.rejects(clip.set('x'.repeat(screen.MAX_CLIPBOARD + 1)), /20000/);
  await assert.rejects(clip.set('a\x00b'), /characters/);
  assert.strictEqual(clip.actions.length, 2);
  const protectedClip = makeClipboardCtl({ first: { ...baseLook(), window: 'User Account Control', process: 'consent', hwnd: 7 } });
  await protectedClip.look();
  await assert.rejects(protectedClip.get(), /protected by Windows/);
  await assert.rejects(protectedClip.set('x'), /protected by Windows/);
  assert.strictEqual(protectedClip.actions.length, 0);
  const receipts = require('../lib/screenReceipts.cjs');
  const sanitized = receipts.sanitizeResult({ action: 'get', text: 'secret clipboard text', length: 20 });
  assert.strictEqual(sanitized.text, undefined);
  assert.strictEqual(sanitized.length, 20);
  const reqSan = receipts.sanitizeRequest('screen:clipboard', { action: 'set', text: 'secret clipboard text', workingFolder: 'C:\\Users\\Alice\\x' });
  assert.deepStrictEqual(reqSan.text, { chars: 21 });
  assert.strictEqual(JSON.stringify(reqSan).includes('Alice'), false);
  assert.strictEqual(JSON.stringify(reqSan).includes('secret clipboard'), false);

  console.log('screen-safety-test ok');
})().catch((error) => { console.error(error); process.exit(1); });
