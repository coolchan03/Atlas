/**
 * A chat reply goes before background work: a background model call that is writing is stopped, the reply starts at once, and the job asks again
 * after the reply instead of using the cut-off answer. Only the engine is faked.
 */
const state = { generating: false, stops: 0, loaded: false };
jest.mock('../../../src/services/llm', () => ({
  llmService: {
    isCurrentlyGenerating: () => state.generating,
    isModelLoaded: () => state.loaded,
    stopGeneration: jest.fn(async () => { state.stops += 1; state.generating = false; }),
    waitForIdle: jest.fn(async () => true),
  },
}));
jest.mock('../../../src/atlasTools/runtimePower', () => ({ holdScreenAwake: jest.fn(), releaseScreenAwake: jest.fn() }));

import { runBackgroundJob, yieldToChat } from '../../../src/services/llmJobQueue';
import { asChatTool, setChatProbe } from '../../../src/services/backgroundWork';

beforeEach(() => { state.generating = false; state.stops = 0; state.loaded = false; });
afterEach(() => { setChatProbe(() => false); });

it('does nothing when no background job is writing', async () => {
  expect(await yieldToChat()).toBe(false);
  state.generating = true; // a chat reply of its own: not a background job to stop
  expect(await yieldToChat()).toBe(false);
  expect(state.stops).toBe(0);
});

it('stops a writing job for a chat reply, discards its cut-off answer and runs it again afterwards', async () => {
  let calls = 0;
  let release: () => void = () => undefined;
  const firstStarted = new Promise<void>((resolve) => { release = resolve; });
  const job = jest.fn(async () => {
    calls += 1;
    if (calls === 1) {
      state.generating = true; release();
      await new Promise((r) => setTimeout(r, 30)); // still "writing" when the chat arrives
      return 'cut off';
    }
    return 'complete';
  });
  const result = runBackgroundJob(job);
  await firstStarted;
  expect(await yieldToChat()).toBe(true);
  expect(state.stops).toBe(1);
  await expect(result).resolves.toBe('complete');
  expect(job).toHaveBeenCalledTimes(2);
});

it('gives up after a few restarts, and says so, rather than returning a cut-off answer as if it were whole', async () => {
  let calls = 0;
  const job = jest.fn(async () => { calls += 1; state.generating = true; await new Promise((r) => setTimeout(r, 5)); await yieldToChat(); return `cut off ${calls}`; });
  await expect(runBackgroundJob(job)).rejects.toThrow(/needed for chat replies too often/);
  expect(job.mock.calls.length).toBe(4);
});

it('waits for the chat reply that stopped it for longer than the usual limit, rather than failing', async () => {
  let calls = 0;
  let started: () => void = () => undefined;
  const firstStarted = new Promise<void>((resolve) => { started = resolve; });
  const job = jest.fn(async () => {
    calls += 1;
    if (calls === 1) { state.generating = true; started(); await new Promise((r) => setTimeout(r, 20)); return 'cut off'; }
    return 'complete';
  });
  const result = runBackgroundJob(job, { maxWaitMs: 50 }); // a short usual limit
  await firstStarted;
  await yieldToChat();
  state.generating = true; // the chat reply that took its place is still being written
  setTimeout(() => { state.generating = false; }, 200); // it ends after the usual limit has passed
  await expect(result).resolves.toBe('complete');
});

describe('a model job started by a chat tool call (ask_specialist, work_in_steps)', () => {
  it('runs beside the waiting chat reply when the llama engine is loaded and idle', async () => {
    setChatProbe(() => true); // the chat reply is still being written and waits for the tool
    state.loaded = true;
    const job = jest.fn(async () => 'specialist answer');
    await expect(asChatTool(() => runBackgroundJob(job))).resolves.toBe('specialist answer');
    expect(job).toHaveBeenCalledTimes(1);
  });

  it('waits for another llama call that is writing, then runs while the chat reply still waits for the tool', async () => {
    setChatProbe(() => true);
    state.loaded = true;
    state.generating = true;
    const job = jest.fn(async () => 'specialist answer');
    const pending = asChatTool(() => runBackgroundJob(job, { maxWaitMs: 5000 }));
    setTimeout(() => { state.generating = false; }, 60);
    await expect(pending).resolves.toBe('specialist answer');
  });

  it('gives up at once, not after two minutes, when the reply is written by LiteRT (llama not loaded)', async () => {
    setChatProbe(() => true);
    state.loaded = false; // LiteRT holds the one model session and waits for this tool
    const job = jest.fn(async () => 'never');
    const started = Date.now();
    await expect(asChatTool(() => runBackgroundJob(job, { maxWaitMs: 120_000 }))).rejects.toThrow(/cannot run a second call/);
    expect(job).not.toHaveBeenCalled();
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('a plain background job (not from a chat tool) still waits for the chat reply', async () => {
    setChatProbe(() => true);
    state.loaded = true; // even with an idle llama model, a normal background job waits its turn
    const job = jest.fn(async () => 'never');
    await expect(runBackgroundJob(job, { maxWaitMs: 30 })).rejects.toThrow(/busy answering a chat/);
    expect(job).not.toHaveBeenCalled();
  });
});
