/**
 * The app's preview and the phone's widget must draw the same shapes and charts. This test keeps the app's answers in
 * __tests__/fixtures/canvas-geometry-parity.json; AtlasCanvasGeometryTest.kt checks AtlasCanvasGeometry.kt against the same file.
 * Run with WRITE_PARITY=1 to write the file again after changing the cases.
 */
import fs from 'fs';
import path from 'path';
import { shapePath, barBoxes, linePoints, chartRange } from '../../../src/widgets/canvas/canvasGeometry';

const FILE = path.join(__dirname, '../../fixtures/canvas-geometry-parity.json');

const SHAPES = [
  { shape: 'triangle', w: 40, h: 30, sides: 5, inner: 0.5, cut: 0.5 },
  { shape: 'polygon', w: 60, h: 60, sides: 6, inner: 0.5, cut: 0.5 },
  { shape: 'star', w: 100, h: 100, sides: 5, inner: 0.4, cut: 0.5 },
  { shape: 'star', w: 80, h: 50, sides: 7, inner: 0.6, cut: 0.5 },
  { shape: 'crescent', w: 100, h: 100, sides: 5, inner: 0.5, cut: 0.7 },
  { shape: 'polygon', w: 50, h: 50, sides: 30, inner: 0.5, cut: 0.5 },
];
const CHARTS = [
  { values: [2, 5, 10, 0], w: 80, h: 100, gap: 0.5, thick: 4, min: '0', max: '10' },
  { values: [1, 3, 2], w: 90, h: 40, gap: 0.25, thick: 2, min: 'auto', max: 'auto' },
  { values: [-2, 4], w: 50, h: 20, gap: 0, thick: 3, min: 'auto', max: '8' },
  { values: [7], w: 30, h: 30, gap: 0.9, thick: 1, min: '0', max: 'auto' },
];

function answers() {
  return {
    shapes: SHAPES.map((s) => ({ ...s, path: shapePath(s.shape, { w: s.w, h: s.h }, { sides: s.sides, inner: s.inner, cut: s.cut, start: 0, sweep: 360 }) })),
    charts: CHARTS.map((c) => {
      const range = chartRange(c.values, c.min, c.max);
      return { ...c, range, bars: barBoxes(c.values, c, { gap: c.gap, range }), line: linePoints(c.values, c, { thick: c.thick, range }) };
    }),
  };
}

describe('canvas geometry parity file', () => {
  it('matches what the app draws', () => {
    const now = answers();
    if (process.env.WRITE_PARITY) fs.writeFileSync(FILE, `${JSON.stringify(now, null, 1)}\n`);
    expect(JSON.parse(fs.readFileSync(FILE, 'utf8'))).toEqual(now);
  });

  it('leaves a gap inside each bar slot', () => {
    const [first] = answers().charts;
    expect(first.bars[0]).toEqual({ x: 5, y: 80, w: 10, h: 20 });
  });
});
