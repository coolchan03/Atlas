'use strict';
// S2-01 screen hardening: observation ids, live monitor/DPI checks, password and protected windows,
// focus readback, post-action state proofs and redacted receipts.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const screen = require('../lib/screen.cjs');
const screenReceipts = require('../lib/screenReceipts.cjs');

const baseElements = [
  { name: 'Save', type: 'Button', automationId: 'btnSave', x: 100, y: 200, w: 80, h: 30, enabled: true, password: false },
  { name: 'Secret', type: 'Edit', automationId: 'txtSecret', x: 300, y: 200, w: 160, h: 30, enabled: true, password: true },
];
const baseState = (extra = {}) => ({
  window: 'Invoice - Ledger', hwnd: 42, processId: 900, process: 'ledger', hung: false,
  windowBounds: { x: 0, y: 0, w: 1200, h: 800 }, screen: { x: 0, y: 0, w: 3840, h: 1080 },
  monitors: [
    { deviceName: '\\\\.\\DISPLAY1', primary: true, x: 0, y: 0, w: 1920, h: 1080 },
    { deviceName: '\\\\.\\DISPLAY2', primary: false, x: 1920, y: 0, w: 1920, h: 1080 },
  ],
  focused: { name: 'Body', type: 'Edit', automationId: 'txtBody', password: false },
  elements: baseElements.map((el) => ({ ...el })), windows: [{ app: 'ledger', title: 'Invoice - Ledger', hwnd: 42 }],
  ...extra,
});

function makeCtl({ first = baseState(), freshFor = () => null, displaysNow } = {}) {
  let reads = 0;
  let foreground = first.hwnd;
  const actions = [];
  const run = async (script, input) => {
    if (script.includes('UIAutomation')) {
      const index = reads++;
      const state = index === 0 ? first : (freshFor(index) || baseState({ hwnd: foreground }));
      return { code: 0, out: JSON.stringify(state) };
    }
    actions.push(input || {});
    if (script.includes('SetForegroundWindow') && input && input.hwnd !== undefined) foreground = input.hwnd;
    return { code: 0, out: '{"ok":true}' };
  };
  const receipts = screenReceipts.createScreenReceipts({ now: () => 1_700_000_000_000 });
  const raw = screen.create({ run, isEnabled: () => true, receipts, ...(displaysNow ? { getDisplays: displaysNow } : {}) });
  let obs;
  const wrap = (fn) => (req = {}) => fn(screen.hostRequest({ observationId: obs, ...req }));
  return {
    raw, actions, receipts,
    ctl: {
      look: async () => { const seen = await raw.look(screen.hostRequest({})); obs = seen.observationId; return seen; },
      click: wrap(raw.click.bind(raw)), type: wrap(raw.type.bind(raw)), key: wrap(raw.key.bind(raw)),
      scroll: wrap(raw.scroll.bind(raw)), drag: wrap(raw.drag.bind(raw)), launch: wrap(raw.launch.bind(raw)),
      focus: wrap(raw.focus.bind(raw)),
    },
  };
}

(async () => {
  // 1. An action without the current observation id is refused before any script runs.
  const missing = makeCtl();
  await missing.ctl.look();
  await assert.rejects(missing.raw.click(screen.hostRequest({ element: 1 })), /current observation/);
  assert.strictEqual(missing.actions.length, 0);
  await missing.ctl.click({ element: 1 });
  await assert.rejects(missing.ctl.click({ element: 1 }), /Look at the screen first/);

  // 2. A monitor move/resize before the input refuses the action.
  const moved = makeCtl({
    freshFor: () => baseState({ monitors: [
      { deviceName: '\\\\.\\DISPLAY1', primary: true, x: 0, y: 0, w: 1920, h: 1080 },
      { deviceName: '\\\\.\\DISPLAY2', primary: false, x: 1920, y: 0, w: 2560, h: 1440 },
    ] }),
  });
  await moved.ctl.look();
  await assert.rejects(moved.ctl.click({ element: 1 }), /monitor layout changed/);
  assert.strictEqual(moved.actions.length, 0);

  // 3. A DPI or display rectangle change reported by Electron's live display list refuses the input.
  const dpi = makeCtl();
  await dpi.ctl.look();
  const display = { id: 1, physical: { x: 0, y: 0, w: 1920, h: 1080 }, boundsDip: { x: 0, y: 0, w: 1920, h: 1080 }, scaleFactor: 1, dpi: 96 };
  const scaled = [{ ...display, scaleFactor: 1.5, physical: { x: 0, y: 0, w: 2880, h: 1620 } }];
  assert.throws(() => screen.verifyFreshObservation({ ...baseState(), displays: [display] }, baseState(), null, null, scaled), /display scale \(DPI\) changed/);
  assert.throws(() => screen.verifyFreshObservation({ ...baseState(), displays: [display] }, baseState(), null, null, [{ ...display, boundsDip: { x: 100, y: 0, w: 1920, h: 1080 } }]), /display scale/);

  // 4. A password field is never typed into, from the look or from the fresh pre-action read.
  const secret = makeCtl({ first: baseState({ focused: { name: 'Secret', type: 'Edit', automationId: 'txtSecret', password: true } }) });
  await secret.ctl.look();
  await assert.rejects(secret.ctl.type({ text: 'hunter2' }), /password field/);
  assert.strictEqual(secret.actions.length, 0);
  const lateSecret = makeCtl({ freshFor: () => baseState({ focused: { name: 'Secret', type: 'Edit', automationId: 'txtSecret', password: true } }) });
  await lateSecret.ctl.look();
  await assert.rejects(lateSecret.ctl.type({ text: 'hunter2' }), /password field/);
  assert.strictEqual(lateSecret.actions.length, 0);

  // 5. UAC and sign-in surfaces are marked protected and never receive clicks or keys.
  const uac = makeCtl({ first: baseState({ window: 'User Account Control', process: 'consent', hwnd: 7, processId: 4 }) });
  const seenUac = await uac.ctl.look();
  assert.strictEqual(seenUac.protected, true);
  await assert.rejects(uac.ctl.click({ element: 1 }), /protected by Windows/);
  await assert.rejects(uac.ctl.key({ combo: 'enter' }), /protected by Windows/);
  assert.strictEqual(uac.actions.length, 0);
  const lateUac = makeCtl({ freshFor: () => baseState({ window: 'Windows Security', process: 'LogonUI', hwnd: 9 }) });
  await lateUac.ctl.look();
  await assert.rejects(lateUac.ctl.click({ element: 1 }), /protected by Windows/);
  assert.strictEqual(lateUac.actions.length, 0);
  assert.strictEqual(screen.protectedWindow({ window: 'x', process: 'winlogon.exe' }), true);
  assert.strictEqual(screen.protectedWindow({ window: 'Notepad', process: 'notepad.exe' }), false);

  // 6. Focus checks the fresh screen, refuses a closed window and verifies the window is really in front.
  const closed = makeCtl({ freshFor: () => baseState({ windows: [{ app: 'other', title: 'Other', hwnd: 99 }] }) });
  await closed.ctl.look();
  await assert.rejects(closed.ctl.focus({ window: 1 }), /no longer open/);
  assert.strictEqual(closed.actions.length, 0);
  const notFront = makeCtl({ freshFor: (index) => (index === 2 ? baseState({ hwnd: 99 }) : null) });
  await notFront.ctl.look();
  await assert.rejects(notFront.ctl.focus({ window: 1 }), /did not bring "Invoice - Ledger" to the front/);
  const focused = makeCtl();
  await focused.ctl.look();
  const focusResult = await focused.ctl.focus({ window: 1 });
  assert.strictEqual(focusResult.foregroundVerified, true);
  assert.strictEqual(focusResult.after.available, true);
  assert.strictEqual(focusResult.after.window, 'Invoice - Ledger');

  // 7. Every change returns an after-action readback and consumes the look.
  const after = makeCtl();
  await after.ctl.look();
  const clicked = await after.ctl.click({ element: 1 });
  assert.strictEqual(clicked.after.available, true);
  assert.strictEqual(clicked.after.window, 'Invoice - Ledger');
  assert.strictEqual(clicked.after.windowCount, 1);
  assert.strictEqual(clicked.observationRequired, true);
  await after.ctl.look();
  const typed = await after.ctl.type({ text: 'hunter2' });
  assert.strictEqual(typed.typed, 7);
  assert.strictEqual(typed.after.available, true);
  await after.ctl.look();
  const launched = await after.ctl.launch({ target: 'https://example.com/reset?token=abc123&x=1' });
  assert.strictEqual(launched.after.available, true);
  assert.strictEqual(launched.observationRequired, true);

  // 8. Receipts keep the observation, result and post-state proof, and redact typed text, tokens and user names.
  const entries = after.receipts.read(20);
  const typedReceipt = entries.find((e) => e.action === 'screen:type' && e.ok);
  assert.ok(typedReceipt);
  assert.ok(typedReceipt.observationId);
  assert.deepStrictEqual(typedReceipt.request.text, { chars: 7 });
  assert.strictEqual(typedReceipt.afterState.window, 'Invoice - Ledger');
  assert.strictEqual(JSON.stringify(entries).includes('hunter2'), false);
  const launchReceipt = entries.find((e) => e.action === 'screen:launch' && e.ok);
  assert.strictEqual(launchReceipt.request.target, 'https://example.com/reset');
  assert.strictEqual(JSON.stringify(entries).includes('abc123'), false);
  // A failed action writes a failed receipt too.
  await after.ctl.look();
  await assert.rejects(after.ctl.click({ element: 99 }), /no element 99/);
  const failed = after.receipts.read(5).pop();
  assert.strictEqual(failed.action, 'screen:click');
  assert.strictEqual(failed.ok, false);
  assert.match(failed.error, /no element 99/);
  assert.ok(failed.observationId);
  // Error text with a token is redacted before it is stored.
  const redacted = screenReceipts.redactText('failed with password=topsecret and C:\\Users\\Alice\\file.txt');
  assert.strictEqual(redacted.includes('topsecret'), false);
  assert.strictEqual(redacted.includes('Alice'), false);
  assert.match(redacted, /\[redacted\]/);
  assert.match(redacted, /\[user\]/);

  // 9. Screenshot references keep only path, size and SHA-256; no pixels or OCR text are stored.
  const shot = screenReceipts.sanitizeScreenshot({ path: '/atlas/screens/s.png', width: 1280, height: 720, bytes: 22, sha256: 'a'.repeat(64), displayLabel: 'Private monitor', screenText: 'secret chat' });
  assert.deepStrictEqual(Object.keys(shot).sort(), ['bytes', 'height', 'path', 'redaction', 'sha256', 'width']);
  assert.match(shot.redaction, /no pixels/);
  const memory = screenReceipts.createScreenReceipts();
  memory.record({ action: 'screen:look', ok: true, observationId: 'obs-1', screenshot: { path: '/x.png', sha256: 'b'.repeat(64), bytes: 10, width: 2, height: 2 } });
  assert.strictEqual(memory.read(1)[0].screenshot.sha256, 'b'.repeat(64));

  // 10. File-backed receipts survive a new store instance and stay bounded to the requested read count.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-receipts-'));
  try {
    const file = path.join(dir, 'screen-receipts.jsonl');
    const firstStore = screenReceipts.createScreenReceipts({ file, now: () => 100 });
    firstStore.record({ action: 'screen:click', ok: true, observationId: 'obs-a', request: { element: 1, text: { chars: 0 } }, result: { clicked: 'Button "Save"', x: 1, y: 2, after: { available: true, window: 'Doc' } } });
    firstStore.record({ action: 'screen:type', ok: true, observationId: 'obs-b', request: { text: 'hidden text' }, result: { typed: 11, after: { available: true, window: 'Doc' } } });
    const secondStore = screenReceipts.createScreenReceipts({ file });
    const read = secondStore.read(10);
    assert.strictEqual(read.length, 2);
    assert.strictEqual(read[0].observationId, 'obs-a');
    assert.strictEqual(fs.readFileSync(file, 'utf8').includes('hidden text'), false);
    assert.strictEqual(secondStore.read(1).length, 1);
    assert.strictEqual(secondStore.read(1)[0].action, 'screen:type');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  console.log('screen-hardening-test ok');
})().catch((error) => { console.error(error); process.exit(1); });
