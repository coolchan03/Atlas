import { retryUntilLoops } from '../../../src/music/loopRetry';
import { checkLoop } from '../../../src/music/loopCheck';
import type { MusicScore } from '../../../src/music/types';

// A tune that loops: the opening note returns, the motif returns at the end, and the seam steps by one.
const looping: MusicScore = {
  title: 'loop', bpm: 90,
  notes: [60, 62, 64, 62, 60, 62, 64, 62, 60].map((pitch, i) => ({ pitch, beat: i * 2, length: 1.8, gain: 0.3, role: 'melody' as const })),
};
// A tune that does not loop: its ending has no note on the opening key, and it stops a fifth above where it started.
const broken: MusicScore = {
  title: 'broken', bpm: 90,
  notes: [60, 62, 64, 62, 66, 68, 70, 71, 67].map((pitch, i) => ({ pitch, beat: i * 2, length: 1.8, gain: 0.3, role: 'melody' as const })),
};

const queueReasons = (...scores: MusicScore[]) => scores.map((s) => checkLoop(s).reasons.length);

describe('retryUntilLoops', () => {
  it('returns the first version that passes the loop check', async () => {
    expect(checkLoop(looping).loopReady).toBe(true);
    const queue = [broken, looping, broken];
    const result = await retryUntilLoops(async () => queue.shift() as MusicScore, 3);
    expect(result.report.loopReady).toBe(true);
    expect(result.score).toBe(looping);
    expect(result.attempts).toBe(2);
  });

  it('gives back the attempt with the fewest reasons when none loop', async () => {
    const worse: MusicScore = { ...broken, notes: broken.notes.slice(0, 5) };
    const queue = [broken, worse, broken];
    const result = await retryUntilLoops(async () => queue.shift() as MusicScore, 3);
    expect(result.report.loopReady).toBe(false);
    expect(result.attempts).toBe(3);
    const fewest = Math.min(...queueReasons(broken, worse, broken));
    expect(result.report.reasons.length).toBe(fewest);
  });

  it('always makes at least one attempt', async () => {
    const result = await retryUntilLoops(async () => looping, 0);
    expect(result.attempts).toBe(1);
  });
});
