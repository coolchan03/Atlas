/**
 * A crash recorded in one build of Atlas must not stop a model from loading in the next build, and a crash while a
 * reply was written must never stop the model from loading at all.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import DeviceInfo from 'react-native-device-info';
import {
  recoverFromPreviousRun, enterStage, planLoad, isQuarantined, __resetLoadGuardForTests,
} from '../../../src/services/loadGuard';

const store: Record<string, string> = {};
const bare = { modelPath: '/m/Bonsai-8B-Q1_0.gguf', backend: 'cpu', mtp: false, vision: false };
const opts = { explicitBackend: false, cpuBackend: 'cpu' };
const info = DeviceInfo as unknown as { getVersion?: jest.Mock; getBuildNumber?: jest.Mock };

function runBuild(version: string, build: string): void {
  info.getVersion = jest.fn(() => version);
  info.getBuildNumber = jest.fn(() => build);
}
function relaunch(): void { __resetLoadGuardForTests(); }

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  (AsyncStorage.getItem as jest.Mock).mockImplementation(async (k: string) => store[k] ?? null);
  (AsyncStorage.setItem as jest.Mock).mockImplementation(async (k: string, v: string) => { store[k] = v; });
  __resetLoadGuardForTests();
});
afterEach(() => { delete info.getVersion; delete info.getBuildNumber; });

describe('loadGuard across app updates', () => {
  it('keeps a crash in force while the same build runs', async () => {
    runBuild('0.0.262 (build 568)', '568');
    await enterStage({ ...bare, stage: 'init' }); relaunch();
    expect(await recoverFromPreviousRun()).not.toBeNull();
    expect(planLoad(bare, opts).blocked).toBe(true);
  });

  it('gives every model a fresh try after an update', async () => {
    runBuild('0.0.262 (build 568)', '568');
    await enterStage({ ...bare, stage: 'init' }); relaunch();
    await recoverFromPreviousRun();
    expect(isQuarantined(bare)).toBe(true);
    relaunch();
    runBuild('0.0.266 (build 576)', '576');
    await recoverFromPreviousRun();
    expect(isQuarantined(bare)).toBe(false);
    expect(planLoad(bare, opts)).toMatchObject({ blocked: false, backend: 'cpu', notes: [] });
  });

  it('drops crash records saved before builds were tracked', async () => {
    store['@atlas/loadGuard.v1'] = JSON.stringify({
      inFlight: null, failures: [],
      crashes: { old: { ...bare, signature: 'old', stage: 'init', count: 3, lastAt: Date.now() } },
    });
    runBuild('0.0.266 (build 576)', '576');
    await recoverFromPreviousRun();
    expect(isQuarantined(bare)).toBe(false);
  });

  it('does not hold a crash that happened just before the update against the new build', async () => {
    runBuild('0.0.262 (build 568)', '568');
    await enterStage({ ...bare, stage: 'init' }); relaunch(); // died, then the update was installed
    runBuild('0.0.266 (build 576)', '576');
    expect(await recoverFromPreviousRun()).toBeNull();
    expect(isQuarantined(bare)).toBe(false);
  });
});

describe('a crash while writing a reply', () => {
  it('never refuses to load the model, even on the bare CPU', async () => {
    runBuild('0.0.266 (build 576)', '576');
    await enterStage({ ...bare, stage: 'reply' }); relaunch();
    await recoverFromPreviousRun();
    const plan = planLoad(bare, opts);
    expect(plan.blocked).toBe(false);
    expect(plan.backend).toBe('cpu');
    expect(plan.notes[0]).toMatch(/writing a reply/);
  });

  it('keeps an explicitly chosen accelerator and loads it lean', async () => {
    runBuild('0.0.266 (build 576)', '576');
    const gpu = { ...bare, modelPath: '/m/gemma-Q4_K_M.gguf', backend: 'opencl', cache: 'q8_0', flash: true };
    await enterStage({ ...gpu, stage: 'reply' }); relaunch();
    await recoverFromPreviousRun();
    const plan = planLoad(gpu, { explicitBackend: true, cpuBackend: 'cpu' });
    expect(plan).toMatchObject({ blocked: false, backend: 'opencl', mtp: false, vision: false });
  });
});
