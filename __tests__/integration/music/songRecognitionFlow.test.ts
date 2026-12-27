/**
 * Integration flow: a verified offline catalog package is installed, the person opts in, a synthetic
 * clip matches locally, history survives a restart, stop releases the mic, and an unknown song fails
 * honestly. No audio leaves the device and no audio file is written.
 */
import { installCatalogPackage } from '../../../src/music/songRecognition/catalog';
import { loadSongHistory } from '../../../src/music/songRecognition/history';
import { SongRecognitionController } from '../../../src/music/songRecognition/session';
import type { MicCapture } from '../../../src/music/songRecognition/types';
import { MELODY_A, MELODY_UNKNOWN, buildTestCatalog, synthesizeMelody } from '../../utils/songAudio';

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

describe('offline song recognition end-to-end flow', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  it('imports a catalog package, matches offline, keeps history after restart and never fakes a miss', async () => {
    const packageText = JSON.stringify(buildTestCatalog());
    const installed = await installCatalogPackage(packageText);
    expect(installed.ok).toBe(true);

    const firstMic = fakeMicFactory();
    const first = new SongRecognitionController({ mic: firstMic.mic, limits: { maxListenMs: 1000 } });
    await first.init();
    expect(first.getSnapshot().status.state).toBe('disabled-by-user');
    expect(await first.setEnabled(true)).toBe(true);

    const pending = first.listenOnce();
    await flush();
    firstMic.emit(synthesizeMelody(MELODY_A));
    await jest.advanceTimersByTimeAsync(1000);
    await flush();
    const matched = await pending;
    expect(matched.phase).toBe('matched');
    expect(matched.lastResult).toMatchObject({ matched: true, songId: 'song-a', title: 'Song A', artist: 'Artist A' });
    expect(firstMic.stats.stop).toBe(1);
    expect(firstMic.stats.active).toBe(false);
    const saved = await loadSongHistory();
    expect(saved[0]).toMatchObject({ songId: 'song-a', catalogId: 'test-offline-catalog' });

    // Restart: a fresh controller loads the saved catalog, opt-in and history, then handles an unknown song.
    const secondMic = fakeMicFactory();
    const second = new SongRecognitionController({ mic: secondMic.mic, limits: { maxListenMs: 1000 } });
    await second.init();
    expect(second.getSnapshot().status.available).toBe(true);
    expect(second.getSnapshot().enabled).toBe(true);
    expect(second.getSnapshot().history).toHaveLength(1);
    const missPending = second.listenOnce();
    await flush();
    secondMic.emit(synthesizeMelody(MELODY_UNKNOWN));
    await jest.advanceTimersByTimeAsync(1000);
    await flush();
    const missed = await missPending;
    expect(missed.phase).toBe('no-match');
    expect(missed.lastResult?.matched).toBe(false);
    expect(missed.history).toHaveLength(1);
    expect(secondMic.stats.stop).toBe(1);

    // Stop on a live capture releases the mic and adds nothing to history.
    const livePending = second.listenOnce();
    await flush();
    secondMic.emit(synthesizeMelody(MELODY_A));
    const stopped = await second.stopListening();
    await livePending;
    expect(stopped.phase).toBe('idle');
    expect(secondMic.stats.stop).toBe(2);
    expect(secondMic.stats.active).toBe(false);
    expect(await loadSongHistory()).toHaveLength(1);
  });

  it('rejects a catalog package whose license forbids offline recognition', async () => {
    const manifest = JSON.parse(JSON.stringify(buildTestCatalog())) as { license: { allowsOfflineRecognition: boolean } };
    manifest.license.allowsOfflineRecognition = false;
    const installed = await installCatalogPackage(JSON.stringify(manifest));
    expect(installed.ok).toBe(false);
    expect(installed.errors.join(' ')).toMatch(/integrity|offline recognition/i);
  });
});
