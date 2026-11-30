/**
 * Turns "what the recording is like" plus "what it should be like" into a list of editing steps, each with the reason it is there, and
 * runs the ones that are switched on. Nothing here talks to the AI: the plan is the same for the same numbers. The result is always a new
 * recording (the original is never changed), and the report compares the measurements before and after.
 */
import { compress, deEss, fade, focusVoice, limitPeaks, matchLoudness, reduceNoise, removeHum, removeRumble, shortenPauses } from './dsp';
import { analyze, type Analysis } from './measure';
import type { Audio } from './wav';
import type { TargetSpec } from './spec';

export type StepId = 'rumble' | 'hum' | 'noise' | 'focus' | 'deess' | 'pauses' | 'compress' | 'loudness' | 'limit' | 'fade';
export interface Step { id: StepId; label: string; reason: string; on: boolean }
interface Ctx { rate: number; spec: TargetSpec; a: Analysis; cancelled?: () => boolean; note: (text: string) => void }
interface Def { label: string; wanted: (a: Analysis, s: TargetSpec) => boolean; why: (a: Analysis, s: TargetSpec) => string; run: (x: Float32Array, c: Ctx) => Float32Array }

const DEFS: Record<StepId, Def> = {
  rumble: { label: 'Cut low rumble', wanted: (_a, s) => s.highPassHz > 0, why: (_a, s) => `Sound below ${Math.round(s.highPassHz)} Hz is wind, handling and traffic, not voice.`, run: (x, c) => removeRumble(x, c.rate, c.spec.highPassHz) },
  hum: { label: 'Remove mains hum', wanted: (a) => a.humHz !== null, why: (a) => `There is a steady ${a.humHz} Hz tone from electrical equipment.`, run: (x, c) => (c.a.humHz ? removeHum(x, c.rate, c.a.humHz) : x) },
  noise: { label: 'Reduce background noise', wanted: (a, s) => s.noiseReduction > 0 && a.snrDb < 40, why: (a) => `Background noise is about ${Math.round(a.noiseFloorDb)} dB and the voice is ${Math.round(a.snrDb)} dB above it.`, run: (x, c) => reduceNoise(x, c.rate, { strength: c.spec.noiseReduction, cancelled: c.cancelled }) },
  focus: { label: 'Focus on the voice', wanted: (_a, s) => s.voiceFocus, why: () => 'Keeps the range a voice lives in and turns down the gaps between words (it filters by pitch and timing; it does not separate voices).', run: (x, c) => focusVoice(x, c.rate, 18) },
  deess: { label: 'Soften harsh "s" sounds', wanted: (_a, s) => s.deEss > 0.05, why: () => 'Sharp "s" sounds tire the ear on headphones.', run: (x, c) => deEss(x, c.rate, c.spec.deEss) },
  pauses: { label: 'Shorten long pauses and trim the ends', wanted: (a, s) => s.maxPauseSec !== null ? a.longestPauseSec > s.maxPauseSec || s.trimSilenceEnds : s.trimSilenceEnds, why: (a, s) => (s.maxPauseSec === null ? 'Long silence at the start and end is removed; pauses inside are kept.' : `The longest pause is ${a.longestPauseSec.toFixed(1)} s; pauses are shortened to ${s.maxPauseSec.toFixed(1)} s.`),
    run: (x, c) => { const r = shortenPauses(x, c.rate, { maxPauseSec: c.spec.maxPauseSec ?? 1e6, trimEnds: c.spec.trimSilenceEnds }); if (r.removedSec > 0.05) c.note(`Removed ${r.removedSec.toFixed(1)} s of silence.`); return r.samples; } },
  compress: { label: 'Even out the volume', wanted: (_a, s) => s.compression !== null, why: (a) => `Loud and quiet parts are brought closer so nothing needs the volume knob${a.peakDb > -3 ? ' (and the peaks are close to the limit)' : ''}.`, run: (x, c) => (c.spec.compression ? compress(x, c.rate, c.spec.compression) : x) },
  loudness: { label: 'Match the loudness target', wanted: () => true, why: (a, s) => `The recording is ${a.loudnessLufs === null ? 'unmeasurable' : `${a.loudnessLufs.toFixed(1)} LUFS`}; the target is ${s.loudnessLufs} LUFS.`, run: (x, c) => matchLoudness(x, c.rate, c.spec.loudnessLufs).samples },
  limit: { label: 'Stop peaks from clipping', wanted: () => true, why: (_a, s) => `No peak goes above ${s.peakCeilingDb} dB.`, run: (x, c) => limitPeaks(x, c.rate, c.spec.peakCeilingDb) },
  fade: { label: 'Fade in and out', wanted: (_a, s) => s.fadeMs > 0, why: () => 'Soft starts and ends, so nothing begins or stops with a click.', run: (x, c) => fade(x, c.rate, { in: c.spec.fadeMs, out: c.spec.fadeMs }) },
};
const ORDER: StepId[] = ['rumble', 'hum', 'noise', 'focus', 'deess', 'pauses', 'compress', 'loudness', 'limit', 'fade'];

/** Every step in order, with whether it is on and why. The person can switch any of them. */
export const planSteps = (a: Analysis, spec: TargetSpec): Step[] => ORDER.map((id) => ({ id, label: DEFS[id].label, on: DEFS[id].wanted(a, spec), reason: spec.reasons[stepKey(id)] ?? DEFS[id].why(a, spec) }));
const stepKey = (id: StepId): string => ({ rumble: 'highPassHz', hum: 'hum', noise: 'noiseReduction', focus: 'voiceFocus', deess: 'deEss', pauses: 'maxPauseSec', compress: 'compression', loudness: 'loudnessLufs', limit: 'peakCeilingDb', fade: 'fadeMs' })[id];

export interface Report { before: Analysis; after: Analysis; steps: string[]; notes: string[] }

/** Runs the chosen steps in order (the screen is given a moment to update between steps; a single step cannot be interrupted). `progress` gets the step label and a 0 to 1 fraction; `cancelled` is checked during the slow steps. */
export async function runSteps(audio: Audio, o: { steps: StepId[]; spec: TargetSpec; progress?: (label: string, fraction: number) => void; cancelled?: () => boolean }): Promise<{ audio: Audio; report: Report }> {
  const before = analyze(audio.samples, audio.rate);
  const notes: string[] = [];
  const ctx: Ctx = { rate: audio.rate, spec: o.spec, a: before, cancelled: o.cancelled, note: (t) => notes.push(t) };
  const chosen = ORDER.filter((id) => o.steps.includes(id));
  let x = audio.samples;
  for (const [i, id] of chosen.entries()) {
    if (o.cancelled?.()) throw new Error('cancelled');
    o.progress?.(DEFS[id].label, i / chosen.length);
    await new Promise<void>((resolve) => setTimeout(resolve, 0)); // let the screen draw the progress before a long step blocks it
    x = DEFS[id].run(x, ctx);
  }
  // Peak limiting and fades change the level a little, so check the loudness once more and nudge it if it missed by over half a dB.
  if (chosen.includes('loudness')) {
    const a = analyze(x, audio.rate);
    if (a.loudnessLufs !== null && Math.abs(a.loudnessLufs - o.spec.loudnessLufs) > 0.5) {
      x = limitPeaks(matchLoudness(x, audio.rate, o.spec.loudnessLufs).samples, audio.rate, o.spec.peakCeilingDb);
      notes.push('The peak limit held the loudness back a little, so it was adjusted once more.');
    }
  }
  o.progress?.('Done', 1);
  const out: Audio = { rate: audio.rate, samples: x, mixedDown: audio.mixedDown };
  return { audio: out, report: { before, after: analyze(x, audio.rate), steps: chosen.map((id) => DEFS[id].label), notes } };
}
