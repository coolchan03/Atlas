/** AG-014: runtime capability truth keeps platform support, install, permission, probe, ready-now, last success and degradation separate. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  RUNTIME_REQUIREMENTS, capabilityRuntimeFor, loadCapabilityHistory, readRuntimeFacts, recordCapabilitySuccess,
  runtimeCapabilities, runtimeFactsFor, runtimeTrackedOperations,
} from '../../../src/platform/runtimeTruth';

const HISTORY_PREFIX = 'atlas.capability.lastSuccess.v1';

beforeEach(async () => {
  await AsyncStorage.removeItem(`${HISTORY_PREFIX}.android`);
  await AsyncStorage.removeItem(`${HISTORY_PREFIX}.windows`);
});

describe('runtime capability truth (AG-014)', () => {
  it('never reports OCR ready on Windows from the platform name alone', () => {
    const unknown = capabilityRuntimeFor('ocr-engine', 'windows');
    expect(unknown.platformSupport).toBe('partial');
    expect(unknown.readyNow).toBe(false);
    expect(unknown.runtimeStatus).toBe('not-checked');
    expect(unknown.installed).toBeNull();
    expect(unknown.lastSuccessAt).toBeNull();

    const missing = capabilityRuntimeFor('ocr-engine', 'windows', { installed: false, probeAttempted: true, probeSucceeded: false });
    expect(missing.readyNow).toBe(false);
    expect(missing.runtimeStatus).toBe('needs-setup');
    expect(missing.runtimeReason).toMatch(/OCR/);

    const ready = capabilityRuntimeFor('ocr-engine', 'windows', { installed: true, probeAttempted: true, probeSucceeded: true });
    expect(ready.readyNow).toBe(true);
    expect(ready.runtimeStatus).toBe('ready');
    expect(ready.platformSupport).toBe('partial');
  });

  it('shows Android microphone permission denial separately from platform support and last success', () => {
    const denied = capabilityRuntimeFor('microphone', 'android', {
      permissionGranted: false,
      lastSuccessAt: '2026-12-20T09:00:00.000Z',
    });
    expect(denied.platformSupport).toBe('full');
    expect(denied.permissionGranted).toBe(false);
    expect(denied.readyNow).toBe(false);
    expect(denied.runtimeStatus).toBe('needs-permission');
    expect(denied.runtimeReason).toMatch(/microphone access/i);
    expect(denied.lastSuccessAt).toBe('2026-12-20T09:00:00.000Z');

    const unchecked = capabilityRuntimeFor('microphone', 'android');
    expect(unchecked.readyNow).toBe(false);
    expect(unchecked.runtimeStatus).toBe('not-checked');
    expect(unchecked.runtimeReason).toMatch(/Permission has not been checked/i);

    const granted = capabilityRuntimeFor('microphone', 'android', { permissionGranted: true });
    expect(granted.readyNow).toBe(true);
    expect(granted.runtimeStatus).toBe('ready');
  });

  it('keeps screen-control static platform support separate from permission and probe truth', () => {
    const android = capabilityRuntimeFor('screen-control', 'android', { installed: true, permissionGranted: true, probeSucceeded: true });
    expect(android.platformSupport).toBe('none');
    expect(android.readyNow).toBe(false);
    expect(android.runtimeStatus).toBe('unavailable');

    const windowsUnchecked = capabilityRuntimeFor('screen-control', 'windows', { installed: true });
    expect(windowsUnchecked.platformSupport).toBe('full');
    expect(windowsUnchecked.readyNow).toBe(false);
    expect(windowsUnchecked.runtimeStatus).toBe('not-checked');

    const windowsNoPermission = capabilityRuntimeFor('screen-control', 'windows', { installed: true, permissionGranted: false });
    expect(windowsNoPermission.readyNow).toBe(false);
    expect(windowsNoPermission.runtimeStatus).toBe('needs-permission');
    expect(windowsNoPermission.runtimeReason).toMatch(/Screen control|host grant/i);

    const windowsDegraded = capabilityRuntimeFor('screen-control', 'windows', {
      installed: true,
      permissionGranted: true,
      probeAttempted: true,
      probeSucceeded: true,
      degradedReason: 'The desktop host connection is slow.',
    });
    expect(windowsDegraded.readyNow).toBe(false);
    expect(windowsDegraded.runtimeStatus).toBe('degraded');
    expect(windowsDegraded.degraded).toBe(true);
    expect(windowsDegraded.degradedReason).toContain('slow');

    const windowsReady = capabilityRuntimeFor('screen-control', 'windows', { installed: true, permissionGranted: true, probeAttempted: true, probeSucceeded: true });
    expect(windowsReady.readyNow).toBe(true);
    expect(windowsReady.runtimeStatus).toBe('ready');
  });

  it('marks a failed probe as runtime degraded, not ready', () => {
    const failed = capabilityRuntimeFor('text-to-speech', 'android', { probeAttempted: true, probeSucceeded: false });
    expect(failed.readyNow).toBe(false);
    expect(failed.runtimeStatus).toBe('degraded');
    expect(failed.runtimeReason).toMatch(/test sentence|runtime check/i);
    const passed = capabilityRuntimeFor('text-to-speech', 'android', { probeAttempted: true, probeSucceeded: true });
    expect(passed.readyNow).toBe(true);
  });

  it('lists only supported runtime-dependent operations and keeps pure operations ready', () => {
    expect(runtimeTrackedOperations('android')).toEqual(expect.arrayContaining(['microphone', 'camera', 'ocr-engine']));
    expect(runtimeTrackedOperations('android')).not.toContain('screen-control');
    expect(runtimeTrackedOperations('windows')).toEqual(expect.arrayContaining(['ocr-engine', 'screen-control', 'shell']));
    expect(Object.keys(RUNTIME_REQUIREMENTS).length).toBeGreaterThan(8);
    const rows = runtimeCapabilities('windows', { 'ocr-engine': { installed: true, probeAttempted: true, probeSucceeded: true } });
    expect(rows.find((row) => row.operation === 'ocr-engine')?.readyNow).toBe(true);
    expect(rows.some((row) => row.operation === 'microphone' && row.readyNow)).toBe(false);
    expect(capabilityRuntimeFor('clipboard', 'android').readyNow).toBe(true);
    expect(capabilityRuntimeFor('clipboard', 'android').runtimeStatus).toBe('ready');
  });

  it('reads the Windows OCR probe from the host and does not treat the bridge presence as permission', () => {
    const host = (globalThis as { atlasHost?: unknown }).atlasHost;
    (globalThis as { atlasHost?: unknown }).atlasHost = {
      ocr: { available: false },
      shell: { run: () => undefined },
      db: { query: () => undefined },
      ext: () => undefined,
      api: { status: () => undefined },
    };
    try {
      const facts = runtimeFactsFor('windows');
      expect(facts['ocr-engine']).toMatchObject({ installed: false, probeAttempted: true, probeSucceeded: false });
      expect(facts.shell).toMatchObject({ installed: true, probeAttempted: true, probeSucceeded: true });
      expect(facts['screen-control']).toEqual({ installed: true });
      expect(capabilityRuntimeFor('ocr-engine', 'windows', facts['ocr-engine']).runtimeStatus).toBe('needs-setup');
      expect(capabilityRuntimeFor('screen-control', 'windows', facts['screen-control']).runtimeStatus).toBe('not-checked');
    } finally {
      if (host === undefined) delete (globalThis as { atlasHost?: unknown }).atlasHost;
      else (globalThis as { atlasHost?: unknown }).atlasHost = host;
    }
  });

  it('records and loads last successful execution per build without making a denied operation ready', async () => {
    await recordCapabilitySuccess('microphone', '2026-12-24T12:00:00.000Z', 'android');
    const history = await loadCapabilityHistory('android');
    expect(history.microphone).toBe('2026-12-24T12:00:00.000Z');
    expect(await loadCapabilityHistory('windows')).toEqual({});
    const androidFacts = await readRuntimeFacts('android');
    expect(androidFacts.microphone?.lastSuccessAt).toBe('2026-12-24T12:00:00.000Z');
    const windowsFacts = await readRuntimeFacts('windows');
    expect(windowsFacts.microphone).toBeUndefined();
    const denied = capabilityRuntimeFor('microphone', 'android', {
      permissionGranted: false,
      lastSuccessAt: history.microphone,
    });
    expect(denied.lastSuccessAt).toBe('2026-12-24T12:00:00.000Z');
    expect(denied.readyNow).toBe(false);
    expect(denied.runtimeStatus).toBe('needs-permission');
  });
});
