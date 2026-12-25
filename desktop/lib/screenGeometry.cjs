'use strict';
/**
 * Pure display geometry for Windows screen observation. Electron reports display bounds in DIP (device-independent
 * pixels); the screenshot and UI Automation use physical pixels. Mixed DPI and monitors left of or above the primary
 * have negative origins, so all conversions live here and are tested without a Windows session.
 */
const path = require('node:path');

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function rect(x, y, w, h) {
  return { x: Math.round(x), y: Math.round(y), w: Math.round(Math.abs(w)), h: Math.round(Math.abs(h)) };
}

/** One display in DIP bounds, physical pixels, DPI and screenshot origin terms. */
function describeDisplay(display) {
  if (display && display.physical && display.boundsDip) {
    const sf = Number(display.scaleFactor) || 1;
    const p = rect(display.physical.x, display.physical.y, display.physical.w, display.physical.h);
    return {
      id: display.id ?? null, label: display.label ? String(display.label) : '', primary: display.primary === true,
      boundsDip: rect(display.boundsDip.x, display.boundsDip.y, display.boundsDip.w, display.boundsDip.h),
      sizeDip: display.sizeDip || { w: display.boundsDip.w, h: display.boundsDip.h }, scaleFactor: sf, dpi: Number(display.dpi) || Math.round(96 * sf),
      physical: p, origin: { x: p.x, y: p.y },
    };
  }
  const sf = Number(display?.scaleFactor) || 1;
  const bounds = display?.bounds || { x: 0, y: 0, width: 0, height: 0 };
  const size = display?.size || { width: bounds.width || 0, height: bounds.height || 0 };
  const boundsDip = rect(Number(bounds.x) || 0, Number(bounds.y) || 0, Number(bounds.width) || 0, Number(bounds.height) || 0);
  const pixelWidth = Math.round((Number(size.width) || 0) * sf);
  const pixelHeight = Math.round((Number(size.height) || 0) * sf);
  const physical = rect((Number(bounds.x) || 0) * sf, (Number(bounds.y) || 0) * sf, pixelWidth, pixelHeight);
  return {
    id: display?.id ?? null,
    label: display?.label ? String(display.label) : '',
    primary: display?.primary === true,
    boundsDip,
    sizeDip: { w: Math.round(Number(size.width) || 0), h: Math.round(Number(size.height) || 0) },
    scaleFactor: sf,
    dpi: Math.round(96 * sf),
    physical,
    origin: { x: physical.x, y: physical.y },
  };
}

function contains(area, x, y) {
  return !!area && finite(x) && finite(y) && x >= area.x && y >= area.y && x < area.x + area.w && y < area.y + area.h;
}

function overlapArea(a, b) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  return Math.max(0, right - x) * Math.max(0, bottom - y);
}

/** Choose the display with the largest overlap with the active window rectangle (physical pixels). */
function chooseDisplayForWindow(displays, windowBounds) {
  const list = (Array.isArray(displays) ? displays : []).map(describeDisplay).filter((d) => d.physical.w > 0 && d.physical.h > 0);
  if (!list.length) return null;
  if (!windowBounds || !(windowBounds.w > 0) || !(windowBounds.h > 0) || list.length === 1) return list.find((d) => d.primary) || list[0];
  let best = null;
  let bestArea = 0;
  for (const d of list) {
    const area = overlapArea(windowBounds, d.physical);
    if (area > bestArea) { bestArea = area; best = d; }
  }
  return best || list.find((d) => d.primary) || list[0];
}

/** Displays whose physical rectangle contains the screen point. More than one match is ambiguous. */
function displaysAtPoint(displays, x, y) {
  return (Array.isArray(displays) ? displays : []).map(describeDisplay).filter((d) => contains(d.physical, x, y));
}

/** Pixel point in a captured screenshot converted to physical screen coordinates, then checked against its display. */
function imagePointToScreen(image, point) {
  if (!image || !point) throw new Error('No screenshot measurement is available.');
  const area = image.displayPhysical || image.physical;
  const width = Number(image.width) || 0;
  const height = Number(image.height) || 0;
  const px = Number(point.x);
  const py = Number(point.y);
  if (!area || !width || !height || !finite(px) || !finite(py)) throw new Error('The screenshot has no usable size or display bounds.');
  if (px < 0 || py < 0 || px >= width || py >= height) throw new Error('The point is outside the screenshot.');
  const origin = image.origin || { x: area.x, y: area.y };
  const scaleX = width / area.w;
  const scaleY = height / area.h;
  const x = Math.round(origin.x + px / scaleX);
  const y = Math.round(origin.y + py / scaleY);
  if (!contains(area, x, y)) throw new Error('The point is outside the measured display.');
  return { x, y, displayId: image.displayId ?? null };
}

/**
 * Validates a screen point against the observation and the measured display. Rejects stale observations, a different
 * display id, points outside the measured display and points that match more than one display.
 */
function resolveScreenPoint({ look, x, y, displayId, now = Date.now(), maxAgeMs = 2 * 60 * 1000, displays }) {
  if (!look) throw new Error('Look at the screen first.');
  if (finite(look.at) && now - look.at > maxAgeMs) throw new Error('The last look is more than two minutes old. Look at the screen again first.');
  if (!finite(x) || !finite(y) || !Number.isInteger(x) || !Number.isInteger(y)) throw new Error('Give an element number, or whole-number x and y.');
  const measured = look.display || (look.image ? describeCapture(look.image) : null);
  if (measured) {
    if (displayId !== undefined && displayId !== null && displayId !== '' && String(displayId) !== String(measured.id)) {
      throw new Error('That point is for a different display than the one in the last look. Look at the screen again first.');
    }
    if (!contains(measured.physical, x, y)) {
      throw new Error('The point is outside the display measured by the last look. Look at the screen again first.');
    }
    if (Array.isArray(displays) && displays.length) {
      const matches = displaysAtPoint(displays, x, y);
      if (matches.length > 1) throw new Error('The point matches more than one display. Look at the screen again or use an element number.');
      if (matches.length === 0) throw new Error('The point is not on any measured display. Look at the screen again first.');
      if (measured.id != null && String(matches[0].id) !== String(measured.id)) {
        throw new Error('That point is on another display. Look at the screen again first.');
      }
    }
  } else if (look.screen) {
    const s = look.screen;
    if (x < s.x || y < s.y || x >= s.x + s.w || y >= s.y + s.h) throw new Error(`${x}, ${y} is off the screen (${s.w} by ${s.h}).`);
  }
  return { x, y, displayId: measured?.id ?? displayId ?? null };
}

/** Builds a look.display record from a captureScreen result; used to carry capture metadata into click checks. */
function describeCapture(image) {
  if (!image || !image.displayPhysical) return null;
  const sf = Number(image.scaleFactor) || 1;
  return {
    id: image.displayId ?? null,
    boundsDip: image.boundsDip || null,
    physical: image.displayPhysical,
    origin: image.origin || { x: image.displayPhysical.x, y: image.displayPhysical.y },
    captureScale: Number(image.scale) || 1,
    scaleFactor: sf,
    dpi: Math.round(96 * sf),
  };
}

/** Safe join used for path-aware test fixtures. */
const resolvePath = (...parts) => path.resolve(...parts);

module.exports = { describeDisplay, contains, overlapArea, chooseDisplayForWindow, displaysAtPoint, imagePointToScreen, resolveScreenPoint, describeCapture, resolvePath };
