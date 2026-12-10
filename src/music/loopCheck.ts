/**
 * Loop check for a generated tune. A tune is loop-ready when its ending sounds connected to its start: the opening note's pitch class
 * comes back near the end, the opening motif (the melody's shape in bar 1) returns in the last part of the tune, and the join from the
 * last melody note to the first is a step or less (0 to 2 semitones, octaves folded). A failing tune is marked not loop-ready; it is
 * not regenerated here.
 */
import type { MusicNote, MusicScore } from './types';

const mod12 = (n: number): number => ((n % 12) + 12) % 12;
const melodyOf = (s: MusicScore): MusicNote[] => s.notes
  .filter((n) => (n.role ?? 'melody') === 'melody')
  .sort((a, b) => a.beat - b.beat || a.pitch - b.pitch);

/** Steps between consecutive notes, as up (+1), down (-1) or same (0). */
const contour = (notes: MusicNote[]): string => notes.slice(1).map((n, i) => Math.sign(n.pitch - notes[i].pitch)).join('');

/** Semitone distance between two pitches, ignoring octave. */
const circularDistance = (a: number, b: number): number => {
  const d = mod12(a - b);
  return Math.min(d, 12 - d);
};

export interface LoopReport {
  loopReady: boolean;
  /** Plain reasons the tune failed, empty when it passed. */
  reasons: string[];
}

/** How many beats at the end of the tune count as "near the end". */
const ENDING_BEATS = 8;
/** Melody notes in the opening motif. */
const MOTIF_NOTES = 4;

export function checkLoop(score: MusicScore): LoopReport {
  const melody = melodyOf(score);
  const reasons: string[] = [];
  if (melody.length < MOTIF_NOTES + 1) {
    return { loopReady: false, reasons: ['There are too few melody notes to check a loop.'] };
  }

  const total = Math.max(...score.notes.map((n) => n.beat + n.length));
  const ending = score.notes.filter((n) => n.beat >= total - ENDING_BEATS);
  const opening = melody[0];

  // Opening key: the first note's pitch class must sound in the ending.
  const keyBack = ending.some((n) => mod12(n.pitch) === mod12(opening.pitch));
  if (!keyBack) reasons.push('The opening key does not come back near the end.');

  // Opening motif: the shape of the first few melody notes must appear in the last part of the melody.
  const motif = contour(melody.slice(0, MOTIF_NOTES));
  const tail = melody.filter((n) => n.beat >= total - ENDING_BEATS * 2);
  const motifBack = motif.length > 0 && contour(tail).includes(motif);
  if (!motifBack) reasons.push('The opening motif does not return near the end.');

  // Seam: the last melody note should step into the first note (a step or less, ignoring octave).
  const last = melody[melody.length - 1];
  if (circularDistance(last.pitch, opening.pitch) > 2) reasons.push('The ending does not join cleanly back to the start.');

  return { loopReady: reasons.length === 0, reasons };
}
