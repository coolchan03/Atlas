/**
 * Measuring a recording the way a sound engineer would, in numbers a person can read: how loud it is (peak, average and "LUFS", the loudness
 * unit used by podcast and streaming services), how much background noise there is and how far the voice stands above it, whether it clips
 * or hums, how much of it is silence. The loudness follows the ITU BS.1770 method (a K-weighting filter, 400 ms blocks, silence ignored) with
 * the standard filter shapes, so it is a close estimate, not a certified meter. Pure.
 */
import { filter, highPass, highShelf } from './filters';

export interface Analysis {
  durationSec: number; peakDb: number; rmsDb: number; loudnessLufs: number | null; noiseFloorDb: number; snrDb: number;
  clippedSamples: number; dcOffset: number; humHz: 50 | 60 | null; humDb: number; silenceShare: number; longestPauseSec: number; speechSeconds: number;
}

export const toDb = (x: number): number => (x > 1e-9 ? 20 * Math.log10(x) : -180);
export const fromDb = (db: number): number => 10 ** (db / 20);

/** Average level of each 20 ms frame (RMS), for finding speech, silence and the noise floor. */
export function frameLevels(samples: Float32Array, rate: number, ms = 20): { levels: Float32Array; size: number } {
  const size = Math.max(1, Math.round((rate * ms) / 1000));
  const count = Math.floor(samples.length / size);
  const levels = new Float32Array(count);
  for (let f = 0; f < count; f++) { let sum = 0; for (let i = f * size; i < (f + 1) * size; i++) sum += samples[i] * samples[i]; levels[f] = Math.sqrt(sum / size); }
  return { levels, size };
}

/** Integrated loudness in LUFS, or null when the recording is silent. */
export function loudnessLufs(samples: Float32Array, rate: number): number | null {
  const weighted = filter(samples, highShelf(rate, 1681.97, { gainDb: 4.0, q: 0.7072 }), highPass(rate, 38.14, 0.5003));
  const block = Math.round(rate * 0.4);
  const hop = Math.round(rate * 0.1);
  if (weighted.length < block) return null;
  const powers: number[] = [];
  for (let start = 0; start + block <= weighted.length; start += hop) { let sum = 0; for (let i = start; i < start + block; i++) sum += weighted[i] * weighted[i]; powers.push(sum / block); }
  const lufs = (p: number): number => -0.691 + 10 * Math.log10(p);
  const loud = powers.filter((p) => p > 0 && lufs(p) > -70);
  if (!loud.length) return null;
  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const relative = lufs(mean(loud)) - 10;
  const gated = loud.filter((p) => lufs(p) > relative);
  return gated.length ? lufs(mean(gated)) : null;
}

/** Strength of a single frequency in the signal (Goertzel), as a level in dB. */
function toneDb(samples: Float32Array, rate: number, f: number): number {
  const n = Math.min(samples.length, Math.round(rate * 4));
  const w = (2 * Math.PI * f) / rate;
  const coeff = 2 * Math.cos(w);
  let [s1, s2] = [0, 0];
  for (let i = 0; i < n; i++) { const s = samples[i] + coeff * s1 - s2; s2 = s1; s1 = s; }
  const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  return toDb(Math.sqrt(Math.max(0, power)) / n * 2);
}

/**
 * Mains hum shows as a steady tone at 50 or 60 Hz that stands clearly above the frequencies next to it and is loud enough to hear (louder
 * than about -62 dB). It is measured at the 50 or 60 Hz tone itself, or at its second and third multiples together (buzz without much of the
 * base tone), each against the frequencies next to that same tone. A single tone at 100 or 120 Hz is not enough: that is where a low
 * voice's own pitch sits, and a voice must not be mistaken for hum and notched out.
 */
function findHum(samples: Float32Array, rate: number): { hz: 50 | 60 | null; db: number } {
  let best: { hz: 50 | 60 | null; db: number } = { hz: null, db: 0 };
  for (const hz of [50, 60] as const) {
    const stand = [1, 2, 3].map((m) => {
      const f = hz * m;
      const tone = toneDb(samples, rate, f);
      const near = (toneDb(samples, rate, f * 0.8) + toneDb(samples, rate, f * 1.25) + toneDb(samples, rate, f * 1.6)) / 3;
      return { ok: tone > -62 && tone - near > 12, lift: tone - near };
    });
    const found = stand[0].ok || (stand[1].ok && stand[2].ok);
    const lift = Math.max(...stand.filter((x) => x.ok).map((x) => x.lift));
    if (found && lift > best.db) best = { hz, db: lift };
  }
  return best;
}

export function analyze(samples: Float32Array, rate: number): Analysis {
  let peak = 0, sum = 0, sumSq = 0, clipped = 0;
  for (let i = 0; i < samples.length; i++) { const s = samples[i]; const a = Math.abs(s); if (a > peak) peak = a; if (a >= 0.999) clipped++; sum += s; sumSq += s * s; }
  const { levels, size } = frameLevels(samples, rate);
  const sorted = Array.from(levels).sort((a, b) => a - b);
  const pick = (q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
  const noise = pick(0.1);
  const voice = pick(0.9);
  const speechThreshold = Math.max(noise * 3, fromDb(-50));
  let speech = 0, longest = 0, run = 0;
  for (const l of levels) { if (l > speechThreshold) { speech++; run = 0; } else { run++; longest = Math.max(longest, run); } }
  const hum = findHum(samples, rate);
  return {
    durationSec: samples.length / rate, peakDb: toDb(peak), rmsDb: toDb(Math.sqrt(sumSq / Math.max(1, samples.length))), loudnessLufs: loudnessLufs(samples, rate),
    noiseFloorDb: toDb(noise), snrDb: toDb(voice) - toDb(noise), clippedSamples: clipped, dcOffset: samples.length ? sum / samples.length : 0, humHz: hum.hz, humDb: hum.db,
    silenceShare: levels.length ? 1 - speech / levels.length : 0, longestPauseSec: (longest * size) / rate, speechSeconds: (speech * size) / rate,
  };
}

/** The measurements as short plain sentences, worst problems first. */
export function describeAnalysis(a: Analysis): string[] {
  const out: string[] = [];
  if (a.clippedSamples > 20) out.push(`The sound is distorted in places (${a.clippedSamples} samples hit the maximum). Clipping cannot be fully repaired.`);
  if (a.humHz) out.push(`There is a steady ${a.humHz} Hz hum (about ${Math.round(a.humDb)} dB above its surroundings).`);
  out.push(a.snrDb < 15 ? `Background noise is high: the voice is only about ${Math.round(a.snrDb)} dB above it.` : a.snrDb < 28 ? `There is some background noise: the voice is about ${Math.round(a.snrDb)} dB above it.` : `The background is quiet: the voice is about ${Math.round(a.snrDb)} dB above it.`);
  out.push(a.loudnessLufs === null ? 'It is too quiet to measure.' : `The average loudness is ${a.loudnessLufs.toFixed(1)} LUFS (podcasts aim for about -16).`);
  out.push(`The loudest peak is ${a.peakDb.toFixed(1)} dB below the maximum.`);
  if (a.longestPauseSec > 2) out.push(`The longest pause is ${a.longestPauseSec.toFixed(1)} seconds; ${Math.round(a.silenceShare * 100)}% of the recording is silence.`);
  return out;
}
