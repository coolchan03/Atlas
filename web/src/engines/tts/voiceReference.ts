// Voice samples for the cloning voice, the same rules as the Android app (VoiceCloneWav, VoiceReferenceCoach): a sample
// is a mono 16-bit WAV of 3 to 30 seconds, the clearest 12 seconds of a long recording are kept, and "improve" trims the
// pauses at the ends and evens out the level into a new file. Pure, so it runs the same in the browser, in Windows and in
// tests.

export interface Reference { samples: Float32Array; rate: number }

/** The engine reads at most this much of a sample: it is a prompt, not training. */
export const REFERENCE_SECONDS = 12;
export const MAX_WAV_BYTES = 8 * 1024 * 1024;

export const seconds = (r: Reference) => r.samples.length / r.rate;

const tag = (b: Uint8Array, at: number) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);

/** Reads a mono 16-bit PCM WAV, refusing silence, heavy clipping and anything that is not a usable sample. */
export function decodeWav(bytes: Uint8Array): Reference {
  if (bytes.length < 44 || bytes.length > MAX_WAV_BYTES) throw new Error('Reference must be a WAV file smaller than 8 MB');
  if (tag(bytes, 0) !== 'RIFF' || tag(bytes, 8) !== 'WAVE') throw new Error('Use an uncompressed WAV recording');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riffEnd = view.getUint32(4, true) + 8;
  if (riffEnd < 44 || riffEnd > bytes.length) throw new Error('Invalid WAV length');
  let pos = 12, format = -1, channels = -1, rate = -1, bits = -1, dataAt = -1, dataSize = -1;
  while (pos + 8 <= riffEnd) {
    const name = tag(bytes, pos);
    const size = view.getUint32(pos + 4, true);
    const start = pos + 8;
    if (start + size > riffEnd) throw new Error('WAV chunk is truncated');
    if (name === 'fmt ') {
      if (size < 16) throw new Error('Invalid WAV format chunk');
      format = view.getUint16(start, true); channels = view.getUint16(start + 2, true);
      rate = view.getUint32(start + 4, true); bits = view.getUint16(start + 14, true);
    } else if (name === 'data') { dataAt = start; dataSize = size; }
    pos = start + size + (size & 1);
  }
  if (format !== 1 || channels !== 1 || bits !== 16) throw new Error('Voice cloning needs mono, 16-bit PCM WAV audio');
  if (rate < 8000 || rate > 48000) throw new Error('WAV sample rate must be 8 to 48 kHz');
  if (dataAt < 0 || dataSize <= 0 || dataSize % 2) throw new Error('WAV has no valid audio samples');
  const n = dataSize / 2;
  if (n / rate < 3 || n / rate > 30) throw new Error('Record between 3 and 30 seconds (5 to 15 recommended)');
  const samples = new Float32Array(n);
  let mean = 0, energy = 0, clipped = 0;
  for (let i = 0; i < n; i++) {
    const v = view.getInt16(dataAt + i * 2, true) / 32768;
    samples[i] = v; mean += v; energy += v * v;
    if (Math.abs(v) >= 0.999) clipped++;
  }
  mean /= n;
  // A constant level is not speech even though it is not zero.
  if (energy / n - mean * mean < 0.000001) throw new Error('Recording is too quiet or has no speech; try a quieter room');
  if (clipped >= n * 0.02) throw new Error('Recording is heavily clipped; lower the recording volume');
  return { samples, rate };
}

export function encodeWav(r: Reference): Uint8Array {
  const n = r.samples.length;
  const out = new Uint8Array(44 + n * 2);
  const v = new DataView(out.buffer);
  const put = (at: number, s: string) => { for (let i = 0; i < 4; i++) out[at + i] = s.charCodeAt(i); };
  put(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); put(8, 'WAVE'); put(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, r.rate, true); v.setUint32(28, r.rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  put(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, r.samples[i])) * 32767), true);
  return out;
}

/** Linear resampling, enough for a voice prompt. */
export function resample(r: Reference, rate: number): Float32Array {
  if (r.rate === rate) return r.samples.slice();
  const count = Math.round(r.samples.length * rate / r.rate);
  const out = new Float32Array(count);
  const last = r.samples.length - 1;
  for (let i = 0; i < count; i++) {
    const at = i * r.rate / rate;
    const a = Math.min(Math.max(0, Math.floor(at)), last);
    const b = Math.min(a + 1, last);
    out[i] = r.samples[a] + (r.samples[b] - r.samples[a]) * (at - a);
  }
  return out;
}

function frameLevels(samples: Float32Array, frame: number): { level: Float64Array; clipSum: Int32Array } {
  const frames = Math.floor(samples.length / frame);
  const level = new Float64Array(frames);
  const clipSum = new Int32Array(frames + 1);
  for (let f = 0; f < frames; f++) {
    let energy = 0, clipped = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) { const v = samples[i]; energy += v * v; if (Math.abs(v) >= 0.995) clipped++; }
    level[f] = Math.sqrt(energy / frame);
    clipSum[f + 1] = clipSum[f] + clipped;
  }
  return { level, clipSum };
}

/**
 * Where the clearest `windowSeconds` of a long recording start, as a sample index: the window with the most speech, the
 * speech furthest above the background heard around it, a steady level and no clipping, nudged to begin and end in a pause.
 */
export function bestWindowStart(samples: Float32Array, rate: number, windowSeconds: number): number {
  const window = windowSeconds * rate;
  if (rate <= 0 || windowSeconds <= 0 || samples.length <= window) return 0;
  const frame = Math.max(1, Math.floor(rate / 50));
  const { level, clipSum } = frameLevels(samples, frame);
  const frames = level.length;
  const windowFrames = Math.max(1, Math.floor(window / frame));
  if (frames <= windowFrames) return 0;
  const lastStart = frames - windowFrames;
  const context = 50;
  const score = (start: number): number => {
    const end = start + windowFrames;
    const around = Array.from(level.subarray(Math.max(0, start - context), Math.min(frames, end + context))).sort((a, b) => a - b);
    const lowest = Math.max(1, Math.floor(around.length * 0.15));
    let noise = 0;
    for (let i = 0; i < lowest; i++) noise += around[i];
    noise = Math.max(1e-5, noise / lowest);
    const peak = around[Math.min(around.length - 1, Math.floor(around.length * 0.95))];
    const threshold = Math.max(0.006, Math.min(noise * 3, peak * 0.5));
    let speech = 0, sum = 0, sq = 0;
    for (let f = start; f < end; f++) if (level[f] >= threshold) { speech++; sum += level[f]; sq += level[f] * level[f]; }
    if (!speech) return -1;
    const mean = sum / speech;
    const variance = Math.max(0, sq / speech - mean * mean);
    const snr = Math.min(40, Math.max(0, 20 * Math.log10(Math.max(mean, 1e-6) / noise))) / 40;
    const ratio = Math.min(speech / windowFrames, 0.95) / 0.95;
    const steady = 1 - Math.min(1, Math.sqrt(variance) / mean);
    const clipFraction = (clipSum[end] - clipSum[start]) / (windowFrames * frame);
    return 0.5 * ratio + 0.4 * snr + 0.1 * steady - clipFraction * 10;
  };
  const hop = 5;
  let best = 0, bestScore = -Infinity;
  for (let s = 0; s <= lastStart; s += hop) { const sc = score(s); if (sc > bestScore + 1e-9) { bestScore = sc; best = s; } }
  const coarse = best;
  for (let s = Math.max(0, coarse - hop); s <= Math.min(lastStart, coarse + hop); s++) { const sc = score(s); if (sc > bestScore + 1e-9) { bestScore = sc; best = s; } }
  let chosen = best;
  let cleanest = level[best] + level[best + windowFrames - 1];
  for (let s = Math.max(0, best - 25); s <= Math.min(lastStart, best + 25); s++) {
    if (score(s) < bestScore - 0.02) continue;
    const edges = level[s] + level[s + windowFrames - 1];
    if (edges < cleanest - 1e-9) { cleanest = edges; chosen = s; }
  }
  return Math.min(chosen * frame, samples.length - window);
}

/** The clearest REFERENCE_SECONDS of a decoded recording, as a checked sample. */
export function clearestPart(r: Reference): Reference {
  const start = bestWindowStart(r.samples, r.rate, REFERENCE_SECONDS);
  const end = Math.min(r.samples.length, start + REFERENCE_SECONDS * r.rate);
  return decodeWav(encodeWav({ samples: r.samples.subarray(start, end), rate: r.rate }));
}
