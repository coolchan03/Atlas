/** Biquad filters (high-pass, low-pass, band-pass, notch, shelf), written from the standard audio-EQ cookbook formulas. Pure. */
export interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number }

const make = (b: [number, number, number], a: [number, number, number]): Biquad => ({ b0: b[0] / a[0], b1: b[1] / a[0], b2: b[2] / a[0], a1: a[1] / a[0], a2: a[2] / a[0] });
const parts = (rate: number, f: number, q: number): { cos: number; alpha: number; w0: number } => {
  const w0 = (2 * Math.PI * Math.min(f, rate * 0.49)) / rate;
  return { cos: Math.cos(w0), alpha: Math.sin(w0) / (2 * q), w0 };
};

export function highPass(rate: number, f: number, q = Math.SQRT1_2): Biquad {
  const { cos, alpha } = parts(rate, f, q);
  return make([(1 + cos) / 2, -(1 + cos), (1 + cos) / 2], [1 + alpha, -2 * cos, 1 - alpha]);
}
export function lowPass(rate: number, f: number, q = Math.SQRT1_2): Biquad {
  const { cos, alpha } = parts(rate, f, q);
  return make([(1 - cos) / 2, 1 - cos, (1 - cos) / 2], [1 + alpha, -2 * cos, 1 - alpha]);
}
export function bandPass(rate: number, f: number, q: number): Biquad {
  const { cos, alpha } = parts(rate, f, q);
  return make([alpha, 0, -alpha], [1 + alpha, -2 * cos, 1 - alpha]);
}
export function notch(rate: number, f: number, q = 30): Biquad {
  const { cos, alpha } = parts(rate, f, q);
  return make([1, -2 * cos, 1], [1 + alpha, -2 * cos, 1 - alpha]);
}
export function highShelf(rate: number, f: number, o: { gainDb: number; q?: number }): Biquad {
  const A = 10 ** (o.gainDb / 40);
  const { cos, alpha } = parts(rate, f, o.q ?? Math.SQRT1_2);
  const s = 2 * Math.sqrt(A) * alpha;
  return make([A * ((A + 1) + (A - 1) * cos + s), -2 * A * ((A - 1) + (A + 1) * cos), A * ((A + 1) + (A - 1) * cos - s)], [(A + 1) - (A - 1) * cos + s, 2 * ((A - 1) - (A + 1) * cos), (A + 1) - (A - 1) * cos - s]);
}
/** Runs the signal through filters one after another (a new array; the input is not changed). */
export function filter(samples: Float32Array, ...stages: Biquad[]): Float32Array {
  let current = samples;
  for (const s of stages) {
    const out = new Float32Array(current.length);
    let [x1, x2, y1, y2] = [0, 0, 0, 0];
    for (let i = 0; i < current.length; i++) {
      const x = current[i];
      const y = s.b0 * x + s.b1 * x1 + s.b2 * x2 - s.a1 * y1 - s.a2 * y2;
      out[i] = y; x2 = x1; x1 = x; y2 = y1; y1 = y;
    }
    current = out;
  }
  return current;
}
