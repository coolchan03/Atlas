'use strict';
/**
 * Pure display geometry for Windows screen observation. Electron reports display bounds in DIP (device-independent
 * pixels); the screenshot and UI Automation use physical pixels. Mixed DPI and monitors left of or above the primary
 * have negative origins, so all conversions live here and are tested without a Windows session.
 *
 * Captures carry a transform provenance digest (display id, physical rectangle, origin, DPI scale, capture scale and
 * image size). A click is refused when its observation no longer matches that transform, when the current display
 * layout differs from the one that was measured, or when a UI Automation element is not fully inside the measured
 * display. Windows monitor rectangles can be compared with Electron's display rectangles; a missing answer is reported
 * as unavailable, never as agreement (audit F10).
 */
const path = require('node:path');
const crypto = require('node:crypto');

const GEOMETRY_VERSION = 'atlas-screen-geometry-v2';
const SCREEN_ERROR = 'Look at the screen again first.';
const TRANSFORM_ERROR = 'The screenshot measurement does not match its recorded transform. Look at the screen again first.';
const LAYOUT_CHANGED_ERROR = 'The display layout changed since the last look. Look at the screen again first.';

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function rect(x, y, w, h) {
  return { x: Math.round(x), y: Math.round(y), w: Math.round(Math.abs(w)), h: Math.round(Math.abs(h)) };
}

function sameRect(a, b, tolerance = 0) {
  if (!a || !b) return false;
  return Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance
    && Math.abs(a.w - b.w) <= tolerance && Math.abs(a.h - b.h) <= tolerance;
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/** Short stable digest of the fields that define one image-to-physical transform. */
function provenanceDigest(fields) {
  return crypto.createHash('sha256').update(stableStringify(fields)).digest('hex').slice(0, 32);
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

function rectInside(area, r) {
  if (!area || !r || !finite(r.x) || !finite(r.y) || !finite(r.w) || !finite(r.h)) return false;
  if (!(r.w > 0) || !(r.h > 0)) return false;
  return r.x >= area.x && r.y >= area.y && r.x + r.w <= area.x + area.w && r.y + r.h <= area.y + area.h;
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

/** The fields hashed into `provenance`. Older capture records without image size keep working and are marked. */
function captureFields(record) {
  const sf = Number(record.scaleFactor) || 1;
  return {
    version: GEOMETRY_VERSION,
    displayId: record.id ?? null,
    physical: record.physical ? rect(record.physical.x, record.physical.y, record.physical.w, record.physical.h) : null,
    origin: record.origin ? { x: Math.round(record.origin.x), y: Math.round(record.origin.y) } : null,
    boundsDip: record.boundsDip ? rect(record.boundsDip.x, record.boundsDip.y, record.boundsDip.w, record.boundsDip.h) : null,
    scaleFactor: sf,
    dpi: Number(record.dpi) || Math.round(96 * sf),
    captureScale: record.captureScale ?? 1,
    width: record.width ?? null,
    height: record.height ?? null,
    capturedAt: record.capturedAt ?? null,
  };
}

/**
 * Pixel point in a captured screenshot converted to physical screen coordinates, then checked against its display.
 * When the capture has a known scale, its image size must agree with the physical rectangle.
 */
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
  if (Math.round(origin.x) !== Math.round(area.x) || Math.round(origin.y) !== Math.round(area.y)) {
    throw new Error(`The screenshot origin does not match its display bounds. ${SCREEN_ERROR}`);
  }
  if (image.scale !== undefined && finite(Number(image.scale)) && Number(image.scale) > 0) {
    const scale = Number(image.scale);
    if (Math.abs(width - area.w * scale) > 1.25 || Math.abs(height - area.h * scale) > 1.25) {
      throw new Error(`The screenshot size does not match its display bounds. ${SCREEN_ERROR}`);
    }
  }
  const scaleX = width / area.w;
  const scaleY = height / area.h;
  const x = Math.round(origin.x + px / scaleX);
  const y = Math.round(origin.y + py / scaleY);
  if (!contains(area, x, y)) throw new Error('The point is outside the measured display.');
  return { x, y, displayId: image.displayId ?? null };
}

/** Builds a look.display record from a captureScreen result; used to carry capture metadata into click checks. */
function describeCapture(image) {
  if (!image || !image.displayPhysical) return null;
  const raw = image.displayPhysical;
  if (!finite(raw.x) || !finite(raw.y) || !finite(raw.w) || !finite(raw.h)) {
    throw new Error(`The screenshot has no valid display bounds. ${SCREEN_ERROR}`);
  }
  const physical = rect(raw.x, raw.y, raw.w, raw.h);
  if (!(physical.w > 0) || !(physical.h > 0)) throw new Error(`The screenshot has no valid display bounds. ${SCREEN_ERROR}`);
  const originInput = image.origin || { x: physical.x, y: physical.y };
  if (!finite(originInput.x) || !finite(originInput.y)) throw new Error(`The screenshot has no valid origin. ${SCREEN_ERROR}`);
  if (Math.round(originInput.x) !== physical.x || Math.round(originInput.y) !== physical.y) {
    throw new Error(`The screenshot origin does not match its display bounds. ${SCREEN_ERROR}`);
  }
  const rawSf = Number(image.scaleFactor);
  const sf = image.scaleFactor === undefined || image.scaleFactor === null ? 1 : rawSf;
  if (!finite(sf) || sf <= 0) throw new Error(`The screenshot has no valid display scale. ${SCREEN_ERROR}`);
  const hasSize = image.width !== undefined || image.height !== undefined;
  let width = null;
  let height = null;
  let scaleInput = image.scale === undefined || image.scale === null ? null : Number(image.scale);
  if (hasSize) {
    width = Number(image.width);
    height = Number(image.height);
    if (!finite(width) || !finite(height) || !Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      throw new Error(`The screenshot size is not valid. ${SCREEN_ERROR}`);
    }
    if (scaleInput === null) {
      scaleInput = width / physical.w;
      if (Math.abs(height - physical.h * scaleInput) > 1.25) {
        throw new Error(`The screenshot size does not match its display bounds. ${SCREEN_ERROR}`);
      }
    } else if (!finite(scaleInput) || scaleInput <= 0) {
      throw new Error(`The screenshot has no valid capture scale. ${SCREEN_ERROR}`);
    }
    if (Math.abs(width - physical.w * scaleInput) > 1.25 || Math.abs(height - physical.h * scaleInput) > 1.25) {
      throw new Error(`The screenshot size does not match its display bounds. ${SCREEN_ERROR}`);
    }
  } else if (scaleInput !== null && (!finite(scaleInput) || scaleInput <= 0)) {
    throw new Error(`The screenshot has no valid capture scale. ${SCREEN_ERROR}`);
  }
  if (image.boundsDip && (!finite(image.boundsDip.x) || !finite(image.boundsDip.y) || !finite(image.boundsDip.w) || !finite(image.boundsDip.h))) {
    throw new Error(`The screenshot has no valid display bounds. ${SCREEN_ERROR}`);
  }
  const captureScale = scaleInput !== null ? scaleInput : (width ? width / physical.w : 1);
  const capturedAt = finite(Number(image.capturedAt)) ? Number(image.capturedAt) : null;
  const base = {
    id: image.displayId ?? null,
    boundsDip: image.boundsDip ? rect(image.boundsDip.x, image.boundsDip.y, image.boundsDip.w, image.boundsDip.h) : null,
    physical,
    origin: { x: physical.x, y: physical.y },
    captureScale,
    scaleFactor: sf,
    dpi: Math.round(96 * sf),
    width,
    height,
    capturedAt,
  };
  return { ...base, provenance: provenanceDigest(captureFields(base)), geometryVersion: GEOMETRY_VERSION };
}

/** Rejects a capture metric record whose digest does not match its own transform fields. */
function assertMeasuredProvenance(measured) {
  if (!measured) return;
  const hasTransform = measured.provenance !== undefined || measured.geometryVersion !== undefined
    || measured.captureScale !== undefined || measured.width !== undefined || measured.height !== undefined;
  if (!hasTransform) return;
  if (!measured.provenance) throw new Error(`The screenshot measurement has no transform provenance. ${SCREEN_ERROR}`);
  if (measured.provenance !== provenanceDigest(captureFields(measured))) throw new Error(TRANSFORM_ERROR);
}

/** The measured display must still be connected with the same rectangle, scale and origin. */
function assertCurrentDisplay(measured, displays) {
  if (!measured || measured.id == null || !Array.isArray(displays) || !displays.length) return;
  const current = displays.map(describeDisplay).find((d) => String(d.id) === String(measured.id));
  if (!current) throw new Error(`The display from the last look is not connected now. ${SCREEN_ERROR}`);
  const scaleChanged = finite(measured.scaleFactor) && Math.abs(current.scaleFactor - measured.scaleFactor) > 0.001;
  const originChanged = finite(measured.origin?.x) && finite(measured.origin?.y)
    && (Math.round(measured.origin.x) !== current.origin.x || Math.round(measured.origin.y) !== current.origin.y);
  if (!sameRect(current.physical, measured.physical, 1) || scaleChanged || originChanged) throw new Error(LAYOUT_CHANGED_ERROR);
}

/**
 * Validates a screen point against the observation and the measured display. Rejects stale observations, a different
 * display id, a transform whose provenance does not match, a changed display layout, points outside the measured
 * display and points that match more than one display.
 */
function resolveScreenPoint({ look, x, y, displayId, now = Date.now(), maxAgeMs = 2 * 60 * 1000, displays, provenance }) {
  if (!look) throw new Error('Look at the screen first.');
  if (finite(look.at) && now - look.at > maxAgeMs) throw new Error('The last look is more than two minutes old. Look at the screen again first.');
  if (!finite(x) || !finite(y) || !Number.isInteger(x) || !Number.isInteger(y)) throw new Error('Give an element number, or whole-number x and y.');
  let measured = look.display || null;
  const fromImage = look.image ? describeCapture(look.image) : null;
  if (fromImage) {
    if (measured && (String(measured.id) !== String(fromImage.id) || measured.provenance !== fromImage.provenance)) {
      throw new Error(`The screenshot does not match the display from the last look. ${SCREEN_ERROR}`);
    }
    if (!measured) measured = fromImage;
  }
  if (measured) {
    assertMeasuredProvenance(measured);
    if (provenance !== undefined && provenance !== null && provenance !== '' && measured.provenance !== provenance) {
      throw new Error(`That point is for a different screen capture. ${SCREEN_ERROR}`);
    }
    if (Array.isArray(displays) && displays.length) assertCurrentDisplay(measured, displays);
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

/**
 * Checks a UI Automation element's physical bounds against the measured display (or the virtual screen when no capture
 * exists). Returns the centre point to click. A control that is not fully on the measured display is refused.
 */
function validateElementBounds(look, element, options = {}) {
  if (!element || !finite(element.x) || !finite(element.y) || !finite(element.w) || !finite(element.h)) {
    throw new Error(`The control has no usable bounds in the last look. ${SCREEN_ERROR}`);
  }
  const bounds = { x: Math.round(element.x), y: Math.round(element.y), w: Math.round(element.w), h: Math.round(element.h) };
  if (!(bounds.w > 0) || !(bounds.h > 0)) throw new Error(`The control has no usable bounds in the last look. ${SCREEN_ERROR}`);
  const measured = look?.display || (look?.image ? describeCapture(look.image) : null);
  if (measured) {
    assertMeasuredProvenance(measured);
    if (options.displayId !== undefined && options.displayId !== null && options.displayId !== '' && String(options.displayId) !== String(measured.id)) {
      throw new Error('That control is on a different display than the one in the last look. Look at the screen again first.');
    }
    if (!rectInside(measured.physical, bounds)) {
      throw new Error('That control is not fully inside the display measured by the last look. Look at the screen again first.');
    }
  } else if (look?.screen && !rectInside(look.screen, bounds)) {
    throw new Error('That control is not fully on the screen from the last look. Look at the screen again first.');
  }
  const x = Math.round(bounds.x + bounds.w / 2);
  const y = Math.round(bounds.y + bounds.h / 2);
  if (measured && !contains(measured.physical, x, y)) {
    throw new Error('That control is outside the display measured by the last look. Look at the screen again first.');
  }
  return { x, y };
}

/** Normalises one OS monitor rectangle. Returns null when it has no usable positive rectangle. */
function normalizeOsMonitor(entry) {
  if (!entry || typeof entry !== 'object') return null;
  let area = null;
  const b = entry.bounds;
  if (b && finite(b.Left) && finite(b.Top) && finite(b.Right) && finite(b.Bottom)) {
    area = rect(b.Left, b.Top, b.Right - b.Left, b.Bottom - b.Top);
  } else if (b && finite(b.x) && finite(b.y) && finite(b.width) && finite(b.height)) {
    area = rect(b.x, b.y, b.width, b.height);
  } else if (entry.physical && finite(entry.physical.x) && finite(entry.physical.y) && finite(entry.physical.w) && finite(entry.physical.h)) {
    area = rect(entry.physical.x, entry.physical.y, entry.physical.w, entry.physical.h);
  } else if (finite(entry.x) && finite(entry.y) && finite(entry.w) && finite(entry.h)) {
    area = rect(entry.x, entry.y, entry.w, entry.h);
  }
  if (!area || !(area.w > 0) || !(area.h > 0)) return null;
  return {
    id: entry.id ?? entry.displayId ?? null,
    deviceName: entry.deviceName ? String(entry.deviceName) : '',
    label: entry.label ? String(entry.label) : '',
    primary: entry.primary === true,
    physical: area,
  };
}

function centerDistance(a, b) {
  const ax = a.x + a.w / 2;
  const ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2;
  const by = b.y + b.h / 2;
  return Math.hypot(ax - bx, ay - by);
}

/**
 * Compares Electron display rectangles with the rectangles Windows reports for each monitor. Matching is by id when
 * present, otherwise by overlap/nearest rectangle. Missing data is "unavailable", never "match".
 */
function compareMonitorRects({ electronDisplays, osDisplays, tolerancePx = 2 } = {}) {
  const appList = (Array.isArray(electronDisplays) ? electronDisplays : []).map((entry) => {
    if (entry && entry.physical && !entry.bounds && !entry.boundsDip) {
      return {
        id: entry.id ?? null, label: entry.label ? String(entry.label) : '', primary: entry.primary === true,
        physical: rect(entry.physical.x, entry.physical.y, entry.physical.w, entry.physical.h),
        origin: { x: Math.round(entry.physical.x), y: Math.round(entry.physical.y) },
        scaleFactor: Number(entry.scaleFactor) || 1,
      };
    }
    return describeDisplay(entry);
  }).filter((d) => d.physical.w > 0 && d.physical.h > 0);
  const osList = (Array.isArray(osDisplays) ? osDisplays : []).map(normalizeOsMonitor).filter(Boolean);
  if (!appList.length || !osList.length) {
    return {
      ok: false, status: 'unavailable', compared: 0, mismatches: [], unmatchedOs: [],
      reason: !appList.length ? 'The app did not report any monitor rectangles.' : 'Windows did not report any monitor rectangles.',
    };
  }
  const used = new Set();
  const mismatches = [];
  for (const app of appList) {
    let index = -1;
    if (app.id != null) index = osList.findIndex((os, i) => !used.has(i) && os.id != null && String(os.id) === String(app.id));
    if (index < 0) {
      let bestArea = 0;
      let bestIndex = -1;
      osList.forEach((os, i) => {
        if (used.has(i)) return;
        const area = overlapArea(app.physical, os.physical);
        if (area > bestArea) { bestArea = area; bestIndex = i; }
      });
      index = bestIndex;
    }
    if (index < 0) {
      let bestDistance = Infinity;
      osList.forEach((os, i) => {
        if (used.has(i)) return;
        const distance = centerDistance(app.physical, os.physical);
        if (distance < bestDistance) { bestDistance = distance; index = i; }
      });
    }
    if (index < 0) {
      mismatches.push({ displayId: app.id, reason: 'Windows did not report this monitor.', electron: app.physical, os: null });
      continue;
    }
    used.add(index);
    const os = osList[index];
    if (!sameRect(app.physical, os.physical, Math.max(0, tolerancePx))) {
      mismatches.push({ displayId: app.id, reason: 'The monitor position or size differs between the app and Windows.', electron: app.physical, os: os.physical });
    }
  }
  const unmatchedOs = osList.filter((_os, i) => !used.has(i)).map((os) => ({ ...os }));
  for (const os of unmatchedOs) {
    mismatches.push({ displayId: os.id, reason: 'The app did not report this Windows monitor.', electron: null, os: os.physical });
  }
  return { ok: mismatches.length === 0, status: mismatches.length === 0 ? 'match' : 'mismatch', compared: appList.length, mismatches, unmatchedOs };
}

/** Safe join used for path-aware test fixtures. */
const resolvePath = (...parts) => path.resolve(...parts);

module.exports = {
  GEOMETRY_VERSION, describeDisplay, describeCapture, assertMeasuredProvenance, assertCurrentDisplay, resolveScreenPoint,
  validateElementBounds, compareMonitorRects, provenanceDigest, captureFields, contains, rectInside, overlapArea,
  chooseDisplayForWindow, displaysAtPoint, imagePointToScreen, resolvePath,
};
