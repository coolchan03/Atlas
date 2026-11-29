import { MUSIC_RATE, renderMusic } from '../../src/music/composition';
import type { MusicScore } from '../../src/music/types';

// A two-second tune: a kick on the first beat and a melody note on the third.
const score: MusicScore = { title: 'Loop', bpm: 120, notes: [
  { pitch: 36, beat: 0, length: 0.5, gain: 1, role: 'perc', voice: 'kick' },
  { pitch: 72, beat: 2, length: 2, gain: 0.8, role: 'melody' },
] };
const energy = (pcm: Int16Array, from: number, to: number) => { let e = 0; for (let i = from; i < to; i++) e += pcm[i] * pcm[i]; return e; };

describe('long tracks are arranged, short ones are not', () => {
  it('drops the drums on every fourth pass of a long track, and leaves a short track as written', () => {
    const loop = Math.round(2 * MUSIC_RATE);
    const kick = (pcm: Int16Array, pass: number) => energy(pcm, pass * loop, pass * loop + Math.round(0.25 * MUSIC_RATE));
    const long = renderMusic(score, { preset: 'band', seconds: 14 }); // seven passes
    expect(kick(long, 0)).toBeGreaterThan(0);
    expect(kick(long, 2)).toBeLessThan(kick(long, 0) * 0.05); // breakdown: no drums
    expect(kick(long, 3)).toBeGreaterThan(kick(long, 0) * 0.5); // back to the tune as written
    const short = renderMusic(score, { preset: 'band', seconds: 4 }); // two passes: not arranged
    expect(kick(short, 1)).toBeGreaterThan(kick(short, 0) * 0.5);
  });
});
