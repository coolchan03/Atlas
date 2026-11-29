/** A small radix-2 FFT and the short-time transform (STFT) used by the noise reducer. Sizes are powers of two. Pure. */

const cache = new Map<number, { cos: Float64Array; sin: Float64Array; rev: Uint32Array }>();

function tables(n: number): { cos: Float64Array; sin: Float64Array; rev: Uint32Array } {
  let t = cache.get(n);
  if (t) return t;
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = -Math.sin((2 * Math.PI * i) / n); }
  const rev = new Uint32Array(n);
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  t = { cos, sin, rev };
  cache.set(n, t);
  return t;
}

/** In-place forward FFT (or inverse when `inverse`, which also divides by n). */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  const { cos, sin, rev } = tables(n);
  for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  const sign = inverse ? -1 : 1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * step];
        const wi = sign * sin[k * step];
        const a = start + k;
        const b = a + half;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/** The smallest power of two that holds about 32 milliseconds at this rate. */
export const frameSizeFor = (rate: number): number => { let n = 256; while (n < rate * 0.032) n <<= 1; return n; };

export const hann = (n: number): Float64Array => Float64Array.from({ length: n }, (_v, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

/**
 * Runs `change` on every frame of the signal (75 percent overlap, Hann windows) and puts the result back together. `change` gets the
 * frame's real and imaginary parts (bins 0 to n/2 matter) and the frame's index, and may change them in place. Returns a signal of the same length.
 */
export function stft(samples: Float32Array, change: (re: Float64Array, im: Float64Array, frame: number) => void, opts: { n: number; cancelled?: () => boolean }): Float32Array {
  const { n } = opts;
  const hop = n / 4;
  const win = hann(n);
  const out = new Float64Array(samples.length + n);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const frames = Math.ceil((samples.length + n) / hop);
  for (let f = 0; f < frames; f++) {
    if (opts.cancelled?.()) throw new Error('cancelled');
    const at = f * hop - n; // starts before the signal so the first samples are covered by four frames too
    for (let i = 0; i < n; i++) { const s = at + i; re[i] = s >= 0 && s < samples.length ? samples[s] * win[i] : 0; im[i] = 0; }
    fft(re, im);
    change(re, im, f);
    // Keep the spectrum symmetric so the result is real.
    for (let k = 1; k < n / 2; k++) { re[n - k] = re[k]; im[n - k] = -im[k]; }
    fft(re, im, true);
    for (let i = 0; i < n; i++) { const s = at + i; if (s >= 0 && s < out.length) out[s] += re[i] * win[i]; }
  }
  const result = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) result[i] = out[i] / 1.5; // Hann squared adds up to 1.5 at 75 percent overlap
  return result;
}
