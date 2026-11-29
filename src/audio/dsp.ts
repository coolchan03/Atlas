/**
 * The audio processors: noise reduction, hum removal, voice focus, compression, de-essing, limiting, loudness matching, pause shortening and
 * cutting. Each takes samples and returns new samples (the input is never changed), and long ones check `cancelled` so the person can stop.
 * These are classic signal-processing methods that run anywhere. Voice focus is NOT neural voice separation: it keeps the voice range and
 * quiets the gaps between words, which helps a lot on noisy speech but cannot split two people talking at once.
 */
import { frameSizeFor, stft } from './fft';
import { bandPass, filter, highPass, lowPass, notch } from './filters';
import { frameLevels, fromDb, loudnessLufs, toDb } from './measure';

/** Removes rumble below a frequency (wind, handling, traffic). */
export const removeRumble = (s: Float32Array, rate: number, hz: number): Float32Array => filter(s, highPass(rate, hz), highPass(rate, hz));

/** Removes mains hum at 50 or 60 Hz and its first harmonics with narrow notches (the voice is hardly touched). */
export function removeHum(s: Float32Array, rate: number, hz: 50 | 60): Float32Array {
  const stages = [1, 2, 3, 4].map((m) => hz * m).filter((f) => f < rate * 0.45).map((f) => notch(rate, f, 35));
  // Narrow notches ring for a moment when they start, so first run them over the opening second moved by a whole number of hum cycles
  // (the hum carries on in step), let them settle, and drop that lead-in.
  const lead = Math.min(s.length, rate);
  const cycle = Math.round(rate / hz);
  const shift = cycle * Math.ceil(lead / cycle) - lead;
  const padded = new Float32Array(lead + s.length);
  for (let i = 0; i < lead; i++) padded[i] = s[Math.min(s.length - 1, i + shift)];
  padded.set(s, lead);
  return filter(padded, ...stages).slice(lead);
}

/**
 * Spectral noise reduction. The steady background noise is learned from the quietest moments of every frequency (a low percentile of its
 * strength over the whole recording, so it works even when there is never a pause), then taken away frame by frame with gentle smoothing so it
 * does not leave the watery "musical noise" of cruder methods. `strength` is 0 to 1.
 */
export function reduceNoise(s: Float32Array, rate: number, o: { strength: number; cancelled?: () => boolean }): Float32Array {
  const { strength } = o;
  if (strength <= 0 || s.length < 4096) return s;
  const n = frameSizeFor(rate);
  const bins = n / 2 + 1;
  // 1. Learn the noise: the 15th percentile of the power in each bin over evenly spaced frames.
  const hop = n / 4;
  const total = Math.floor(s.length / hop);
  const wanted = Math.min(total, 3000);
  const power: Float32Array[] = [];
  const sampleFrames = new Set(Array.from({ length: wanted }, (_v, i) => Math.floor((i * total) / wanted)));
  stft(s, (fr, fi, frame) => { if (sampleFrames.has(frame)) { const p = new Float32Array(bins); for (let k = 0; k < bins; k++) p[k] = fr[k] * fr[k] + fi[k] * fi[k]; power.push(p); } }, { n, cancelled: o.cancelled });
  const noise = new Float64Array(bins);
  for (let k = 0; k < bins; k++) { const col = power.map((p) => p[k]).sort((a, b) => a - b); noise[k] = col[Math.floor(col.length * 0.15)] ?? 0; }
  for (let pass = 0; pass < 2; pass++) for (let k = 1; k < bins - 1; k++) noise[k] = (noise[k - 1] + 2 * noise[k] + noise[k + 1]) / 4;
  // The 15th percentile of noise power sits at about 0.16 of its average (power of random noise is spread out), so scale it back up.
  for (let k = 0; k < bins; k++) noise[k] *= 5;
  // 2. Take it away: subtract more of the noise at higher strength, never below a floor, smoothing the gain over time.
  const over = 0.9 + 0.9 * strength;
  const floor = fromDb(-(6 + 18 * strength));
  const gain = new Float64Array(bins).fill(1);
  const smooth = new Float64Array(bins);
  return stft(s, (fr, fi) => {
    for (let k = 0; k < bins; k++) {
      const p = fr[k] * fr[k] + fi[k] * fi[k] + 1e-20;
      const target = Math.max(floor, Math.sqrt(Math.max(0, 1 - (over * noise[k]) / p)));
      gain[k] = target < gain[k] ? 0.55 * gain[k] + 0.45 * target : 0.85 * gain[k] + 0.15 * target; // drops quickly, recovers slowly
    }
    for (let k = 0; k < bins; k++) smooth[k] = ((gain[Math.max(0, k - 1)] + 2 * gain[k] + gain[Math.min(bins - 1, k + 1)]) / 4);
    for (let k = 0; k < bins; k++) { fr[k] *= smooth[k]; fi[k] *= smooth[k]; }
  }, { n, cancelled: o.cancelled });
}

/**
 * Voice focus: keep the range a voice lives in (about 80 Hz to 8 kHz) and turn down the gaps between words, with smooth ramps so nothing
 * clicks. `depthDb` is how far the gaps are turned down.
 */
export function focusVoice(s: Float32Array, rate: number, depthDb: number): Float32Array {
  const band = filter(s, highPass(rate, 80), lowPass(rate, Math.min(8000, rate * 0.45)));
  const { levels, size } = frameLevels(band, rate, 10);
  const sorted = Array.from(levels).sort((a, b) => a - b);
  const noise = sorted[Math.floor(sorted.length * 0.1)] ?? 0;
  const open = Math.max(noise * 3.2, fromDb(-55));
  const hold = Math.round(120 / 10); // frames the gate stays open after speech
  const gate = new Float32Array(levels.length);
  let since = hold + 1;
  for (let f = 0; f < levels.length; f++) { since = levels[f] > open ? 0 : since + 1; gate[f] = since <= hold ? 1 : fromDb(-depthDb); }
  const out = new Float32Array(band.length);
  let g = gate[0] ?? 1;
  const up = 1 - Math.exp(-1 / (rate * 0.004));
  const down = 1 - Math.exp(-1 / (rate * 0.06));
  for (let i = 0; i < band.length; i++) {
    const target = gate[Math.min(gate.length - 1, Math.floor(i / size))] ?? 1;
    g += (target - g) * (target > g ? up : down);
    out[i] = band[i] * g;
  }
  return out;
}

/** A gentle dynamic-range compressor: quiet parts stay, loud parts come down, so the level is more even. */
export function compress(s: Float32Array, rate: number, o: { thresholdDb: number; ratio: number }): Float32Array {
  const out = new Float32Array(s.length);
  const attack = Math.exp(-1 / (rate * 0.008));
  const release = Math.exp(-1 / (rate * 0.12));
  const knee = 6;
  let env = 0;
  for (let i = 0; i < s.length; i++) {
    const a = Math.abs(s[i]);
    env = a > env ? attack * env + (1 - attack) * a : release * env + (1 - release) * a;
    const over = toDb(env) - o.thresholdDb;
    const reduction = over <= -knee / 2 ? 0 : over >= knee / 2 ? over * (1 - 1 / o.ratio) : ((over + knee / 2) ** 2 / (2 * knee)) * (1 - 1 / o.ratio);
    out[i] = s[i] * fromDb(-reduction);
  }
  return out;
}

/** Softens harsh "s" and "sh" sounds: the band around 5 to 9 kHz is turned down only while it is loud. `amount` is 0 to 1. */
export function deEss(s: Float32Array, rate: number, amount: number): Float32Array {
  if (amount <= 0 || rate < 16000) return s;
  const band = filter(s, bandPass(rate, 6500, 1.2));
  const out = new Float32Array(s.length);
  const atk = Math.exp(-1 / (rate * 0.002));
  const rel = Math.exp(-1 / (rate * 0.03));
  let env = 0;
  const limit = fromDb(-34 + 8 * (1 - amount));
  for (let i = 0; i < s.length; i++) {
    const a = Math.abs(band[i]);
    env = a > env ? atk * env + (1 - atk) * a : rel * env + (1 - rel) * a;
    const g = env > limit ? Math.max(0.25, limit / env) : 1;
    out[i] = s[i] - band[i] * (1 - g);
  }
  return out;
}

/** Brick-wall limiter: nothing goes above the ceiling, with a short look-ahead so loud peaks are caught before they happen. */
export function limitPeaks(s: Float32Array, rate: number, ceilingDb: number): Float32Array {
  const ceil = fromDb(ceilingDb);
  const look = Math.max(1, Math.round(rate * 0.005));
  const need = new Float32Array(s.length).fill(1);
  for (let i = 0; i < s.length; i++) { const a = Math.abs(s[i]); if (a > ceil) { const g = ceil / a; for (let j = Math.max(0, i - look); j <= i; j++) if (g < need[j]) need[j] = g; } }
  const out = new Float32Array(s.length);
  const release = Math.exp(-1 / (rate * 0.05));
  let g = 1;
  for (let i = 0; i < s.length; i++) {
    g = need[i] < g ? need[i] : release * g + (1 - release) * need[i];
    out[i] = Math.max(-ceil, Math.min(ceil, s[i] * Math.min(g, need[i] < 1 ? need[i] : 1)));
  }
  return out;
}

/** Changes the overall level so the integrated loudness reaches `targetLufs`; the gain is applied evenly, so the dynamics are not touched. Returns the gain used. */
export function matchLoudness(s: Float32Array, rate: number, targetLufs: number): { samples: Float32Array; gainDb: number } {
  const now = loudnessLufs(s, rate);
  if (now === null) return { samples: s, gainDb: 0 };
  const gainDb = Math.max(-30, Math.min(40, targetLufs - now));
  const k = fromDb(gainDb);
  return { samples: s.map((x) => x * k), gainDb };
}

/** Fades in and out (milliseconds). */
export function fade(s: Float32Array, rate: number, ms: { in: number; out: number }): Float32Array {
  const out = Float32Array.from(s);
  const a = Math.min(out.length, Math.round((rate * ms.in) / 1000));
  const b = Math.min(out.length, Math.round((rate * ms.out) / 1000));
  for (let i = 0; i < a; i++) out[i] *= i / a;
  for (let i = 0; i < b; i++) out[out.length - 1 - i] *= i / b;
  return out;
}

export interface Range { start: number; end: number }

/** Cuts out time ranges (seconds) and joins what is left with a short fade out before each cut and fade in after it (about 8 ms), so there is no click. The sound dips for those few milliseconds; it is not an overlapping cross-fade. Returns the new audio and how many seconds were removed. */
export function cutRanges(s: Float32Array, rate: number, o: { ranges: Range[]; fadeMs?: number }): { samples: Float32Array; removedSec: number } {
  const fadeMs = o.fadeMs ?? 8;
  const sorted = o.ranges.map((r) => ({ start: Math.max(0, Math.round(r.start * rate)), end: Math.min(s.length, Math.round(r.end * rate)) })).filter((r) => r.end > r.start).sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number }> = [];
  for (const r of sorted) { const last = merged[merged.length - 1]; if (last && r.start <= last.end) last.end = Math.max(last.end, r.end); else merged.push({ ...r }); }
  if (!merged.length) return { samples: s, removedSec: 0 };
  const keep: Array<{ start: number; end: number }> = [];
  let at = 0;
  for (const r of merged) { if (r.start > at) keep.push({ start: at, end: r.start }); at = r.end; }
  if (at < s.length) keep.push({ start: at, end: s.length });
  const x = Math.round((rate * fadeMs) / 1000);
  const total = keep.reduce((n, k) => n + (k.end - k.start), 0);
  const out = new Float32Array(total);
  let w = 0;
  keep.forEach((k, idx) => {
    for (let i = k.start; i < k.end; i++) {
      let v = s[i];
      const fromStart = i - k.start;
      const toEnd = k.end - 1 - i;
      if (idx > 0 && fromStart < x) v *= Math.sin((fromStart / x) * (Math.PI / 2)); // fade in after a cut
      if (idx < keep.length - 1 && toEnd < x) v *= Math.sin((toEnd / x) * (Math.PI / 2)); // fade out before a cut
      out[w++] = v;
    }
  });
  return { samples: out, removedSec: (s.length - total) / rate };
}

/** Pauses longer than `maxPauseSec` are shortened to that length (never cutting into speech); `trimEnds` also drops long silence at the start and end. */
export function shortenPauses(s: Float32Array, rate: number, o: { maxPauseSec: number; trimEnds: boolean }): { samples: Float32Array; removedSec: number } {
  const { levels, size } = frameLevels(s, rate, 20);
  const sorted = Array.from(levels).sort((a, b) => a - b);
  const quiet = Math.max((sorted[Math.floor(sorted.length * 0.1)] ?? 0) * 3, fromDb(-52));
  const ranges: Range[] = [];
  let start = -1;
  const frameSec = size / rate;
  const close = (end: number): void => {
    if (start < 0) return;
    const len = (end - start) * frameSec;
    const edge = start === 0 || end === levels.length;
    const keepSec = edge && o.trimEnds ? 0.15 : o.maxPauseSec;
    if (len > keepSec + 0.05) ranges.push({ start: start * frameSec + keepSec / 2, end: end * frameSec - keepSec / 2 });
    start = -1;
  };
  for (let f = 0; f < levels.length; f++) { if (levels[f] <= quiet) { if (start < 0) start = f; } else close(f); }
  close(levels.length);
  return cutRanges(s, rate, { ranges, fadeMs: 10 });
}

/** Total level of a signal in dB (RMS), for quick before and after comparisons. */
export const rmsDb = (s: Float32Array): number => { let sum = 0; for (let i = 0; i < s.length; i++) sum += s[i] * s[i]; return toDb(Math.sqrt(sum / Math.max(1, s.length))); };
