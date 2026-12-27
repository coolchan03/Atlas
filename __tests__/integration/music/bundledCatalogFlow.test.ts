/**
 * Integration flow with the bundled CC0 catalog and no installed package: the default loader finds the
 * bundled catalog, the person opts in, a real CC0 clip matches offline, an unrelated real clip does not
 * match, and the microphone is released after each window.
 */
import { SongRecognitionController } from '../../../src/music/songRecognition/session';
import type { MicCapture } from '../../../src/music/songRecognition/types';
import { CC0_CLIPS, readCc0Clip } from '../../utils/cc0Audio';

function fakeMicFactory(): { mic: MicCapture; emit: (pcm: Float32Array) => void; stats: { start: number; stop: number; active: boolean } } {
  let listener: ((pcm: Float32Array, sampleRate: number) => void) | null = null;
  const stats = { start: 0, stop: 0, active: false };
  const mic: MicCapture = {
    async requestPermission() { return 'granted'; },
    async start(onSamples) { stats.start += 1; stats.active = true; listener = onSamples; },
    async stop() { stats.stop += 1; stats.active = false; listener = null; },
    get active() { return stats.active; },
  };
  return { mic, emit: (pcm) => listener?.(pcm, 16000), stats };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

async function listenWithClip(controller: SongRecognitionController, mic: ReturnType<typeof fakeMicFactory>, pcm: Float32Array) {
  const pending = controller.listenOnce();
  await flush();
  mic.emit(pcm);
  await jest.advanceTimersByTimeAsync(1000);
  await flush();
  return pending;
}

describe('bundled CC0 song recognition end-to-end flow', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  it('uses the bundled catalog with no installed package, matches a real clip and rejects an unrelated clip', async () => {
    const fake = fakeMicFactory();
    const controller = new SongRecognitionController({ mic: fake.mic, limits: { maxListenMs: 1000, minSamples: 4000 } });
    await controller.init();
    const initial = controller.getSnapshot();
    expect(initial.status).toMatchObject({
      state: 'disabled-by-user', available: true, implemented: true,
      catalogId: 'atlas-cc0-catalog-v1', catalogVersion: '1.0.0', songs: 5,
    });
    expect(initial.status.licenseName).toMatch(/CC0 1\.0/);
    expect(controller.getSnapshot().enabled).toBe(false);
    expect(await controller.setEnabled(true)).toBe(true);

    const matched = await listenWithClip(controller, fake, readCc0Clip(CC0_CLIPS.musicBox6));
    expect(matched.phase).toBe('matched');
    expect(matched.lastResult).toMatchObject({ matched: true, songId: 'music-box-6', title: 'Music Box 6', artist: 'HoliznaCC0' });
    expect(matched.history[0]).toMatchObject({ songId: 'music-box-6', catalogId: 'atlas-cc0-catalog-v1', catalogVersion: '1.0.0' });
    expect(fake.stats).toMatchObject({ start: 1, stop: 1, active: false });

    const missed = await listenWithClip(controller, fake, readCc0Clip(CC0_CLIPS.unknownRiverSpirit));
    expect(missed.phase).toBe('no-match');
    expect(missed.lastResult).toMatchObject({ matched: false, reason: 'no-match' });
    expect(missed.history).toHaveLength(1);
    expect(fake.stats).toMatchObject({ start: 2, stop: 2, active: false });
  });
});
