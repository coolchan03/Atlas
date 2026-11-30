import { compress, cutRanges, deEss, fade, focusVoice, limitPeaks, matchLoudness, reduceNoise, removeHum, removeRumble, rmsDb, shortenPauses } from '../../src/audio/dsp';
import { decodeWav, encodeWav } from '../../src/audio/wav';
import { analyze, describeAnalysis, fromDb, loudnessLufs, toDb } from '../../src/audio/measure';

const RATE = 16000;
let seed = 1;
const noise = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; }; // repeatable white noise
const sine = (hz: number, sec: number, amp: number): Float32Array => Float32Array.from({ length: Math.round(sec * RATE) }, (_v, i) => amp * Math.sin((2 * Math.PI * hz * i) / RATE));

/** Speech-like: words of voiced sound (a 140 Hz voice with harmonics) 0.5 s long, with pauses between, plus steady noise and optional hum. */
function speech(o: { words: number; pause: number; noiseDb?: number; humHz?: number; voiceAmp?: number }): { samples: Float32Array; wordRanges: Array<[number, number]> } {
  const wordSec = 0.5;
  const total = o.words * wordSec + (o.words + 1) * o.pause;
  const s = new Float32Array(Math.round(total * RATE));
  const wordRanges: Array<[number, number]> = [];
  for (let w = 0; w < o.words; w++) {
    const start = o.pause + w * (wordSec + o.pause);
    wordRanges.push([start, start + wordSec]);
    for (let i = Math.round(start * RATE); i < Math.round((start + wordSec) * RATE); i++) {
      const t = i / RATE;
      const env = Math.max(0, Math.sin((Math.PI * (t - start)) / wordSec)) ** 0.5;
      let v = 0;
      for (let h = 1; h <= 12; h++) v += Math.sin(2 * Math.PI * 140 * h * t) / h;
      s[i] = (o.voiceAmp ?? 0.3) * env * v * 0.5;
    }
  }
  const n = fromDb(o.noiseDb ?? -90);
  for (let i = 0; i < s.length; i++) s[i] += n * noise() + (o.humHz ? 0.01 * Math.sin((2 * Math.PI * o.humHz * i) / RATE) : 0);
  return { samples: s, wordRanges };
}
const slice = (s: Float32Array, a: number, b: number): Float32Array => s.slice(Math.round(a * RATE), Math.round(b * RATE));

describe('wav', () => {
  it('writes and reads back a file, and mixes stereo to mono', () => {
    const s = sine(440, 0.2, 0.5);
    const back = decodeWav(encodeWav({ rate: RATE, samples: s }))!;
    expect(back.rate).toBe(RATE);
    expect(back.samples).toHaveLength(s.length);
    expect(Math.abs(back.samples[100] - s[100])).toBeLessThan(0.0001);
    expect(decodeWav(new Uint8Array(10))).toBeNull();
    const stereo = new Uint8Array(44 + 8); stereo.set(encodeWav({ rate: RATE, samples: new Float32Array(2) }).slice(0, 44));
    const dv = new DataView(stereo.buffer); dv.setUint16(22, 2, true); dv.setUint32(40, 8, true); dv.setInt16(44, 16384, true); dv.setInt16(46, 0, true);
    expect(decodeWav(stereo)!.mixedDown).toBe(true);
    expect(decodeWav(stereo)!.samples[0]).toBeCloseTo(0.25, 3);
  });
});

describe('measuring', () => {
  it('reads peak and average level correctly', () => {
    const a = analyze(sine(1000, 2, 0.5), RATE);
    expect(a.peakDb).toBeCloseTo(-6.02, 1);
    expect(a.rmsDb).toBeCloseTo(-9.03, 1);
    expect(a.clippedSamples).toBe(0);
  });
  it('measures loudness in LUFS: twice the level is 6 dB louder, a full-scale tone is near -3, and silence is null', () => {
    const quiet = loudnessLufs(sine(1000, 3, 0.1), RATE)!;
    expect(loudnessLufs(sine(1000, 3, 0.2), RATE)! - quiet).toBeCloseTo(6.02, 1);
    expect(loudnessLufs(sine(1000, 3, 1), RATE)!).toBeGreaterThan(-4);
    expect(loudnessLufs(sine(1000, 3, 1), RATE)!).toBeLessThan(-2);
    expect(loudnessLufs(new Float32Array(RATE * 2), RATE)).toBeNull();
  });
  it('finds the noise floor, how far the voice stands above it, and the pauses', () => {
    const { samples } = speech({ words: 4, pause: 1, noiseDb: -50 });
    const a = analyze(samples, RATE);
    expect(a.noiseFloorDb).toBeGreaterThan(-58);
    expect(a.noiseFloorDb).toBeLessThan(-40);
    expect(a.snrDb).toBeGreaterThan(15);
    expect(a.longestPauseSec).toBeGreaterThan(0.8);
    expect(a.silenceShare).toBeGreaterThan(0.4);
  });
  it('finds mains hum and tells 50 from 60, and finds none when there is none; reports clipping', () => {
    expect(analyze(speech({ words: 3, pause: 0.6, noiseDb: -70, humHz: 50 }).samples, RATE).humHz).toBe(50);
    expect(analyze(speech({ words: 3, pause: 0.6, noiseDb: -70, humHz: 60 }).samples, RATE).humHz).toBe(60);
    expect(analyze(speech({ words: 3, pause: 0.6, noiseDb: -70 }).samples, RATE).humHz).toBeNull();
    const clipped = sine(300, 1, 1.5).map((x) => Math.max(-1, Math.min(1, x)));
    expect(analyze(clipped, RATE).clippedSamples).toBeGreaterThan(1000);
    expect(describeAnalysis(analyze(clipped, RATE))[0]).toMatch(/distorted/);
  });
  it('does not take a steady low voice (pitch at 100 or 120 Hz, with its own harmonics) for 50 or 60 Hz hum', () => {
    for (const f0 of [100, 120]) {
      const voice = Float32Array.from({ length: RATE * 5 }, (_v, i) => [1, 2, 3, 4].reduce((sum, h) => sum + (0.2 / h) * Math.sin((2 * Math.PI * f0 * h * i) / RATE), 0) + 0.002 * noise());
      expect(analyze(voice, RATE).humHz).toBeNull();
    }
  });
});

describe('cleaning', () => {
  it('removes hum but leaves a voice-range tone alone', () => {
    const mix = sine(50, 3, 0.1).map((x, i) => x + 0.2 * Math.sin((2 * Math.PI * 400 * i) / RATE));
    const out = removeHum(mix, RATE, 50);
    expect(rmsDb(slice(out, 1, 3)) - rmsDb(slice(mix, 1, 3))).toBeGreaterThan(-3.5); // the 400 Hz tone carries almost all the energy
    expect(analyze(out, RATE).humHz).toBeNull();
    expect(analyze(mix, RATE).humHz).toBe(50);
  });
  it('removes rumble below the chosen frequency', () => {
    const rumble = sine(30, 3, 0.3);
    expect(rmsDb(slice(removeRumble(rumble, RATE, 100), 1, 3))).toBeLessThan(rmsDb(rumble) - 25);
  });
  it('reduces steady background noise by a lot in the pauses while keeping the words', () => {
    const { samples, wordRanges } = speech({ words: 6, pause: 0.6, noiseDb: -38 });
    const out = reduceNoise(samples, RATE, { strength: 0.8 });
    const pause = (s: Float32Array): number => rmsDb(slice(s, wordRanges[2][1] + 0.1, wordRanges[3][0] - 0.1));
    const word = (s: Float32Array): number => rmsDb(slice(s, wordRanges[2][0] + 0.1, wordRanges[2][1] - 0.1));
    expect(pause(samples) - pause(out)).toBeGreaterThan(10); // the noise between words is much quieter
    expect(word(samples) - word(out)).toBeLessThan(3); // the words are hardly touched
    expect(out).toHaveLength(samples.length);
    expect(reduceNoise(samples, RATE, { strength: 0 })).toBe(samples);
  }, 30000);
  it('can be stopped', () => {
    const { samples } = speech({ words: 6, pause: 0.6, noiseDb: -40 });
    expect(() => reduceNoise(samples, RATE, { strength: 0.5, cancelled: () => true })).toThrow('cancelled');
  });
  it('voice focus turns the gaps down and keeps the words', () => {
    const { samples, wordRanges } = speech({ words: 5, pause: 0.7, noiseDb: -45 });
    const out = focusVoice(samples, RATE, 18);
    const gap = (s: Float32Array): number => rmsDb(slice(s, wordRanges[1][1] + 0.3, wordRanges[2][0] - 0.15));
    const word = (s: Float32Array): number => rmsDb(slice(s, wordRanges[1][0] + 0.1, wordRanges[1][1] - 0.1));
    expect(gap(samples) - gap(out)).toBeGreaterThan(12);
    expect(word(samples) - word(out)).toBeLessThan(2.5);
  });
  it('softens a harsh high band but leaves low sounds alone', () => {
    const mix = sine(200, 2, 0.2).map((x, i) => x + 0.25 * Math.sin((2 * Math.PI * 6500 * i) / RATE));
    const out = deEss(mix, RATE, 1);
    expect(rmsDb(out)).toBeLessThan(rmsDb(mix) - 0.5);
    const low = sine(200, 2, 0.2);
    expect(Math.abs(rmsDb(deEss(low, RATE, 1)) - rmsDb(low))).toBeLessThan(0.3);
  });
});

describe('levels', () => {
  it('matches a loudness target', () => {
    const { samples } = speech({ words: 6, pause: 0.5, noiseDb: -70, voiceAmp: 0.05 });
    const r = matchLoudness(samples, RATE, -16);
    expect(loudnessLufs(r.samples, RATE)!).toBeCloseTo(-16, 1);
    expect(r.gainDb).toBeGreaterThan(0);
    expect(matchLoudness(new Float32Array(RATE), RATE, -16).gainDb).toBe(0);
  });
  it('never lets a peak through the ceiling', () => {
    const loud = sine(300, 2, 0.4).map((x, i) => (i % 5000 < 40 ? x * 2.4 : x));
    const out = limitPeaks(loud, RATE, -1);
    expect(toDb(Math.max(...Array.from(out).map(Math.abs)))).toBeLessThanOrEqual(-0.99);
    expect(rmsDb(out)).toBeGreaterThan(rmsDb(loud) - 1.5); // the rest of the sound is not squashed
  });
  it('compression makes loud and quiet parts closer', () => {
    const uneven = new Float32Array(RATE * 4);
    uneven.set(sine(300, 2, 0.6), 0); uneven.set(sine(300, 2, 0.06), RATE * 2);
    const out = compress(uneven, RATE, { thresholdDb: -24, ratio: 3 });
    const gapBefore = rmsDb(slice(uneven, 0.5, 1.5)) - rmsDb(slice(uneven, 2.5, 3.5));
    const gapAfter = rmsDb(slice(out, 0.5, 1.5)) - rmsDb(slice(out, 2.5, 3.5));
    expect(gapAfter).toBeLessThan(gapBefore - 6);
  });
  it('fades the ends', () => {
    const out = fade(sine(300, 1, 0.5), RATE, { in: 100, out: 100 });
    expect(Math.abs(out[0])).toBe(0);
    expect(Math.abs(out[out.length - 1])).toBeLessThan(0.01);
    expect(Math.max(...Array.from(out.slice(RATE / 2 - 50, RATE / 2 + 50)).map(Math.abs))).toBeGreaterThan(0.4);
  });
});

describe('cutting', () => {
  it('removes ranges, joins smoothly, merges overlaps, and reports what was removed', () => {
    const s = sine(200, 4, 0.5);
    const { samples, removedSec } = cutRanges(s, RATE, { ranges: [{ start: 1, end: 1.5 }, { start: 1.4, end: 2 }, { start: 3.5, end: 9 }] });
    expect(removedSec).toBeCloseTo(1 + 0.5, 3);
    expect(samples.length).toBeCloseTo(2.5 * RATE, -1);
    let biggestJump = 0;
    for (let i = 1; i < samples.length; i++) biggestJump = Math.max(biggestJump, Math.abs(samples[i] - samples[i - 1]));
    expect(biggestJump).toBeLessThan(0.1); // a 200 Hz tone at 0.5 changes by at most about 0.04 per sample: no click at the joins
    expect(cutRanges(s, RATE, { ranges: [] }).samples).toBe(s);
  });
  it('shortens long pauses to the chosen length and keeps every word', () => {
    const { samples, wordRanges } = speech({ words: 3, pause: 3, noiseDb: -70 });
    const r = shortenPauses(samples, RATE, { maxPauseSec: 0.6, trimEnds: true });
    expect(r.removedSec).toBeGreaterThan(5);
    expect(r.samples.length / RATE).toBeLessThan(samples.length / RATE - 5);
    const kept = analyze(r.samples, RATE);
    expect(kept.longestPauseSec).toBeLessThan(1);
    expect(kept.speechSeconds).toBeGreaterThan(wordRanges.length * 0.4); // the words are all still there
  });
});
