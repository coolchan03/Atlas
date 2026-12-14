/**
 * Color sums for widget formulas: ce(color, mode, amount), rgb(), hsv() and cm(). Colors are #RGB, #RRGGBB or #AARRGGBB and come
 * out as #RRGGBB, or #AARRGGBB when not fully solid. The phone does the same sums (CanvasFormula.kt), so a color can follow a value
 * that changes while the app is closed.
 */
import { FormulaError } from './values';

export interface Rgba { r: number; g: number; b: number; a: number }

const round = (n: number): number => Math.floor(n + 0.5);
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const hex2 = (n: number): string => round(clamp(n, 0, 255)).toString(16).padStart(2, '0').toUpperCase();

export function parseColor(s: string): Rgba {
  const t = s.trim();
  let m = /^#([0-9a-f]{3})$/i.exec(t);
  if (m) {
    const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16));
    return { r, g, b, a: 255 };
  }
  m = /^#([0-9a-f]{2})?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(t);
  if (!m) throw new FormulaError(`"${s}" is not a color like #RRGGBB`);
  return { a: m[1] ? parseInt(m[1], 16) : 255, r: parseInt(m[2], 16), g: parseInt(m[3], 16), b: parseInt(m[4], 16) };
}

export function formatColor(c: Rgba): string {
  const a = round(clamp(c.a, 0, 255));
  return `#${a === 255 ? '' : hex2(a)}${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
}

/** Hue in degrees, saturation and lightness 0 to 1. */
function toHsl({ r, g, b }: Rgba): [number, number, number] {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === x ? (y - z) / d + (y < z ? 6 : 0) : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  h *= 60;
  return [h, s, l];
}

function channel(p: number, q: number, t0: number): number {
  let t = t0;
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

function fromHsl([h0, s, l, a]: [number, number, number, number]): Rgba {
  const h = (((h0 % 360) + 360) % 360) / 360;
  if (s === 0) return { r: l * 255, g: l * 255, b: l * 255, a };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return { r: channel(p, q, h + 1 / 3) * 255, g: channel(p, q, h) * 255, b: channel(p, q, h - 1 / 3) * 255, a };
}

/** Hue 0-360, saturation and value 0-100, alpha 0-100. */
export function hsv([h0, s0, v0, alpha = 100]: [number, number, number, number?]): string {
  const h = (((h0 % 360) + 360) % 360) / 60;
  const s = clamp(s0, 0, 100) / 100;
  const v = clamp(v0, 0, 100) / 100;
  const c = v * s;
  const x = c * (1 - Math.abs((h % 2) - 1));
  const [r, g, b] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
  const m = v - c;
  return formatColor({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255, a: (clamp(alpha, 0, 100) / 100) * 255 });
}

export function rgb([r, g, b, alpha = 100]: [number, number, number, number?]): string {
  return formatColor({ r, g, b, a: (clamp(alpha, 0, 100) / 100) * 255 });
}

/** Relative brightness 0 to 1, for picking black or white text over a color. */
const brightness = ({ r, g, b }: Rgba): number => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

/** ce(color, mode, amount): alpha 0-100, lum and sat -100 to 100, hue in degrees, invert, contrast, mix (with another color). */
export function colorEdit(color: string, mode: string, { amount, other }: { amount: number; other?: string }): string {
  const c = parseColor(color);
  if (mode === 'alpha') return formatColor({ ...c, a: (clamp(amount, 0, 100) / 100) * 255 });
  if (mode === 'invert') return formatColor({ r: 255 - c.r, g: 255 - c.g, b: 255 - c.b, a: c.a });
  if (mode === 'contrast') return brightness(c) > 0.5 ? '#000000' : '#FFFFFF';
  if (mode === 'mix') {
    const o = parseColor(other ?? '#000000');
    const t = clamp(amount, 0, 100) / 100;
    return formatColor({ r: c.r + (o.r - c.r) * t, g: c.g + (o.g - c.g) * t, b: c.b + (o.b - c.b) * t, a: c.a + (o.a - c.a) * t });
  }
  const [h, s, l] = toHsl(c);
  if (mode === 'lum') return formatColor(fromHsl([h, s, clamp(l + amount / 100, 0, 1), c.a]));
  if (mode === 'sat') return formatColor(fromHsl([h, clamp(s + amount / 100, 0, 1), l, c.a]));
  if (mode === 'hue') return formatColor(fromHsl([h + amount, s, l, c.a]));
  throw new FormulaError('ce takes alpha, lum, sat, hue, invert, contrast or mix');
}
