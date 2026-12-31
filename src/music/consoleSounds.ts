/**
 * Sounds in the manner of old game consoles, made from scratch: no samples from any game or console. Each follows how that
 * generation made noise:
 * - 8-bit: thin pulse waves, a stepped triangle for the bass and drums made of on/off noise;
 * - 16-bit FM: one wave bending another, giving the metallic bass and bright leads;
 * - 16-bit echo: soft, coarse waves with a long echo;
 * - 64-bit bright: rounded brass and mallet tones with a little room.
 */
import type { MusicNote, MusicRole } from './types';

export type ConsoleSound = 'nes' | 'genesis' | 'snes' | 'n64';

export const CONSOLE_SOUNDS: Array<{ id: ConsoleSound; label: string; hint: string }> = [
  { id: 'nes', label: '8-bit (NES style)', hint: 'Pulse waves, stepped bass and noise drums' },
  { id: 'genesis', label: '16-bit FM (Genesis style)', hint: 'Metallic bass and bright leads' },
  { id: 'snes', label: '16-bit echo (SNES style)', hint: 'Soft voices with a long echo' },
  { id: 'n64', label: '64-bit bright (N64 style)', hint: 'Round brass and mallets' },
];

const TAU = 2 * Math.PI;
let active: ConsoleSound | null = null;
export const setConsoleSound = (sound: ConsoleSound | null): void => { active = sound; };
export const consoleSound = (): ConsoleSound | null => active;

/** The room of each console: how loud and how late the echo is, and how much the highs are kept (1 keeps them all). */
export const CONSOLE_ROOM: Record<ConsoleSound, { delay: number; gain: number; smoothing: number }> = {
  nes: { delay: 0.1, gain: 0, smoothing: 1 },
  genesis: { delay: 0.1, gain: 0.04, smoothing: 0.96 },
  snes: { delay: 0.19, gain: 0.34, smoothing: 0.6 },
  n64: { delay: 0.09, gain: 0.18, smoothing: 0.85 },
};

type Wave = (t: number, hz: number) => number;
type Part = 'melody' | 'pad' | 'bass';

const phase = (t: number, hz: number): number => (t * hz) % 1;
const pulse = (duty: number): Wave => (t, hz) => (phase(t, hz) < duty ? 1 : -1);
/** A triangle cut into sixteen steps, as an 8-bit sound chip makes it. */
const stepped: Wave = (t, hz) => Math.round((4 * Math.abs(phase(t, hz) - 0.5) - 1) * 7.5) / 7.5;
/** One operator bending another; `fall` is how fast the bend dies away, which is the "twang" at the start of a note. */
const fm = (ratio: number, depth: number, fall: number): Wave => (t, hz) => Math.sin(TAU * hz * t + depth * Math.exp(-t * fall) * Math.sin(TAU * hz * ratio * t));
const coarse = (wave: Wave, levels: number): Wave => (t, hz) => Math.round(wave(t, hz) * levels) / levels;
const harmonics = (amps: number[], vibrato = 0): Wave => (t, hz) => {
  const bend = vibrato * Math.sin(TAU * 5 * t) * Math.min(1, t * 3);
  return amps.reduce((sum, a, i) => sum + (hz * (i + 1) < 9000 ? a * Math.sin(TAU * hz * (i + 1) * t + bend * (i + 1)) : 0), 0);
};

const VOICES: Record<ConsoleSound, Record<Part, { wave: Wave; level: number; fall: number; attack: number }>> = {
  nes: {
    melody: { wave: pulse(0.25), level: 0.5, fall: 0.6, attack: 0.002 },
    pad: { wave: pulse(0.125), level: 0.32, fall: 0.3, attack: 0.002 },
    bass: { wave: stepped, level: 0.85, fall: 0, attack: 0.002 },
  },
  genesis: {
    melody: { wave: fm(2, 2.4, 3), level: 0.6, fall: 0.8, attack: 0.004 },
    pad: { wave: fm(1, 1.1, 0.5), level: 0.4, fall: 0.2, attack: 0.02 },
    bass: { wave: fm(1, 4.2, 9), level: 0.85, fall: 1.4, attack: 0.002 },
  },
  snes: {
    melody: { wave: coarse(harmonics([0.8, 0.3, 0.15], 0.25), 48), level: 0.62, fall: 0.5, attack: 0.02 },
    pad: { wave: coarse(harmonics([0.6, 0.35, 0.2, 0.1], 0.15), 48), level: 0.45, fall: 0.1, attack: 0.14 },
    bass: { wave: coarse(harmonics([0.9, 0.35]), 32), level: 0.8, fall: 1, attack: 0.008 },
  },
  n64: {
    melody: { wave: harmonics([0.7, 0.45, 0.28, 0.14, 0.07], 0.18), level: 0.55, fall: 0.6, attack: 0.025 },
    pad: { wave: harmonics([0.65, 0.2, 0.25, 0.05]), level: 0.45, fall: 0.15, attack: 0.1 },
    bass: { wave: fm(1, 0.9, 6), level: 0.85, fall: 1.8, attack: 0.004 },
  },
};

/** On/off noise held for a few samples: the longer the hold, the lower it sounds. The same every time. */
const chipNoise = (i: number, hold: number): number => ((Math.imul(Math.floor(i / hold) + 7, 1103515245) >>> 16) & 1 ? 1 : -1);

function drum(sound: ConsoleSound, note: MusicNote, at: { i: number; rate: number }): number {
  const { i, rate } = at;
  const t = i / rate;
  const kind = typeof note.voice === 'string' ? note.voice : note.pitch < 60 ? 'kick' : note.pitch < 86 ? 'snare' : 'hat';
  const soft = sound === 'snes' || sound === 'n64';
  if (kind === 'kick' || kind === 'tom') return Math.sin(TAU * (50 * t + 5 * (1 - Math.exp(-t * 26)))) * Math.exp(-t * 10);
  const noisy = chipNoise(i, kind === 'snare' || kind === 'clap' ? (soft ? 3 : 4) : 1);
  return noisy * (soft ? 0.45 : 0.6) * Math.exp(-t * (kind === 'snare' || kind === 'clap' ? 18 : kind === 'crash' ? 4 : 55));
}

const partOf = (role: MusicRole | undefined): Part => (role === 'pad' || role === 'bass' ? role : 'melody');

/** The samples of one note on the chosen console, or null when no console sound is chosen. */
export function consoleNote(note: MusicNote, format: { samples: number; rate: number }): Float32Array | null {
  if (!active) return null;
  const { samples, rate } = format;
  const out = new Float32Array(samples);
  if (note.role === 'perc') {
    for (let i = 0; i < samples; i++) out[i] = drum(active, note, { i, rate }) * note.gain;
    return out;
  }
  const voice = VOICES[active][partOf(note.role)];
  const hz = 440 * 2 ** ((note.pitch - 69) / 12);
  for (let i = 0; i < samples; i++) {
    const t = i / rate;
    const shape = Math.min(1, i / (rate * voice.attack), (samples - i) / (rate * 0.03));
    out[i] = voice.wave(t, hz) * voice.level * Math.exp(-t * voice.fall) * shape * note.gain;
  }
  return out;
}
