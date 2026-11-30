import { analyze, fromDb, loudnessLufs } from '../../src/audio/measure';
import { planSteps, runSteps } from '../../src/audio/pipeline';
import { clampSpec, parseTarget, presetFor, targetMessages } from '../../src/audio/spec';

const RATE = 16000;
let seed = 7;
const noise = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
/** A bad recording: quiet words, steady hiss, 50 Hz hum, rumble, and a long pause at the start and in the middle. */
function bad(): Float32Array {
  const s = new Float32Array(RATE * 12);
  for (let i = 0; i < s.length; i++) {
    const t = i / RATE;
    const word = (t > 2.5 && t < 4.5) || (t > 8 && t < 10.5);
    let v = 0;
    if (word) { const env = Math.max(0, Math.sin(Math.PI * ((t - 2.5) % 5.5) / 2)) ** 0.5; for (let h = 1; h <= 10; h++) v += Math.sin(2 * Math.PI * 150 * h * t) / h; v *= 0.05 * env; }
    s[i] = v + fromDb(-42) * noise() + 0.01 * Math.sin(2 * Math.PI * 50 * t) + 0.02 * Math.sin(2 * Math.PI * 25 * t);
  }
  return s;
}

describe('the target spec', () => {
  it('keeps every number inside a safe range and fills gaps from the preset', () => {
    const s = clampSpec('podcast', { loudnessLufs: -3, peakCeilingDb: 4, noiseReduction: 9, highPassHz: 'x', compression: { ratio: 50, thresholdDb: -90 }, maxPauseSec: 0.01, fadeMs: 99999, voiceFocus: 'yes' });
    expect(s.loudnessLufs).toBe(-12);
    expect(s.peakCeilingDb).toBe(-0.5);
    expect(s.noiseReduction).toBe(1);
    expect(s.highPassHz).toBe(presetFor('podcast').highPassHz);
    expect(s.compression).toEqual({ ratio: 4, thresholdDb: -30 });
    expect(s.maxPauseSec).toBe(0.4);
    expect(s.fadeMs).toBe(500);
    expect(s.voiceFocus).toBe(presetFor('podcast').voiceFocus);
    expect(clampSpec('meeting', { compression: null, maxPauseSec: null }).compression).toBeNull();
  });
  it('reads the AI answer (description and JSON, even with thinking text or extra words) and falls back to the preset when it cannot', () => {
    const good = parseTarget('meeting', '<think>hmm</think>DESCRIPTION: Clear and quiet. Easy to follow.\nTARGET: {"loudnessLufs": -20, "noiseReduction": 0.9, "reasons": {"noiseReduction": "The room is noisy."}}');
    expect(good.fromAi).toBe(true);
    expect(good.description).toBe('Clear and quiet. Easy to follow.');
    expect(good.spec.loudnessLufs).toBe(-20);
    expect(good.spec.noiseReduction).toBe(0.9);
    expect(good.spec.reasons.noiseReduction).toBe('The room is noisy.');
    const vague = parseTarget('meeting', 'I think it should be nicer.');
    expect(vague.fromAi).toBe(false);
    expect(vague.spec).toEqual(presetFor('meeting'));
    expect(parseTarget('meeting', 'TARGET: {broken').fromAi).toBe(false);
  });
  it('asks the AI for a description of a proper recording and for numbers, and tells it what was measured', () => {
    const m = targetMessages('podcast', ['There is hum.']);
    expect(m[1].content).toMatch(/DESCRIPTION/);
    expect(m[1].content).toMatch(/TARGET/);
    expect(m[1].content).toMatch(/There is hum/);
    expect(m[1].content).toMatch(/podcast/i);
  });
});

describe('the editing plan', () => {
  it('switches on what the measurements call for, with a reason for each step', () => {
    const a = analyze(bad(), RATE);
    const steps = planSteps(a, presetFor('podcast'));
    const on = (id: string): boolean => steps.find((s) => s.id === id)!.on;
    expect(on('hum')).toBe(true);
    expect(on('noise')).toBe(true);
    expect(on('pauses')).toBe(true);
    expect(steps.every((s) => s.reason.length > 10)).toBe(true);
    const clean = planSteps({ ...a, humHz: null, snrDb: 60 }, presetFor('podcast'));
    expect(clean.find((s) => s.id === 'hum')!.on).toBe(false);
    expect(clean.find((s) => s.id === 'noise')!.on).toBe(false);
  });
  it('turns a bad recording into one that meets the target: less noise, no hum, no long pause, the right loudness, no peak over the ceiling', async () => {
    const audio = { rate: RATE, samples: bad(), mixedDown: false };
    const spec = presetFor('podcast');
    const before = analyze(audio.samples, RATE);
    const seen: string[] = [];
    const { audio: out, report } = await runSteps(audio, { steps: planSteps(before, spec).filter((s) => s.on).map((s) => s.id), spec, progress: (l) => seen.push(l) });
    expect(report.after.humHz).toBeNull();
    expect(report.after.snrDb).toBeGreaterThan(report.before.snrDb + 6); // the voice stands further above the noise (the whole thing is also made louder, so the raw floor is not comparable)
    expect(report.after.longestPauseSec).toBeLessThan(report.before.longestPauseSec);
    expect(out.samples.length).toBeLessThan(audio.samples.length);
    expect(Math.abs(loudnessLufs(out.samples, RATE)! - spec.loudnessLufs)).toBeLessThan(1);
    expect(report.after.peakDb).toBeLessThanOrEqual(spec.peakCeilingDb + 0.05);
    expect(seen).toContain('Reduce background noise');
    expect(analyze(audio.samples, RATE).humHz).toBe(50); // the original is untouched
    expect(report.steps.length).toBeGreaterThan(5);
  }, 60000);
  it('can be cancelled between steps', async () => {
    const spec = presetFor('podcast');
    await expect(runSteps({ rate: RATE, samples: bad(), mixedDown: false }, { steps: ['rumble', 'noise'], spec, cancelled: () => true })).rejects.toThrow('cancelled');
  });
});

import { findFillers, fillerRanges, looksWordLevel } from '../../src/audio/fillers';
describe('filler words', () => {
  const w = (text: string, start: number): { text: string; start: number; end: number } => ({ text, start, end: start + 0.3 });
  const words = [w('So', 0), w('um,', 0.5), w('I', 1), w('I', 1.35), w('think', 1.7), w('you', 2.1), w('know', 2.4), w('it', 2.8), w('works.', 3.1), w('Uhhh', 3.6)];
  it('finds hesitations, stretched ones, repeats and filler phrases', () => {
    const found = findFillers(words, { language: 'en', phrases: true, repeats: true });
    expect(found.map((f) => `${f.kind}:${f.text}`)).toEqual(['hesitation:um,', 'repeat:I', 'phrase:you know', 'hesitation:Uhhh']);
    expect(findFillers(words, { language: 'en', phrases: false, repeats: false }).map((f) => f.text)).toEqual(['um,', 'Uhhh']);
    expect(findFillers([w('Euh', 0), w('bonjour', 1)], { language: 'fr', phrases: false, repeats: false })).toHaveLength(1);
  });
  it('never cuts into a neighbouring word', () => {
    const found = findFillers(words, { language: 'en', phrases: true, repeats: true });
    for (const r of fillerRanges(words, found)) {
      for (const keep of words.filter((x) => !found.some((f) => x.start >= f.start - 1e-6 && x.end <= f.end + 1e-6))) expect(r.end <= keep.start + 1e-6 || r.start >= keep.end - 1e-6).toBe(true);
    }
  });
  it('can tell word-by-word timing from whole sentences', () => {
    expect(looksWordLevel(words)).toBe(true);
    expect(looksWordLevel([{ text: 'This is a whole sentence here.', start: 0, end: 3 }, { text: 'And another long one follows it.', start: 3, end: 6 }, { text: 'Then a third sentence.', start: 6, end: 8 }])).toBe(false);
  });
});

describe('review regressions: filler lists', () => {
  it('never treat ordinary Portuguese or Spanish words as fillers', () => {
    const w = (text: string, i: number) => ({ text, start: i, end: i + 0.3 });
    expect(findFillers([w('Isso', 0), w('é', 1), w('este', 2), w('livro', 3)], { language: 'pt', phrases: false, repeats: false })).toEqual([]);
    expect(findFillers([w('Quiero', 0), w('este', 1), w('libro', 2)], { language: 'es', phrases: false, repeats: false })).toEqual([]);
  });
});

import { joinWordPieces } from '../../src/services/wordPieces';
describe('whisper word pieces', () => {
  it('joins a piece without a leading space onto the word before it, and leaves already-trimmed output alone', () => {
    expect(joinWordPieces([{ text: ' farm', t0: 0, t1: 10 }, { text: 'er', t0: 10, t1: 20 }, { text: ' um', t0: 30, t1: 40 }])).toEqual([{ text: ' farmer', t0: 0, t1: 20 }, { text: ' um', t0: 30, t1: 40 }]);
    const trimmed = [{ text: 'farm', t0: 0, t1: 10 }, { text: 'er', t0: 10, t1: 20 }];
    expect(joinWordPieces(trimmed)).toBe(trimmed);
  });
});
