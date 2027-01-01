'use strict';
const assert = require('node:assert/strict');
const { clampBoundsToDisplays } = require('../lib/windowBounds.cjs');

const displays = [{ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }];
const moved = clampBoundsToDisplays({ x: 2500, y: 100, width: 900, height: 600 }, displays);
assert.deepEqual(moved, { x: 1020, y: 100, width: 900, height: 600 });
const huge = clampBoundsToDisplays({ x: 10, y: 10, width: 4000, height: 3000 }, displays);
assert.deepEqual(huge, { x: 0, y: 0, width: 1920, height: 1040 });
const secondary = [{ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }, { bounds: { x: 1920, y: 0, width: 1280, height: 1024 } }];
assert.deepEqual(clampBoundsToDisplays({ x: 2000, y: 20, width: 800, height: 600 }, secondary), { x: 2000, y: 20, width: 900, height: 600 });
// A saved phone-sized window is raised to the Windows desktop minimum (900 by 600).
assert.deepEqual(clampBoundsToDisplays({ x: 100, y: 100, width: 500, height: 400 }, displays), { x: 100, y: 100, width: 900, height: 600 });
console.log('window-bounds-test ok');
