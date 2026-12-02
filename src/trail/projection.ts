import type {TrailPoint} from './geometry';
/** A north-up route sketch, with longitude unwrapped across the date line. */
export function projectTrail(points: TrailPoint[], width = 300, height = 150): {x: number; y: number}[] {
  if (!points.length) return [];
  const first = points[0];
  const scaleLon = Math.max(0.001, Math.cos(first.lat * Math.PI / 180));
  const xy = points.map(p => ({x: (((p.lon - first.lon + 540) % 360) - 180) * scaleLon, y: first.lat - p.lat}));
  const minX = Math.min(...xy.map(p => p.x)); const maxX = Math.max(...xy.map(p => p.x));
  const minY = Math.min(...xy.map(p => p.y)); const maxY = Math.max(...xy.map(p => p.y));
  const scale = Math.min((width - 24) / Math.max(0.000001, maxX - minX), (height - 24) / Math.max(0.000001, maxY - minY));
  return xy.map(p => ({x: width / 2 + (p.x - (minX + maxX) / 2) * scale, y: height / 2 + (p.y - (minY + maxY) / 2) * scale}));
}
