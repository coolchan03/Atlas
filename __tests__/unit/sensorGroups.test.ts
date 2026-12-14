import { axisBars, groupSensors, metaOf } from '../../src/sensors/sensorCatalog';

describe('sensor groups and bars', () => {
  it('puts sensors in their groups in a steady order and leaves empty groups out', () => {
    const groups = groupSensors([{ type: 1 }, { type: 5 }, { type: 2 }, { type: 999 }, { type: 19 }]);
    expect(groups.map((g) => g.id)).toEqual(['environment', 'motion', 'orientation', 'activity', 'other']);
    expect(groupSensors([{ type: 5 }]).map((g) => g.id)).toEqual(['environment']);
    expect(groupSensors([])).toEqual([]);
    expect(metaOf(999).icon).toBe('cpu');
  });

  it('turns x, y and z into bars between -1 and 1, clamping and ignoring bad numbers', () => {
    expect(axisBars(1, [10, -20, 40])).toEqual([{ axis: 'x', value: 10, fraction: 0.5 }, { axis: 'y', value: -20, fraction: -1 }, { axis: 'z', value: 40, fraction: 1 }]);
    expect(axisBars(1, [NaN, 0, 0])?.[0].fraction).toBe(0);
    expect(axisBars(5, [300])).toBeNull();
    expect(axisBars(1, undefined)).toBeNull();
    expect(axisBars(1, [1, 2])).toBeNull();
  });
});

describe('calm readings and live graphs', () => {
  const { readout, graphPoint } = require('../../src/sensors/sensorCatalog');
  const { addPoints, HISTORY_POINTS } = require('../../src/sensors/useSensors');
  const { sparkPaths } = require('../../src/sensors/Sparkline');
  const units = { temp: 'c', imperial: false };

  it('shows one rounded number per sensor', () => {
    expect(readout(1, [0.123, 9.806, 0.456], units)).toBe('9.8 m/s²');
    expect(readout(4, [0.01, 0.02, 0.005], units)).toBe('0.0 rad/s');
    expect(readout(2, [20.4, 30.2, -10.1], units)).toBe('38 µT');
    expect(readout(11, [0.1, 0.2, 0.3], units)).toBe('');
    expect(readout(5, [312.7], units)).toBe('313 lux');
    expect(readout(999, [1.234], units)).toBe('1.2');
  });

  it('graphs x, y and z as three lines, one value for the rest, and nothing for on or off sensors', () => {
    expect(graphPoint(1, [1, 2, 3])).toEqual([1, 2, 3]);
    expect(graphPoint(2, [3, 4, 0])).toEqual([5]);
    expect(graphPoint(5, [100])).toEqual([100]);
    expect(graphPoint(8, [0])).toBeNull();
    expect(graphPoint(19, [1200])).toBeNull();
    expect(graphPoint(5, [NaN])).toBeNull();
    expect(graphPoint(5, undefined)).toBeNull();
  });

  it('keeps the last half minute of points', () => {
    let h: Record<number, number[][]> = {};
    for (let i = 0; i < HISTORY_POINTS + 5; i++) h = addPoints(h, { 5: [i], 8: [0] });
    expect(h[5]).toHaveLength(HISTORY_POINTS);
    expect(h[5][0]).toEqual([5]);
    expect(h[8]).toBeUndefined();
  });

  it('draws lines right-aligned, scaled to fit, with a flat reading in the middle', () => {
    const [line] = sparkPaths([[0], [10]], { width: 100, height: 40, slots: 3 });
    expect(line).toBe('50,38 100,2');
    expect(sparkPaths([[5], [5]], { width: 100, height: 40, slots: 2 })).toEqual(['0,20 100,20']);
    expect(sparkPaths([[1, 2, 3]], { width: 100, height: 40, slots: 3 })).toHaveLength(3);
    expect(sparkPaths([], { width: 100, height: 40, slots: 3 })).toEqual([]);
  });
});
