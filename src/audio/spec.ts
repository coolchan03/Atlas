/**
 * What a good recording should sound like. The AI is asked, for the chosen purpose and the measured problems, to describe in plain words
 * what a proper recording sounds like and then to give numbers for it. Code checks every number against a safe range (so a wrong or wild
 * answer can never ruin the audio) and falls back to a tested preset for the purpose when the answer cannot be read. The AI decides the
 * target; the processing itself is plain signal code.
 */
import type { Analysis } from './measure';

export type Purpose = 'podcast' | 'meeting' | 'voicememo' | 'interview';
export const PURPOSES: Array<{ id: Purpose; label: string; hint: string }> = [
  { id: 'podcast', label: 'Podcast or video voice-over', hint: 'Close, even, warm speech that sounds good on headphones.' },
  { id: 'meeting', label: 'Lecture or meeting', hint: 'Clear speech from a room, easy to follow at a low volume.' },
  { id: 'voicememo', label: 'Voice memo or phone call', hint: 'Plain, clear and not too loud; keep it natural.' },
  { id: 'interview', label: 'Interview', hint: 'Two voices at an even level, with little room noise.' },
];

export interface TargetSpec {
  purpose: Purpose;
  loudnessLufs: number; peakCeilingDb: number; noiseReduction: number; highPassHz: number; voiceFocus: boolean;
  compression: { ratio: number; thresholdDb: number } | null; deEss: number; maxPauseSec: number | null; trimSilenceEnds: boolean; fadeMs: number;
  /** Why each choice was made, by name of the setting. */
  reasons: Record<string, string>;
}

const PRESETS: Record<Purpose, Omit<TargetSpec, 'purpose' | 'reasons'>> = {
  podcast: { loudnessLufs: -16, peakCeilingDb: -1.5, noiseReduction: 0.6, highPassHz: 80, voiceFocus: false, compression: { ratio: 3, thresholdDb: -22 }, deEss: 0.5, maxPauseSec: 1.2, trimSilenceEnds: true, fadeMs: 150 },
  meeting: { loudnessLufs: -18, peakCeilingDb: -1.5, noiseReduction: 0.7, highPassHz: 100, voiceFocus: true, compression: { ratio: 2.5, thresholdDb: -24 }, deEss: 0.2, maxPauseSec: null, trimSilenceEnds: true, fadeMs: 100 },
  voicememo: { loudnessLufs: -19, peakCeilingDb: -2, noiseReduction: 0.5, highPassHz: 90, voiceFocus: false, compression: { ratio: 2, thresholdDb: -24 }, deEss: 0, maxPauseSec: null, trimSilenceEnds: true, fadeMs: 80 },
  interview: { loudnessLufs: -17, peakCeilingDb: -1.5, noiseReduction: 0.6, highPassHz: 90, voiceFocus: false, compression: { ratio: 3, thresholdDb: -24 }, deEss: 0.3, maxPauseSec: 2, trimSilenceEnds: true, fadeMs: 120 },
};

const clamp = (x: unknown, [lo, hi]: [number, number], fallback: number): number => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fallback);
const asBool = (x: unknown, fallback: boolean): boolean => (typeof x === 'boolean' ? x : fallback);

export const presetFor = (purpose: Purpose): TargetSpec => ({ purpose, ...PRESETS[purpose], reasons: {} });

/** Takes whatever the AI gave and returns a spec inside safe limits; anything missing or wild is replaced by the purpose's preset value. */
export function clampSpec(purpose: Purpose, raw: unknown): TargetSpec {
  const base = presetFor(purpose);
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const comp = r.compression;
  const compression = comp === null || comp === false ? null : comp && typeof comp === 'object' ? { ratio: clamp(comp.ratio, [1, 4], base.compression?.ratio ?? 2), thresholdDb: clamp(comp.thresholdDb, [-30, -10], base.compression?.thresholdDb ?? -24) } : base.compression;
  const pause = r.maxPauseSec === null ? null : typeof r.maxPauseSec === 'number' ? clamp(r.maxPauseSec, [0.4, 5], 1.2) : base.maxPauseSec;
  const reasons: Record<string, string> = {};
  if (r.reasons && typeof r.reasons === 'object') for (const [k, v] of Object.entries(r.reasons)) if (typeof v === 'string' && k.length < 30) reasons[k] = v.slice(0, 200);
  return {
    purpose, reasons, compression,
    loudnessLufs: clamp(r.loudnessLufs, [-24, -12], base.loudnessLufs), peakCeilingDb: clamp(r.peakCeilingDb, [-6, -0.5], base.peakCeilingDb),
    noiseReduction: clamp(r.noiseReduction, [0, 1], base.noiseReduction), highPassHz: clamp(r.highPassHz, [0, 200], base.highPassHz),
    voiceFocus: asBool(r.voiceFocus, base.voiceFocus), deEss: clamp(r.deEss, [0, 1], base.deEss), maxPauseSec: pause,
    trimSilenceEnds: asBool(r.trimSilenceEnds, base.trimSilenceEnds), fadeMs: clamp(r.fadeMs, [0, 500], base.fadeMs),
  };
}

type Message = { role: 'system' | 'user'; content: string };

export function targetMessages(purpose: Purpose, problems: string[]): Message[] {
  const label = PURPOSES.find((p) => p.id === purpose)!.label;
  return [
    { role: 'system', content: 'You are a careful audio engineer. You help clean up a spoken recording. Answer in exactly the format asked.' },
    { role: 'user', content: [
      `A recording is for: ${label}.`,
      `What was measured in it:\n${problems.map((p) => `- ${p}`).join('\n')}`,
      'First write DESCRIPTION: two or three plain sentences on what a proper recording for this purpose sounds like (how loud, how clean, how even, how much silence).',
      'Then write TARGET: one line of JSON with these keys and nothing else: loudnessLufs (-24 to -12), peakCeilingDb (-6 to -0.5), noiseReduction (0 to 1), highPassHz (0 to 200), voiceFocus (true or false), compression ({"ratio": 1 to 4, "thresholdDb": -30 to -10} or null), deEss (0 to 1), maxPauseSec (0.4 to 5, or null to keep pauses), trimSilenceEnds (true or false), fadeMs (0 to 500), reasons (an object with one short sentence for each of the other keys).',
      'Choose values that fix the measured problems without over-processing. Do not use words outside the two parts.',
    ].join('\n\n') },
  ];
}

/** Reads the AI's answer. `fromAi` is false when nothing usable came back and the preset was used. */
export function parseTarget(purpose: Purpose, answer: string): { description: string; spec: TargetSpec; fromAi: boolean } {
  const text = answer.replace(/<think>[\s\S]*?<\/think>/g, '');
  const description = /DESCRIPTION:\s*([\s\S]*?)(?:\n\s*TARGET:|$)/i.exec(text)?.[1]?.trim().slice(0, 600) ?? '';
  const json = /TARGET:\s*(\{[\s\S]*\})/i.exec(text)?.[1] ?? /(\{[\s\S]*\})/.exec(text)?.[1];
  let raw: unknown;
  try { raw = json ? JSON.parse(json) : undefined; } catch { raw = undefined; }
  const spec = clampSpec(purpose, raw);
  return { description, spec, fromAi: raw !== undefined };
}

/** The measured problems in a form the AI can read: the plain sentences plus a few exact numbers. */
export const problemLines = (a: Analysis, sentences: string[]): string[] => {
  const loud = a.loudnessLufs === null ? 'unknown' : `${a.loudnessLufs.toFixed(1)} LUFS`;
  return [
    ...sentences,
    `Loudness ${loud}, loudest peak ${a.peakDb.toFixed(1)} dB, background noise ${a.noiseFloorDb.toFixed(0)} dB, voice ${a.snrDb.toFixed(0)} dB above it, longest pause ${a.longestPauseSec.toFixed(1)} s.`,
  ];
};
