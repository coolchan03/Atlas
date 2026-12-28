'use strict';

/**
 * Keeps a saved desktop window inside the displays that exist now. Windows can change between launches (a monitor is
 * unplugged, moved or resized), so saved x/y/width/height are fitted to the best matching work area. Pure, so it is
 * tested without Electron.
 */

const MIN_WIDTH = 480;
const MIN_HEIGHT = 360;

const finite = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);

function normaliseDisplay(display) {
  const area = display && (display.workArea || display.bounds);
  if (!area) return null;
  const x = finite(area.x, 0);
  const y = finite(area.y, 0);
  const width = Math.max(0, finite(area.width, 0));
  const height = Math.max(0, finite(area.height, 0));
  if (!width || !height) return null;
  return { x, y, width, height };
}

function overlap(a, b) {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  return Math.max(0, right - left) * Math.max(0, bottom - top);
}

/**
 * Picks the display with the largest overlap with the saved bounds, else the first display. The result always fits
 * inside that display and is at least the minimum usable size, unless the display itself is smaller.
 */
function clampBoundsToDisplays(bounds, displays) {
  const areas = (Array.isArray(displays) ? displays : []).map(normaliseDisplay).filter(Boolean);
  const saved = {
    x: finite(bounds && bounds.x, 0),
    y: finite(bounds && bounds.y, 0),
    width: Math.max(MIN_WIDTH, finite(bounds && bounds.width, 1280)),
    height: Math.max(MIN_HEIGHT, finite(bounds && bounds.height, 860)),
  };
  if (!areas.length) return saved;
  let target = areas[0];
  let best = overlap(saved, target);
  for (const area of areas.slice(1)) {
    const score = overlap(saved, area);
    if (score > best) {
      target = area;
      best = score;
    }
  }
  const width = Math.max(Math.min(MIN_WIDTH, target.width), Math.min(saved.width, target.width));
  const height = Math.max(Math.min(MIN_HEIGHT, target.height), Math.min(saved.height, target.height));
  const maxX = target.x + target.width - width;
  const maxY = target.y + target.height - height;
  const x = Math.min(Math.max(saved.x, target.x), maxX);
  const y = Math.min(Math.max(saved.y, target.y), maxY);
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}

module.exports = { clampBoundsToDisplays, MIN_WIDTH, MIN_HEIGHT };
