import { createExecutionLedger } from '../../../src/execution';
import { budgetExceeded, committedReceipt, hashInput, isSideEffectTool, recoverInterrupted, emptyLedgerState, makeJob } from '../../../src/execution/ledgerCore';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    storage: {
      getItem: async (key: string) => map.get(key) ?? null,
      setItem: async (key: string, value: string) => { map.set(key, value); },
      removeItem: async (key: string) => { map.delete(key); },
    },
  };
}

describe('durable execution ledger rules', () => {
  it('hashes arguments independently of key order and classifies side effects', () => {
    expect(hashInput({ b: 1, a: { y: 2, x: 3 } })).toBe(hashInput({ a: { x: 3, y: 2 }, b: 1 }));
    expect(hashInput({ a: 1 })).not.toBe(hashInput({ a: 2 }));
    expect(isSideEffectTool('email', { action: 'send' })).toBe(true);
    expect(isSideEffectTool('write_file', { path: 'a.txt' })).toBe(true);
    expect(isSideEffectTool('web_search', { query: 'tax' })).toBe(false);
    expect(isSideEffectTool('read_file', { path: 'a.txt' })).toBe(false);
  });

  it('stops a job at its step, tool-call, token or time budget', () => {
    const job = makeJob({ id: 'j1', kind: 'goal', title: 'Do it', budget: { maxSteps: 2, maxToolCalls: 3, maxTokens: 100, maxDurationMs: 1000 } }, 0);
    expect(budgetExceeded(job, 500)).toBe('');
    expect(budgetExceeded({ ...job, usage: { steps: 2, toolCalls: 0, tokens: 0 } }, 500)).toContain('Step budget');
    expect(budgetExceeded({ ...job, usage: { steps: 0, toolCalls: 3, tokens: 0 } }, 500)).toContain('Tool call budget');
    expect(budgetExceeded({ ...job, usage: { steps: 0, toolCalls: 0, tokens: 100 } }, 500)).toContain('Token budget');
    expect(budgetExceeded(job, 1001)).toContain('Time budget');
  });

  it('recovers an interrupted job as paused, keeps receipts, and keeps unfinished intents uncommitted', () => {
    const base = makeJob({ id: 'j1', kind: 'longrun', title: 'Read files' }, 100);
    const state = {
      ...emptyLedgerState(),
      jobs: [{
        ...base, status: 'running' as const,
        steps: [
          { id: 's1', title: 'one', status: 'done' as const, attempts: 1, receipt: { stepId: 's1', idempotencyKey: 'k1', committedAt: 150, digest: 'd', summary: 'ok', ok: true } },
          { id: 's2', title: 'two', status: 'running' as const, attempts: 1, intent: { tool: 'email', argsHash: 'h', idempotencyKey: 'k2', recordedAt: 160 } },
        ],
      }],
    };
    const { state: next, recovered } = recoverInterrupted(state, 500);
    expect(recovered).toEqual(['j1']);
    expect(next.jobs[0].status).toBe('paused');
    expect(next.jobs[0].steps[0].receipt?.summary).toBe('ok');
    expect(next.jobs[0].steps[1].status).toBe('queued');
    expect(next.jobs[0].steps[1].receipt).toBeUndefined();
    expect(next.jobs[0].steps[1].intent?.idempotencyKey).toBe('k2');
    expect(committedReceipt(next.jobs[0], 'k1')?.ok).toBe(true);
    expect(committedReceipt(next.jobs[0], 'k2')).toBeUndefined();
  });

  it('marks waiting approvals as timed out on restart so they do not block forever', () => {
    const job = { ...makeJob({ id: 'j2', kind: 'chat', title: 'Send' }, 10), status: 'waiting_approval' as const, approval: { requestId: 'r1', state: 'waiting' as const, tool: 'email', scope: 'chat-1', requestedAt: 10 } };
    const state = { ...emptyLedgerState(), jobs: [job], approvals: { r1: { requestId: 'r1', state: 'waiting' as const, tool: 'email', scope: 'chat-1', requestedAt: 10, jobId: 'j2' } } };
    const { state: next, expiredApprovals } = recoverInterrupted(state, 200);
    expect(expiredApprovals).toEqual(['r1']);
    expect(next.approvals.r1.state).toBe('timed_out');
    expect(next.jobs[0].status).toBe('paused');
    expect(next.jobs[0].approval?.state).toBe('timed_out');
  });
});

describe('ExecutionLedger persistence and exactly-once steps', () => {
  it('saves intent before running, saves a receipt after, and never repeats a committed step after a restart', async () => {
    const { storage } = memoryStorage();
    const first = createExecutionLedger(storage, { now: () => 1000 });
    await first.createJob({ id: 'job-1', kind: 'team', title: 'File taxes' });
    await first.updateJob('job-1', { status: 'running' });
    const send = jest.fn(async () => ({ value: 'sent', summary: 'Sent the invoice to the client.' }));
    const result = await first.runStepOnce('job-1', { id: 'send-invoice', title: 'Send invoice', tool: 'email', idempotencyKey: 'send:invoice-7' }, send);
    expect(result.reused).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
    const running = await first.getJob('job-1');
    expect(running?.steps[0].intent?.idempotencyKey).toBe('send:invoice-7');
    expect(running?.steps[0].receipt?.ok).toBe(true);
    expect(running?.usage.steps).toBe(1);

    // Simulate the app process death: a new ledger over the same storage reads the persisted state.
    const second = createExecutionLedger(storage, { now: () => 2000 });
    await second.ensureReady();
    const recovered = await second.getJob('job-1');
    expect(recovered?.status).toBe('paused');
    expect(recovered?.recoveredAt).toBe(2000);
    const resumed = await second.resumeJob('job-1');
    expect(resumed.status).toBe('running');
    expect(resumed.resumedAt).toBe(2000);

    const sendAgain = jest.fn(async () => ({ value: 'sent again' }));
    const retried = await second.runStepOnce('job-1', { id: 'send-invoice', title: 'Send invoice', tool: 'email', idempotencyKey: 'send:invoice-7' }, sendAgain);
    expect(retried.reused).toBe(true);
    expect(retried.receipt?.summary).toContain('Sent the invoice');
    expect(sendAgain).not.toHaveBeenCalled();
  });

  it('saves checkpoints, records failures and supports pause, stop and retry controls', async () => {
    const { storage } = memoryStorage();
    const ledger = createExecutionLedger(storage, { now: () => 500 });
    await ledger.createJob({ id: 'job-2', kind: 'coding', title: 'Fix bug' });
    await ledger.updateJob('job-2', { status: 'running' });
    await ledger.saveCheckpoint('job-2', { file: 'a.ts', line: 12 });
    expect((await ledger.getJob('job-2'))?.checkpointVersion).toBe(1);
    const failing = jest.fn(async () => { throw new Error('tests failed'); });
    await expect(ledger.runStepOnce('job-2', { id: 'tests', title: 'Run tests' }, failing)).rejects.toThrow('tests failed');
    const failed = await ledger.getJob('job-2');
    expect(failed?.steps[0].status).toBe('failed');
    expect(failed?.steps[0].error).toBe('tests failed');
    expect(failed?.steps[0].receipt).toBeUndefined();
    expect((await ledger.pauseJob('job-2'))?.status).toBe('paused');
    const resumed = await ledger.resumeJob('job-2');
    expect(resumed.status).toBe('running');
    expect(resumed.resumedAt).toBe(500);
    expect((await ledger.stopJob('job-2'))?.status).toBe('stopped');
    await ledger.updateJob('job-2', { status: 'failed' });
    expect((await ledger.retryJob('job-2'))?.status).toBe('queued');
    await ledger.updateJob('job-2', { status: 'running' });
    await ledger.setBudget('job-2', { maxSteps: 1 });
    expect(budgetExceeded((await ledger.getJob('job-2'))!, 500)).toContain('Step budget');
  });

  it('records approval states in the ledger and resumes only with the matching scoped grant', async () => {
    const { storage } = memoryStorage();
    const ledger = createExecutionLedger(storage, { now: () => 100 });
    await ledger.createJob({ id: 'job-3', kind: 'goal', title: 'Send report', owner: { chatId: 'chat-9' } });
    await ledger.updateJob('job-3', { status: 'running' });
    await ledger.requestApproval({ requestId: 'req-1', tool: 'email', risk: 'send', chatId: 'chat-9', inputSummary: 'Send report', idempotencyKey: 'email:report' });
    const waiting = await ledger.getJob('job-3');
    expect(waiting?.status).toBe('waiting_approval');
    expect(waiting?.approval?.state).toBe('waiting');
    expect(ledger.peekApprovals()['req-1']?.state).toBe('waiting');

    const approved = await ledger.answerApproval('req-1', 'approved', 200);
    expect(approved?.state).toBe('approved');
    expect(approved?.grantId).toBeTruthy();
    const paused = await ledger.getJob('job-3');
    expect(paused?.status).toBe('paused');
    expect(paused?.approval?.state).toBe('approved');

    await expect(ledger.resumeJob('job-3')).rejects.toThrow('matching approval grant');
    await expect(ledger.resumeJob('job-3', { grantId: 'grant-wrong' })).rejects.toThrow('matching approval grant');
    const resumed = await ledger.resumeJob('job-3', { grantId: approved!.grantId });
    expect(resumed.status).toBe('running');
    expect(ledger.getGrant(approved!.grantId!)?.usedAt).toBe(100);

    await ledger.createJob({ id: 'job-4', kind: 'chat', title: 'Delete file', owner: { chatId: 'chat-10' } });
    await ledger.updateJob('job-4', { status: 'running' });
    await ledger.requestApproval({ requestId: 'req-2', tool: 'delete_file', risk: 'write', chatId: 'chat-10' });
    const denied = await ledger.answerApproval('req-2', 'denied', 300);
    expect(denied?.state).toBe('denied');
    expect((await ledger.getJob('job-4'))?.status).toBe('blocked');

    await ledger.createJob({ id: 'job-5', kind: 'chat', title: 'Timed out', owner: { chatId: 'chat-11' } });
    await ledger.updateJob('job-5', { status: 'running' });
    await ledger.requestApproval({ requestId: 'req-3', tool: 'email', risk: 'send', chatId: 'chat-11', timeoutMs: 10 });
    expect(await ledger.expireApprovals(5, 400)).toEqual(['req-3']);
    expect(ledger.peekApprovals()['req-3']?.state).toBe('timed_out');
    expect((await ledger.getJob('job-5'))?.status).toBe('blocked');
  });
});
