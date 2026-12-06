import {projectTrail} from '../../src/trail/projection';
describe('trail preview', () => {
  it('centers a stationary point', () => { expect(projectTrail([{lat: 0, lon: 0, t: 1}])).toEqual([{x: 150, y: 75}]); });
  it('keeps north up and crosses the date line without wrapping across the world', () => {
    const points = projectTrail([{lat: 0, lon: 179.99, t: 1}, {lat: .01, lon: -179.99, t: 2}]);
    expect(points[1].y).toBeLessThan(points[0].y);
    expect(points[1].x).toBeGreaterThan(points[0].x);
    expect(points.every(p => p.x >= 12 && p.x <= 288 && p.y >= 12 && p.y <= 138)).toBe(true);
  });
});
