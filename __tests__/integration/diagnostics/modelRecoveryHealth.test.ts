/** Integration: crash breadcrumb -> typed model health + compatibility, generation checkpoint recovery, diagnostics. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  __resetLoadGuardForTests, enterStage, recoverFromPreviousRun,
} from '../../../src/services/loadGuard';
import {
  MODEL_HEALTH_KEY, readModelHealth, resetModelHealthForTests,
} from '../../../src/services/modelHealth';
import {
  MODEL_COMPATIBILITY_KEY, readCompatibilityOutcomes, resetModelCompatibilityForTests,
} from '../../../src/services/modelCompatibility';
import {
  GENERATION_CHECKPOINT_KEY, clearGenerationCheckpoint, describeUnfinishedGeneration, noteGenerationToolStep,
  readGenerationCheckpoint, recoverUnfinishedGeneration, reloadGenerationCheckpointForTests,
  resetGenerationCheckpointForTests, saveGenerationCheckpoint,
} from '../../../src/services/generationCheckpoint';
import { decideDraftRecovery, resetDraftRetentionForTests, setDraftRetentionDays } from '../../../src/chats/draftRecovery';
import { formatDiagnostics } from '../../../src/atlasTools/diagnostics';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const MODEL = '/models/Qwen4-E3B-Q4_K_M.gguf';

beforeEach(async () => {
  await AsyncStorage.clear();
  __resetLoadGuardForTests();
  await resetModelHealthForTests();
  await resetModelCompatibilityForTests();
  await resetGenerationCheckpointForTests();
  resetDraftRetentionForTests();
});

afterEach(() => { __resetLoadGuardForTests(); });

it('records a recovered native crash as model health and a per-device compatibility outcome', async () => {
  await enterStage({ modelPath: MODEL, backend: 'opencl', mtp: false, vision: false, stage: 'reply', contextLength: 4096, gpuLayers: 20 });
  __resetLoadGuardForTests(); // the process died during the native reply step
  const crash = await recoverFromPreviousRun();
  expect(crash).toMatchObject({ stage: 'reply', backend: 'opencl' });
  await flush();

  const events = await readModelHealth();
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    stage: 'recovered-crash', errorCode: 'native_crash', model: 'Qwen4-E3B-Q4_K_M.gguf',
    backend: 'opencl', contextLength: 4096, gpuLayers: 20, family: 'qwen', quant: 'Q4_K_M',
  });
  expect(JSON.stringify(events[0])).not.toContain('/models/');

  const outcomes = await readCompatibilityOutcomes();
  expect(outcomes).toEqual([expect.objectContaining({ model: 'Qwen4-E3B-Q4_K_M.gguf', backend: 'opencl', result: 'crashed', reasonCode: 'crash:reply' })]);
  // Health data is diagnostic only: the model setting and crash configuration remain intact.
  expect(JSON.parse((await AsyncStorage.getItem(MODEL_HEALTH_KEY)) as string).events).toHaveLength(1);
  expect(JSON.parse((await AsyncStorage.getItem(MODEL_COMPATIBILITY_KEY)) as string).outcomes).toHaveLength(1);
});

it('recovers an unfinished turn left by a crash once, names the external tool, and offers no automatic repeat', async () => {
  await saveGenerationCheckpoint({ chatId: 'chat-9', model: 'Qwen4-E3B-Q4_K_M.gguf', backend: 'opencl', contextLength: 4096 });
  await noteGenerationToolStep({ chatId: 'chat-9', tool: 'run_shell' }); // only an external-action tool name, no arguments or chat text
  reloadGenerationCheckpointForTests(); // next launch: fresh module memory, same storage
  const stored = JSON.parse((await AsyncStorage.getItem(GENERATION_CHECKPOINT_KEY)) as string).checkpoint;
  expect(stored).toMatchObject({ chatId: 'chat-9', phase: 'tool', lastTool: { name: 'run_shell', external: true } });
  expect(JSON.stringify(stored)).not.toMatch(/command|output|message/);

  const cp = await recoverUnfinishedGeneration();
  expect(cp).toMatchObject({ chatId: 'chat-9' });
  const message = describeUnfinishedGeneration(cp!);
  expect(message).toMatch(/run_shell/);
  expect(message).toMatch(/may have run/);
  expect(message).toMatch(/nothing is repeated automatically/i);
  expect(message).toMatch(/change the model or context/);
  expect(await recoverUnfinishedGeneration()).toBeNull(); // shown once
  await clearGenerationCheckpoint('chat-9');
  expect(await readGenerationCheckpoint()).toBeNull();
});

it('keeps unsent drafts for the same chat across two days by default, with configurable retention', () => {
  const now = 10_000_000_000;
  const twoDaysAgo = now - 2 * 24 * 60 * 60 * 1000;
  expect(decideDraftRecovery({ chatId: 'chat-a', text: 'unsent words', savedAt: twoDaysAgo }, 'chat-a', now))
    .toEqual({ action: 'restore', text: 'unsent words' });
  expect(decideDraftRecovery({ chatId: 'chat-a', text: 'unsent words', savedAt: twoDaysAgo }, 'chat-b', now))
    .toEqual({ action: 'none' });
  setDraftRetentionDays(1);
  expect(decideDraftRecovery({ chatId: 'chat-a', text: 'unsent words', savedAt: twoDaysAgo }, 'chat-a', now))
    .toEqual({ action: 'discard', reason: 'expired' });
});

it('puts model health and per-device compatibility into the private diagnostics text, redacted', async () => {
  await saveGenerationCheckpoint({ chatId: 'chat-x' });
  await noteGenerationToolStep({ chatId: 'chat-x', tool: 'run_shell' });
  reloadGenerationCheckpointForTests();
  const cp = await recoverUnfinishedGeneration();
  expect(cp).not.toBeNull();
  await enterStage({ modelPath: MODEL, backend: 'opencl', mtp: false, vision: false, stage: 'init' });
  __resetLoadGuardForTests();
  await recoverFromPreviousRun();
  await flush();

  const { describeModelHealth } = require('../../../src/services/modelHealth');
  const { describeModelCompatibility } = require('../../../src/services/modelCompatibility');
  const text = formatDiagnostics({
    app: '0.0.606', device: { model: 'Test Device', os: 'Android 15', ramGB: 8, freeGB: 4, soc: 'test', cores: 8, fastThreads: 4 },
    gpus: [], settings: { backend: 'opencl', threads: 4, context: 4096, gpuLayers: 20, flashAttn: false, cache: 'f16', warmUp: false },
    model: null, running: null, speed: null, tuned: false, lastCall: null,
    modelHealth: await describeModelHealth(), modelCompatibility: await describeModelCompatibility(),
  });
  expect(text).toContain('Model health (this device only): 1 recorded issue');
  expect(text).toContain('native_crash during recovered-crash for Qwen4-E3B-Q4_K_M.gguf on opencl');
  expect(text).toContain('Model compatibility on this device only (not a universal recommendation)');
  expect(text).toContain('Qwen4-E3B-Q4_K_M.gguf on opencl: crashed (crash:init)');
  expect(text).not.toContain('/models/');
});
