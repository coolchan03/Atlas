/**
 * Opt-in offline recognition controller: no catalog means no microphone, permission and start failures
 * stay honest, stop really releases the mic, ambient listening is bounded and paused, and history is saved.
 */
import { installCatalogPackage, loadInstalledCatalog } from '../../../src/music/songRecognition/catalog';
import { loadSongHistory } from '../../../src/music/songRecognition/history';
import { saveRecognitionPreference } from '../../../src/music/songRecognition/preference';
import { SongRecognitionController } from '../../../src/music/songRecognition/session';
import type {
  CatalogManifest, MicCapture, MicPermission, RecognitionLimits, SongRecognitionSnapshot,
} from '../../../src/music/songRecognition/types';
import {
  MELODY_A, MELODY_UNKNOWN, buildTestCatalog, synthesizeMelody,
} from '../../utils/songAudio';

interface FakeMicState {
  permission: MicPermission;
  startError: Error | null;
  permissionCalls: number;
  startCalls: number;
  stopCalls: number;
  active: boolean;
  listener: ((pcm: Float32Array, sampleRate: number) => void) | null;
}

interface FakeMic extends MicCapture {
  state: FakeMicState;
  emit(pcm: Float32Array, sampleRate?: number): void;
}

function createFakeMic(): FakeMic {
  const state: FakeMicState = { permission: 'granted', startError: null, permissionCalls: 0, startCalls: 0, stopCalls: 0, active: false, listener: null };
  return {
    state,
    async requestPermission() { state.permissionCalls += 1; return state.permission; },
    async start(onSamples) {
      state.startCalls += 1;
      if (state.startError) throw state.startError;
      state.active = true;
      state.listener = onSamples;
    },
    async stop() { state.stopCalls += 1; state.active = false; state.listener = null; },
    emit(pcm, sampleRate = 16000) { state.listener?.(pcm, sampleRate); },
    get active() { return state.active; },
  };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

interface SetupOptions {
  catalog?: CatalogManifest | null;
  enabled?: boolean;
  mic?: Partial<FakeMicState>;
  limits?: Partial<RecognitionLimits>;
  /** Ignore the bundled catalog so the test can prove the no-catalog path. */
  noBundled?: boolean;
}

async function setup(options: SetupOptions = {}): Promise<{ controller: SongRecognitionController; mic: FakeMic }> {
  if (options.catalog) await installCatalogPackage(JSON.stringify(options.catalog));
  if (options.enabled) await saveRecognitionPreference(true);
  const mic = createFakeMic();
  if (options.mic) Object.assign(mic.state, options.mic);
  const controller = new SongRecognitionController({
    mic,
    ...(options.noBundled ? { loadCatalog: loadInstalledCatalog } : {}),
    limits: { maxListenMs: 1000, minSamples: 4000, ambientIntervalMs: 5000, ambientListenMs: 500, ...(options.limits ?? {}) },
  });
  await controller.init();
  return { controller, mic };
}

async function completeListen(
  controller: SongRecognitionController, mic: FakeMic, pcm: Float32Array, sampleRate = 16000,
): Promise<SongRecognitionSnapshot> {
  const pending = controller.listenOnce();
  await flush();
  mic.emit(pcm, sampleRate);
  await jest.advanceTimersByTimeAsync(1000);
  await flush();
  return pending;
}

describe('offline song recognition controller', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  it('stays unavailable with no catalog and never opens the microphone', async () => {
    const { controller, mic } = await setup({ noBundled: true });
    const snapshot = controller.getSnapshot();
    expect(snapshot.status.state).toBe('needs-catalog');
    expect(snapshot.status.available).toBe(false);
    expect(snapshot.status.implemented).toBe(false);
    expect(snapshot.status.label).toBe('Song recognition: catalog needed');
    expect(await controller.setEnabled(true)).toBe(false);
    const result = await controller.listenOnce();
    expect(mic.state.permissionCalls).toBe(0);
    expect(mic.state.startCalls).toBe(0);
    expect(result.phase).toBe('error');
    expect(result.message).toMatch(/catalog/);
    expect(result.history).toEqual([]);
  });

  it('needs the person to opt in even when a verified catalog is installed', async () => {
    const { controller, mic } = await setup({ catalog: buildTestCatalog() });
    const before = controller.getSnapshot();
    expect(before.status.available).toBe(true);
    expect(before.status.implemented).toBe(true);
    expect(before.status.state).toBe('disabled-by-user');
    expect(before.status.label).toBe('Song recognition: off');
    expect(before.enabled).toBe(false);
    const blocked = await controller.listenOnce();
    expect(blocked.phase).toBe('disabled');
    expect(blocked.message).toBe('Turn on song recognition first.');
    expect(mic.state.permissionCalls).toBe(0);
    expect(await controller.setEnabled(true)).toBe(true);
    const after = controller.getSnapshot();
    expect(after.enabled).toBe(true);
    expect(after.status.state).toBe('available');
    expect(after.status.label).toBe('Song recognition: ready');
    expect(after.status.catalogId).toBe('test-offline-catalog');
    expect(after.status.privacy).toEqual({ offlineOnly: true, uploadsAudio: false, cachesAudio: false });
  });

  it('matches a synthetic song locally, records history and releases the microphone', async () => {
    const catalog = buildTestCatalog();
    const { controller, mic } = await setup({ catalog, enabled: true });
    expect(controller.getSnapshot().enabled).toBe(true);
    const result = await completeListen(controller, mic, synthesizeMelody(MELODY_A));
    expect(result.phase).toBe('matched');
    expect(result.listening).toBe(false);
    expect(result.lastResult).toMatchObject({ matched: true, songId: 'song-a', title: 'Song A', artist: 'Artist A' });
    expect(result.message).toBe('Heard: Song A by Artist A.');
    expect(result.history).toHaveLength(1);
    expect(result.history[0]).toMatchObject({ songId: 'song-a', title: 'Song A', catalogId: 'test-offline-catalog', catalogVersion: '1.0.0' });
    expect(mic.state.startCalls).toBe(1);
    expect(mic.state.stopCalls).toBe(1);
    expect(mic.state.active).toBe(false);
    expect(await loadSongHistory()).toHaveLength(1);
  });

  it('matches audio that arrives at 48 kHz by resampling in the controller', async () => {
    const { controller, mic } = await setup({ catalog: buildTestCatalog(), enabled: true });
    const result = await completeListen(controller, mic, synthesizeMelody(MELODY_A, { sampleRate: 48000 }), 48000);
    expect(result.phase).toBe('matched');
    expect(result.lastResult?.songId).toBe('song-a');
  });

  it('reports no match for an unknown song and adds nothing to history', async () => {
    const { controller, mic } = await setup({ catalog: buildTestCatalog(), enabled: true });
    const result = await completeListen(controller, mic, synthesizeMelody(MELODY_UNKNOWN));
    expect(result.phase).toBe('no-match');
    expect(result.lastResult).toMatchObject({ matched: false, reason: 'no-match' });
    expect(result.message).toMatch(/No match found/);
    expect(result.history).toEqual([]);
    expect(mic.state.stopCalls).toBe(1);
    expect(mic.state.active).toBe(false);
  });

  it('reports a clip that is too short instead of guessing', async () => {
    const { controller, mic } = await setup({ catalog: buildTestCatalog(), enabled: true });
    const result = await completeListen(controller, mic, new Float32Array(100));
    expect(result.phase).toBe('no-match');
    expect(result.lastResult).toMatchObject({ matched: false, reason: 'too-short' });
    expect(result.message).toMatch(/too short/);
    expect(result.history).toEqual([]);
  });

  it('stops honestly when microphone permission is denied or unavailable', async () => {
    const denied = await setup({ catalog: buildTestCatalog(), enabled: true, mic: { permission: 'denied' } });
    const pending = denied.controller.listenOnce();
    await flush();
    const result = await pending;
    expect(result.phase).toBe('permission-denied');
    expect(result.message).toMatch(/permission was denied/i);
    expect(denied.mic.state.permissionCalls).toBe(1);
    expect(denied.mic.state.startCalls).toBe(0);
    expect(denied.mic.state.stopCalls).toBe(0);

    const unavailable = await setup({ catalog: buildTestCatalog(), enabled: true, mic: { permission: 'unavailable' } });
    const noMic = await unavailable.controller.listenOnce();
    expect(noMic.phase).toBe('error');
    expect(noMic.message).toMatch(/microphone is not available/);
    expect(unavailable.mic.state.startCalls).toBe(0);
  });

  it('reports a microphone start failure and cleans up the capture', async () => {
    const { controller, mic } = await setup({ catalog: buildTestCatalog(), enabled: true, mic: { startError: new Error('microphone busy') } });
    const pending = controller.listenOnce();
    await flush();
    const result = await pending;
    expect(result.phase).toBe('error');
    expect(result.message).toMatch(/Could not start the microphone/);
    expect(result.history).toEqual([]);
    expect(mic.state.startCalls).toBe(1);
    expect(mic.state.stopCalls).toBe(1);
    expect(mic.state.active).toBe(false);
  });

  it('stops capture when the person taps Stop and discards the partial clip', async () => {
    const { controller, mic } = await setup({ catalog: buildTestCatalog(), enabled: true });
    const pending = controller.listenOnce();
    await flush();
    expect(mic.state.startCalls).toBe(1);
    expect(mic.state.active).toBe(true);
    mic.emit(synthesizeMelody(MELODY_A));
    expect(controller.getSnapshot().phase).toBe('listening');
    expect(controller.getSnapshot().listening).toBe(true);
    const stopped = await controller.stopListening();
    const settled = await pending;
    expect(stopped.phase).toBe('idle');
    expect(stopped.message).toBe('Stopped listening.');
    expect(settled.listening).toBe(false);
    expect(settled.history).toEqual([]);
    expect(mic.state.stopCalls).toBe(1);
    expect(mic.state.active).toBe(false);
    await jest.advanceTimersByTimeAsync(5000);
    await flush();
    expect(mic.state.stopCalls).toBe(1);
    expect(controller.getSnapshot().history).toEqual([]);
  });

  it('turning recognition off during a listen stops the microphone and updates the status', async () => {
    const { controller, mic } = await setup({ catalog: buildTestCatalog(), enabled: true });
    const pending = controller.listenOnce();
    await flush();
    expect(mic.state.active).toBe(true);
    await controller.setEnabled(false);
    const settled = await pending;
    expect(mic.state.stopCalls).toBe(1);
    expect(mic.state.active).toBe(false);
    expect(settled.phase).toBe('disabled');
    expect(controller.getSnapshot().status.state).toBe('disabled-by-user');
    await jest.advanceTimersByTimeAsync(5000);
    expect(mic.state.startCalls).toBe(1);
  });

  it('persists the opt-in choice across controller restarts', async () => {
    const catalog = buildTestCatalog();
    const first = await setup({ catalog });
    await first.controller.setEnabled(true);
    const second = await setup({ catalog });
    expect(second.controller.getSnapshot().enabled).toBe(true);
    expect(second.controller.getSnapshot().status.state).toBe('available');
    await second.controller.setEnabled(false);
    const third = await setup({ catalog });
    expect(third.controller.getSnapshot().enabled).toBe(false);
    expect(third.controller.getSnapshot().status.state).toBe('disabled-by-user');
  });

  it('reloads a newly installed catalog and reads the saved preference', async () => {
    const { controller } = await setup({ noBundled: true });
    expect(controller.getSnapshot().status.available).toBe(false);
    await saveRecognitionPreference(true);
    await installCatalogPackage(JSON.stringify(buildTestCatalog()));
    await controller.reload();
    expect(controller.getSnapshot().status.available).toBe(true);
    expect(controller.getSnapshot().enabled).toBe(true);
  });

  it('runs quiet ambient listening with bounded windows, pauses at the battery cap and stops in the background', async () => {
    const { controller, mic } = await setup({
      catalog: buildTestCatalog(), enabled: true,
      limits: { maxListenMs: 500, ambientListenMs: 400, ambientIntervalMs: 5000, ambientMaxWindowsPerHour: 2, minSamples: 3000 },
    });
    expect(await controller.setAmbient(true)).toBe(true);
    await flush();
    expect(mic.state.startCalls).toBe(1);
    expect(controller.getSnapshot().ambient).toBe(true);
    mic.emit(synthesizeMelody(MELODY_A));
    await jest.advanceTimersByTimeAsync(400);
    await flush();
    expect(controller.getSnapshot().phase).toBe('matched');
    expect(controller.getSnapshot().history).toHaveLength(1);
    expect(mic.state.stopCalls).toBe(1);

    // The next window waits for the interval instead of listening continuously.
    await jest.advanceTimersByTimeAsync(4000);
    await flush();
    expect(mic.state.startCalls).toBe(1);
    await jest.advanceTimersByTimeAsync(1000);
    await flush();
    expect(mic.state.startCalls).toBe(2);
    mic.emit(synthesizeMelody(MELODY_UNKNOWN));
    await jest.advanceTimersByTimeAsync(400);
    await flush();
    expect(controller.getSnapshot().phase).toBe('no-match');
    expect(controller.getSnapshot().history).toHaveLength(1);

    // A third window inside the hour is refused to save battery.
    await jest.advanceTimersByTimeAsync(5000);
    await flush();
    expect(mic.state.startCalls).toBe(2);
    const capped = controller.getSnapshot();
    expect(capped.ambient).toBe(false);
    expect(capped.message).toMatch(/battery/);

    // Turn ambient back on and verify the background stops capture and timers.
    await controller.setAmbient(true);
    await flush();
    expect(mic.state.startCalls).toBe(3);
    await controller.onAppBackground();
    const background = controller.getSnapshot();
    expect(background.ambient).toBe(false);
    expect(background.listening).toBe(false);
    expect(mic.state.active).toBe(false);
    expect(mic.state.stopCalls).toBe(3);
    await jest.advanceTimersByTimeAsync(30000);
    await flush();
    expect(mic.state.startCalls).toBe(3);
  });

  it('stops an ambient capture when ambient listening is turned off', async () => {
    const { controller, mic } = await setup({ catalog: buildTestCatalog(), enabled: true });
    await controller.setAmbient(true);
    await flush();
    expect(mic.state.startCalls).toBe(1);
    await controller.setAmbient(false);
    expect(controller.getSnapshot().ambient).toBe(false);
    expect(mic.state.stopCalls).toBe(1);
    expect(mic.state.active).toBe(false);
    await jest.advanceTimersByTimeAsync(60000);
    await flush();
    expect(mic.state.startCalls).toBe(1);
  });

  it('stops capture and ambient listening when the screen closes', async () => {
    const { controller, mic } = await setup({ catalog: buildTestCatalog(), enabled: true });
    await controller.setAmbient(true);
    await flush();
    await controller.leaveScreen();
    expect(controller.getSnapshot().ambient).toBe(false);
    expect(mic.state.stopCalls).toBe(1);
    await jest.advanceTimersByTimeAsync(60000);
    await flush();
    expect(mic.state.startCalls).toBe(1);
  });

  it('clears saved history on request', async () => {
    const { controller, mic } = await setup({ catalog: buildTestCatalog(), enabled: true });
    await completeListen(controller, mic, synthesizeMelody(MELODY_A));
    expect(controller.getSnapshot().history).toHaveLength(1);
    await controller.clearHistory();
    expect(controller.getSnapshot().history).toEqual([]);
    expect(await loadSongHistory()).toEqual([]);
  });
});
