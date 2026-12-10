/** A tune whose ending does not connect back to its start is marked not loop-ready. */
import { checkLoop } from '../../../src/music/loopCheck';
import type { MusicNote, MusicScore } from '../../../src/music/types';

const note = (pitch: number, beat: number, length = 1): MusicNote => ({ pitch, beat, length, gain: 0.5, role: 'melody' });

// Bar 1 motif C4 E4 G4 A4, a middle phrase, then the same motif returns to finish on C4.
const looping: MusicScore = {
  title: 'Loop', bpm: 90,
  notes: [
    note(60, 0), note(64, 1), note(67, 2), note(69, 3),
    note(72, 8), note(71, 9), note(69, 10), note(67, 11),
    note(64, 12), note(60, 13, 2),
  ],
};

describe('checkLoop', () => {
  it('marks a tune whose end does not match its start as not loop-ready', () => {
    const broken: MusicScore = {
      ...looping,
      notes: looping.notes.map((n) => (n.beat >= 12 ? { ...n, pitch: n.pitch + 6 } : n)),
    };
    expect(checkLoop(broken).loopReady).toBe(false);
    expect(checkLoop(looping).loopReady).toBe(true);
  });
});
