'use strict';
// F10: capture transform provenance, mixed-DPI layout checks and UI Automation element geometry.
const assert = require('node:assert');
const geometry = require('../lib/screenGeometry.cjs');
const screen = require('../lib/screen.cjs');

const displays = [
  { id: 1, label: 'Primary 100%', bounds: { x: 0, y: 0, width: 1920, height: 1080 }, size: { width: 1920, height: 1080 }, scaleFactor: 1, primary: true },
  { id: 2, label: 'Left 150%', bounds: { x: -1920, y: -120, width: 1536, height: 864 }, size: { width: 1536, height: 864 }, scaleFactor: 1.5 },
  { id: 3, label: 'Top 125%', bounds: { x: 0, y: -864, width: 1920, height: 864 }, size: { width: 1920, height: 864 }, scaleFactor: 1.25 },
  { id: 4, label: 'Right 200%', bounds: { x: 1920, y: 0, width: 1280, height: 720 }, size: { width: 1280, height: 720 }, scaleFactor: 2 },
].map(geometry.describeDisplay);

const captureFor = (d, scale = Math.min(1, 1920 / d.physical.w)) => ({
  displayId: d.id, displayPhysical: d.physical, origin: d.origin, boundsDip: d.boundsDip,
  scaleFactor: d.scaleFactor, dpi: d.dpi, scale,
  width: Math.round(d.physical.w * scale), height: Math.round(d.physical.h * scale), capturedAt: 1000,
});

// Every supported scale factor becomes the right physical rectangle, DPI and origin (negative origins included).
assert.deepStrictEqual(displays.map((d) => [d.id, d.scaleFactor, d.dpi]), [[1, 1, 96], [2, 1.5, 144], [3, 1.25, 120], [4, 2, 192]]);
assert.deepStrictEqual(displays[1].physical, { x: -2880, y: -180, w: 2304, h: 1296 });
assert.deepStrictEqual(displays[2].physical, { x: 0, y: -1080, w: 2400, h: 1080 });
assert.deepStrictEqual(displays[3].physical, { x: 3840, y: 0, w: 2560, h: 1440 });

// A capture carries a stable provenance digest over its transform fields.
for (const d of displays) {
  const capture = geometry.describeCapture(captureFor(d));
  assert.ok(capture, `display ${d.id} should describe its capture`);
  assert.match(capture.provenance, /^[0-9a-f]{32}$/);
  assert.strictEqual(capture.id, d.id);
  assert.strictEqual(capture.captureScale, capture.captureScale);
  geometry.assertMeasuredProvenance(capture);
  const again = geometry.describeCapture(captureFor(d));
  assert.strictEqual(again.provenance, capture.provenance);
}

// Tampered or inconsistent transforms fail closed.
const base = captureFor(displays[1], 0.75);
const described = geometry.describeCapture(base);
assert.throws(() => geometry.describeCapture({ ...base, width: base.width + 5 }), /size does not match/);
assert.throws(() => geometry.describeCapture({ ...base, origin: { x: 0, y: 0 } }), /origin does not match/);
assert.throws(() => geometry.describeCapture({ ...base, displayPhysical: { x: -2880, y: -180, w: 0, h: 1296 } }), /no valid display bounds/);
assert.throws(() => geometry.describeCapture({ ...base, scaleFactor: 0 }), /no valid display scale/);
assert.throws(() => geometry.describeCapture({ ...base, scale: -0.75 }), /no valid capture scale/);
assert.throws(() => geometry.describeCapture({ ...base, width: 1728, height: 900 }), /size does not match/);
const tampered = { ...described, provenance: '0'.repeat(32) };
assert.throws(() => geometry.assertMeasuredProvenance(tampered), /does not match its recorded transform/);

// Quadrants and mixed scales: a point inside the measured display resolves; a point outside is refused.
const quadrantPoints = {
  1: [[10, 10], [1910, 10], [10, 1070], [1910, 1070]],
  2: [[-2870, -170], [-590, -170], [-2870, 1100], [-590, 1100]],
  3: [[10, -1070], [2390, -1070], [10, -20], [2390, -20]],
  4: [[3850, 10], [6390, 10], [3850, 1430], [6390, 1430]],
};
for (const d of displays) {
  const look = { at: 1000, display: geometry.describeCapture(captureFor(d)) };
  for (const [x, y] of quadrantPoints[d.id]) {
    assert.deepStrictEqual(geometry.resolveScreenPoint({ look, x, y, now: 1100, displays }), { x, y, displayId: d.id });
  }
  assert.throws(() => geometry.resolveScreenPoint({ look, x: d.physical.x - 1, y: d.physical.y, now: 1100, displays }), /outside the display/);
  assert.throws(() => geometry.resolveScreenPoint({ look, x: d.physical.x + d.physical.w, y: d.physical.y, now: 1100 }), /outside the display/);
}

// A pointer from another display, a mismatched provenance and a stale look are refused.
const leftLook = { at: 1000, display: geometry.describeCapture(captureFor(displays[1])) };
assert.throws(() => geometry.resolveScreenPoint({ look: leftLook, x: -2000, y: 100, displayId: 1, now: 1100, displays }), /different display/);
assert.throws(() => geometry.resolveScreenPoint({ look: leftLook, x: -2000, y: 100, displayId: 2, provenance: 'f'.repeat(32), now: 1100, displays }), /different screen capture/);
assert.throws(() => geometry.resolveScreenPoint({ look: leftLook, x: -2000, y: 100, now: 1000 + 3 * 60 * 1000 + 1, displays }), /3 minutes old/);

// A display that moved or changed DPI after the look makes the look stale.
const movedRight = displays.map((d) => (d.id === 4 ? geometry.describeDisplay({ ...d, boundsDip: { x: 2500, y: 0, w: 1280, h: 720 }, physical: { x: 5000, y: 0, w: 2560, h: 1440 } }) : d));
const rightLook = { at: 1000, display: geometry.describeCapture(captureFor(displays[3])) };
assert.throws(() => geometry.resolveScreenPoint({ look: rightLook, x: 4000, y: 100, now: 1100, displays: movedRight }), /display layout changed/);
const scaledPrimary = displays.map((d) => (d.id === 1 ? geometry.describeDisplay({ ...d, scaleFactor: 1.5, physical: { x: 0, y: 0, w: 2880, h: 1620 } }) : d));
const primaryLook = { at: 1000, display: geometry.describeCapture(captureFor(displays[0])) };
assert.throws(() => geometry.resolveScreenPoint({ look: primaryLook, x: 100, y: 100, now: 1100, displays: scaledPrimary }), /display layout changed/);
const withoutLeft = displays.filter((d) => d.id !== 2);
assert.throws(() => geometry.resolveScreenPoint({ look: leftLook, x: -2000, y: 100, now: 1100, displays: withoutLeft }), /not connected now/);

// A look.image and look.display that disagree are refused.
const wrongImage = { ...leftLook, image: captureFor(displays[0]) };
assert.throws(() => geometry.resolveScreenPoint({ look: wrongImage, x: 100, y: 100, now: 1100 }), /screenshot does not match the display/);

// UI Automation element bounds: inside passes, partial overflow or wrong display fails.
const leftElementsLook = {
  at: 1000, screen: { x: -3840, y: -1080, w: 8960, h: 3240 },
  display: geometry.describeCapture(captureFor(displays[1])),
  elements: [
    { name: 'Save', type: 'Button', x: -2800, y: -160, w: 100, h: 40, enabled: true },
    { name: 'Edge', type: 'Button', x: -640, y: -160, w: 100, h: 40, enabled: true },
    { name: 'Outside', type: 'Button', x: -100, y: -160, w: 100, h: 40, enabled: true },
    { name: 'Bad', type: 'Button', x: -2800, y: -160, w: 0, h: 40, enabled: true },
  ],
};
assert.deepStrictEqual(geometry.validateElementBounds(leftElementsLook, leftElementsLook.elements[0]), { x: -2750, y: -140 });
assert.deepStrictEqual(screen.clickTarget(leftElementsLook, { element: 1 }, 1500), { x: -2750, y: -140, button: 'left', times: 1, label: 'Button "Save"' });
assert.throws(() => geometry.validateElementBounds(leftElementsLook, leftElementsLook.elements[1]), /not fully inside the display/);
assert.throws(() => geometry.validateElementBounds(leftElementsLook, leftElementsLook.elements[2]), /not fully inside the display/);
assert.throws(() => geometry.validateElementBounds(leftElementsLook, leftElementsLook.elements[3]), /no usable bounds/);
assert.throws(() => geometry.validateElementBounds(leftElementsLook, leftElementsLook.elements[0], { displayId: 1 }), /different display/);

// Windows monitor rectangles vs Electron display rectangles: exact and rounding matches pass; moved/missing fail.
const osMonitors = displays.map((d, i) => ({ deviceName: `\\\\.\\DISPLAY${i + 1}`, primary: d.primary, x: d.physical.x, y: d.physical.y, w: d.physical.w, h: d.physical.h }));
const agreed = geometry.compareMonitorRects({ electronDisplays: displays, osDisplays: osMonitors });
assert.strictEqual(agreed.ok, true);
assert.strictEqual(agreed.status, 'match');
assert.strictEqual(agreed.compared, 4);
const rounded = geometry.compareMonitorRects({ electronDisplays: displays, osDisplays: osMonitors.map((m, i) => (i === 1 ? { ...m, x: m.x + 1 } : m)), tolerancePx: 2 });
assert.strictEqual(rounded.ok, true);
const shifted = geometry.compareMonitorRects({ electronDisplays: displays, osDisplays: osMonitors.map((m, i) => (i === 1 ? { ...m, x: m.x + 10 } : m)) });
assert.strictEqual(shifted.status, 'mismatch');
assert.ok(shifted.mismatches.some((m) => m.displayId === 2 && /position or size/.test(m.reason)));
const missing = geometry.compareMonitorRects({ electronDisplays: displays, osDisplays: osMonitors.slice(0, 3) });
assert.strictEqual(missing.status, 'mismatch');
assert.ok(missing.mismatches.some((m) => /did not report this monitor/.test(m.reason)));
const extraOs = geometry.compareMonitorRects({ electronDisplays: displays, osDisplays: [...osMonitors, { x: 9000, y: 0, w: 800, h: 600 }] });
assert.strictEqual(extraOs.status, 'mismatch');
assert.strictEqual(extraOs.unmatchedOs.length, 1);
const noOs = geometry.compareMonitorRects({ electronDisplays: displays, osDisplays: [] });
assert.strictEqual(noOs.ok, false);
assert.strictEqual(noOs.status, 'unavailable');
const noApp = geometry.compareMonitorRects({ electronDisplays: [], osDisplays: osMonitors });
assert.strictEqual(noApp.status, 'unavailable');
const osBoundsShape = geometry.compareMonitorRects({ electronDisplays: displays, osDisplays: displays.map((d) => ({ displayId: d.id, bounds: { Left: d.physical.x, Top: d.physical.y, Right: d.physical.x + d.physical.w, Bottom: d.physical.y + d.physical.h } })) });
assert.strictEqual(osBoundsShape.ok, true);

// Screen controller: a real look with a matching Windows monitor list records agreement; a mismatch refuses the look.
(async () => {
  const capture = (d) => ({
    ...captureFor(d), displays,
    path: '/atlas/screens/s.png', displayLabel: d.label,
  });
  const fakeLookData = (monitors) => JSON.stringify({
    window: 'Ledger', hwnd: 42, windowBounds: { x: -2880, y: -180, w: 1000, h: 800 },
    screen: { x: -3840, y: -1080, w: 8960, h: 3240 }, monitors,
    elements: [{ name: 'Save', type: 'Button', x: -2800, y: -160, w: 100, h: 40, enabled: true }], windows: [],
  });
  let monitorData = osMonitors;
  const controller = screen.create({
    isEnabled: () => true,
    run: async () => ({ code: 0, out: fakeLookData(monitorData) }),
    capture: async () => capture(displays[1]),
  });
  const seen = await controller.look(screen.hostRequest({}));
  assert.strictEqual(seen.displayAgreement.status, 'match');
  assert.strictEqual(seen.display.id, 2);
  assert.strictEqual(seen.displays.length, 4);
  assert.strictEqual(screen.clickTarget(seen, { element: 1 }, seen.at + 5).x, -2750);
  monitorData = osMonitors.map((m, i) => (i === 1 ? { ...m, y: m.y + 40 } : m));
  await assert.rejects(controller.look(screen.hostRequest({})), /different monitor layout/);
  console.log('screen-geometry-provenance-test ok');
})().catch((e) => { console.error(e); process.exit(1); });
