/**
 * A crash while a reply is written is kept against the model and the cache and flash settings in use, and the next
 * load of that model steps those down before it gives up the accelerator. Other models keep their own settings.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  recoverFromPreviousRun, enterStage, leaveStage, noteReplyPrompt, planLoad, describeLoadHealth, __resetLoadGuardForTests,
} from '../../../src/services/loadGuard';
import { loadMemoryFor } from '../../../src/services/llmHelpers';

const KEY = '@atlas/loadGuard.v1';
const store: Record<string, string> = {};
const cfg = { modelPath: '/m/qwen.gguf', backend: 'cpu', mtp: false, vision: false, cache: 'q4_0', flash: true };
const opts = { explicitBackend: false, cpuBackend: 'cpu' };

/** Simulate a new process: memory is wiped, the saved copy stays. */
function relaunch(): void { __resetLoadGuardForTests(); }

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  (AsyncStorage.getItem as jest.Mock).mockImplementation(async (k: string) => store[k] ?? null);
  (AsyncStorage.setItem as jest.Mock).mockImplementation(async (k: string, v: string) => { store[k] = v; });
  __resetLoadGuardForTests();
});

describe('a crash while writing a reply', () => {
  it('is recorded against the model with the cache and flash settings in use', async () => {
    await enterStage({ ...cfg, stage: 'reply', contextLength: 8192 });
    relaunch(); // the process died here
    expect(await recoverFromPreviousRun()).toMatchObject({ stage: 'reply', cache: 'q4_0', flash: true, count: 1 });
    expect(describeLoadHealth().summary).toMatch(/writing a reply with q4_0 cache and flash attention on for qwen\.gguf/);
  });

  it('makes the next load of that model use an f16 cache with flash attention off', async () => {
    await enterStage({ ...cfg, stage: 'reply' }); relaunch(); await recoverFromPreviousRun();
    expect(planLoad(cfg, opts)).toMatchObject({ backend: 'cpu', cache: 'f16', flash: false, blocked: false });
    expect(planLoad(cfg, opts).notes[0]).toMatch(/f16 cache with flash attention off/);
  });

  it('leaves other models on their own settings', async () => {
    await enterStage({ ...cfg, stage: 'reply' }); relaunch(); await recoverFromPreviousRun();
    expect(planLoad({ ...cfg, modelPath: '/m/other.gguf' }, opts)).toMatchObject({ cache: 'q4_0', flash: true, notes: [] });
  });

  it('never refuses the load for reply crashes, even after the safe cache crashed as well', async () => {
    await enterStage({ ...cfg, stage: 'reply' }); relaunch(); await recoverFromPreviousRun();
    await enterStage({ ...cfg, cache: 'f16', flash: false, stage: 'reply' }); relaunch(); await recoverFromPreviousRun();
    expect(planLoad(cfg, opts)).toMatchObject({ blocked: false, cache: 'f16', flash: false });
  });

  it('a reply that ends in JS, success or error, is not a crash', async () => {
    await enterStage({ ...cfg, stage: 'reply' });
    await leaveStage();
    relaunch();
    expect(await recoverFromPreviousRun()).toBeNull();
  });
});

describe('crashes saved before the cache and flash settings were tracked', () => {
  it('still quarantine the same model after an update', async () => {
    const legacyKey = `${cfg.modelPath}|cpu|mtp:0|vision:0`;
    store[KEY] = JSON.stringify({ inFlight: null, failures: [], crashes: { [legacyKey]: { modelPath: cfg.modelPath, backend: 'cpu', mtp: false, vision: false, signature: legacyKey, stage: 'init', count: 1, lastAt: Date.now() } } });
    relaunch();
    await recoverFromPreviousRun();
    expect(planLoad(cfg, opts).notes.join(' ')).toMatch(/closed while starting the model/);
  });
});

describe('loadMemoryFor', () => {
  it('uses the safe cache when flash attention is off and no cache is chosen', () => {
    expect(loadMemoryFor('cpu', { flashAttn: false })).toEqual({ cache: 'f16', flash: false });
  });

  it('reports the quantized cache and flash attention a CPU load really uses', () => {
    expect(loadMemoryFor('cpu', { cacheType: 'q4_0', flashAttn: true })).toEqual({ cache: 'q4_0', flash: true });
  });

  it('reports f16 and no flash attention for a backend that forces them', () => {
    expect(loadMemoryFor('vulkan', { cacheType: 'q4_0', flashAttn: true })).toEqual({ cache: 'f16', flash: false });
  });
});

it('says how big the prompt was when the app died while reading a reply', async () => {
  noteReplyPrompt(91000, 2);
  await enterStage({ ...cfg, stage: 'reply' });
  relaunch(); // the process died here
  const crash = await recoverFromPreviousRun();
  expect(crash?.prompt).toEqual({ chars: 91000, messages: 2 });
  expect(describeLoadHealth().summary).toMatch(/prompt of 91000 characters in 2 messages/);
});
