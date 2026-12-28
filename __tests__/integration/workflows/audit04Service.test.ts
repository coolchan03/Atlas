/**
 * Audit 04, 05 and 08 through the workflow service: stale approvals and answers are refused and the review reopened;
 * Stop works while a step is busy and late output is never saved; 13-step jobs resume from their saved cursor;
 * waiting jobs survive pruning, session-only jobs stay off disk, and invalid input or failed history keeps the draft.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

const mockAskModel = jest.fn();
const mockAskShaped = jest.fn();
jest.mock('../../../src/study/engine', () => ({
  askModel: (...args: unknown[]) => mockAskModel(...args),
  askShaped: (...args: unknown[]) => mockAskShaped(...args),
}));

const helper = (over: Record<string, unknown> & { id: string; steps: string }) => ({ title: over.id, summary: '', help: '', createdAt: 1, ...over });

function setup() {
  installNativeBoundary({ fs: true });
  const service = require('../../../src/workflows/service');
  const helpers = require('../../../src/workflows/customHelpers');
  return { ...service, ...helpers };
}

async function ready() {
  const ctx = setup();
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  await AsyncStorage.clear();
  ctx.useWorkflowRuns.setState({ runs: [], rules: {} });
  ctx.useCustomHelpers.setState({ helpers: [] });
  await ctx.useWorkflowRuns.persist.rehydrate().catch(() => undefined);
  mockAskModel.mockReset();
  mockAskShaped.mockReset();
  return ctx;
}

describe('audit 04: stale approvals and answers', () => {
  it('refuses a stale approval after the helper is edited and reopens the current review before completing', async () => {
    const ctx = await ready();
    const original = helper({ id: 'stale-approval', title: 'Stale approval', steps: '1. First.\n2. Second.' });
    ctx.useCustomHelpers.setState({ helpers: [original] });
    let calls = 0;
    mockAskModel.mockImplementation(async () => (++calls === 1 ? 'EARLY' : 'FINAL'));
    const run = await ctx.beginWorkflow('custom-stale-approval', 'input text').done;
    expect(run.status).toBe('waiting');
    expect(run.waiting?.summary).toBe('FINAL');

    // Editing the helper while approval is pending changes the definition revision and the review content.
    ctx.useCustomHelpers.getState().save({ ...original, keepDrafts: true });
    mockAskModel.mockClear();
    const reopened = await ctx.approveRun(run);
    expect(mockAskModel).not.toHaveBeenCalled();
    expect(reopened.status).toBe('waiting');
    expect(reopened.step).toBe(2);
    expect(reopened.waiting?.summary).toContain('EARLY');
    expect(reopened.waiting?.summary).toContain('FINAL');
    expect(reopened.notice).toMatch(/edited while it was waiting/);
    expect(reopened.log.join(' ')).toMatch(/review reopened/);

    const done = await ctx.approveRun(reopened);
    expect(done.status).toBe('done');
    expect(done.ctx.note).toContain('EARLY');
    expect(done.ctx.note).toContain('FINAL');
  });

  it('refuses stale answers to an ask step and reopens the questions instead of advancing', async () => {
    const ctx = await ready();
    const original = helper({ id: 'stale-answer', title: 'Stale answer', steps: 'ask: Mode? | Fast, Safe\nai: Write the result.' });
    ctx.useCustomHelpers.setState({ helpers: [original] });
    mockAskModel.mockResolvedValue('RESULT');
    const run = await ctx.beginWorkflow('custom-stale-answer', 'input text').done;
    expect(run.status).toBe('waiting');
    expect(run.waiting?.kind).toBe('ask');

    ctx.useCustomHelpers.getState().save({ ...original, steps: 'ask: Mode? | Fast, Safe\nai: Write a much more careful result.' });
    const reopened = await ctx.answerRun(run, { q: 'Fast' });
    expect(mockAskModel).not.toHaveBeenCalled();
    expect(reopened.status).toBe('waiting');
    expect(reopened.waiting?.kind).toBe('ask');
    expect(reopened.step).toBe(0);
    expect(reopened.notice).toMatch(/edited while it was waiting/);

    const advanced = await ctx.answerRun(reopened, { q: 'Fast' });
    expect(mockAskModel).toHaveBeenCalledTimes(1);
    expect(advanced.waiting?.kind).toBe('confirm');
  });
});

describe('audit 05: Stop is independent and late output is dropped', () => {
  it('stops while the model call is pending, ignores the late reply and leaves no note or later step', async () => {
    const ctx = await ready();
    ctx.useCustomHelpers.setState({ helpers: [helper({ id: 'stop-live', title: 'Stop live', steps: '1. First.\n2. Second.' })] });
    let askStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => { askStarted = resolve; });
    let release: (value: string) => void = (_value: string) => undefined;
    mockAskModel.mockImplementation(() => { askStarted(); return new Promise<string>((resolve) => { release = resolve; }); });
    let checkpointSeen: () => void = () => undefined;
    const checkpoint = new Promise<void>((resolve) => { checkpointSeen = resolve; });
    const { runId, done } = ctx.beginWorkflow('custom-stop-live', 'input text', {}, { onCheckpoint: () => checkpointSeen() });
    await checkpoint;
    await started;
    const running = ctx.useWorkflowRuns.getState().runs.find((r: { id: string }) => r.id === runId);
    expect(running.status).toBe('running');
    expect(running.generation).toBe(1);

    const stopped = await ctx.cancelRun(running);
    expect(stopped.status).toBe('cancelled');
    expect(stopped.generation).toBe(2);
    release('LATE-REPLY');
    const final = await done;
    const stored = ctx.useWorkflowRuns.getState().runs.find((r: { id: string }) => r.id === runId);
    expect(final.status).toBe('cancelled');
    expect(stored.status).toBe('cancelled');
    expect(stored.generation).toBe(2);
    expect(stored.ctx.outputs).toEqual([]);
    expect(stored.ctx.note).toBeUndefined();
    expect(stored.log.join(' ')).not.toMatch(/done/);
    expect(mockAskModel).toHaveBeenCalledTimes(1);
    expect(await ctx.resumeRun(stored)).toMatchObject({ status: 'cancelled' });
    expect(mockAskModel).toHaveBeenCalledTimes(1);
  });
});

describe('audit 02/08 through the service', () => {
  it('runs a 13-step helper in two saved batches and finishes with the final marker in the note', async () => {
    const ctx = await ready();
    const steps = Array.from({ length: 13 }, (_, i) => `${i + 1}. Do step ${i + 1}.`).join('\n');
    ctx.useCustomHelpers.setState({ helpers: [helper({ id: 'batched', title: 'Batched', steps })] });
    let calls = 0;
    mockAskModel.mockImplementation(async () => `RESULT-${++calls}`);
    const first = await ctx.beginWorkflow('custom-batched', 'input text').done;
    expect(first.status).toBe('running');
    expect(first.step).toBe(12);
    const stored = ctx.useWorkflowRuns.getState().runs.find((r: { id: string }) => r.id === first.id);
    expect(stored).toMatchObject({ step: 12, status: 'running' });
    expect(stored.ctx.outputs).toHaveLength(12);

    const continued = await ctx.resumeRun(stored);
    expect(continued.status).toBe('waiting');
    expect(continued.step).toBe(13);
    expect(continued.waiting?.summary).toBe('RESULT-13');
    const done = await ctx.approveRun(continued);
    expect(done.status).toBe('done');
    expect(done.ctx.note).toBe('# Batched\n\nRESULT-13\n');
    expect(mockAskModel).toHaveBeenCalledTimes(13);
  });

  it('keeps eleven waiting jobs before pruning finished ones and resumes the oldest', async () => {
    const ctx = await ready();
    ctx.useCustomHelpers.setState({ helpers: [helper({ id: 'waiter', title: 'Waiter', steps: 'ask: Ready? | Yes, No\nai: Do it.' })] });
    const ids: string[] = [];
    for (let i = 0; i < 11; i += 1) {
      const { runId, done } = ctx.beginWorkflow('custom-waiter', `job ${i}`);
      await done;
      ids.push(runId);
    }
    expect(ctx.useWorkflowRuns.getState().runs).toHaveLength(11);
    for (let i = 0; i < 12; i += 1) {
      ctx.useWorkflowRuns.getState().put({ id: `done-${i}`, workflowId: 'custom-finished', ctx: {}, step: 0, status: 'done', log: [], startedAt: i });
    }
    const runs = ctx.useWorkflowRuns.getState().runs;
    const waitingLeft = runs.filter((r: { id: string }) => ids.includes(r.id));
    expect(waitingLeft).toHaveLength(11);
    expect(runs.filter((r: { status: string; id: string }) => r.status === 'done' && r.id.startsWith('done-'))).toHaveLength(10);
    const oldest = runs.find((r: { id: string }) => r.id === ids[0]);
    expect(oldest).toBeTruthy();
    mockAskModel.mockResolvedValue('RESUMED');
    const answered = await ctx.answerRun(oldest, { q: 'Yes' });
    expect(answered.status).toBe('waiting');
    expect(answered.waiting?.kind).toBe('confirm');
    expect(mockAskModel).toHaveBeenCalledTimes(1);

    ctx.useWorkflowRuns.getState().put({ id: 'session-1', workflowId: 'structured-extraction', ctx: {}, step: 0, status: 'running', log: [], startedAt: 1 });
    const options = ctx.useWorkflowRuns.persist.getOptions();
    const persisted = options.partialize(ctx.useWorkflowRuns.getState());
    expect(persisted.runs.some((r: { workflowId: string }) => r.workflowId === 'structured-extraction')).toBe(false);
    expect(persisted.runs.some((r: { id: string }) => r.id === ids[0])).toBe(true);
  });

  it('rejects invalid company selection before making a run and keeps inputs when history init fails', async () => {
    const ctx = await ready();
    mockAskModel.mockResolvedValue('MODEL');
    ctx.useCustomHelpers.setState({ helpers: [helper({ id: 'draft', title: 'Draft', steps: '1. First.\n2. Second.' })] });
    let checkpoint = 0;
    const bad = ctx.beginWorkflow('accountant', 'x'.repeat(60), { companyId: 'missing', accountId: 'missing', year: '1800' }, { onCheckpoint: () => { checkpoint += 1; } });
    expect(bad.runId).toBe('');
    await expect(bad.done).rejects.toThrow(/Company statements require device encryption|statement year|company|account/i);
    expect(checkpoint).toBe(0);
    expect(ctx.useWorkflowRuns.getState().runs).toHaveLength(0);

    const storage = require('../../../src/workflows/historyStorage').workflowHistoryStorage;
    const spy = jest.spyOn(storage, 'flush').mockRejectedValueOnce(new Error('history disk down'));
    const failed = ctx.beginWorkflow('custom-draft', 'my kept draft', {}, { onCheckpoint: () => { checkpoint += 1; } });
    await expect(failed.done).rejects.toThrow(/history disk down/);
    spy.mockRestore();
    expect(failed.runId).toBeTruthy();
    expect(checkpoint).toBe(0);
    expect(ctx.useWorkflowRuns.getState().runs).toHaveLength(0);
    expect(mockAskModel).not.toHaveBeenCalled();
  });
});
