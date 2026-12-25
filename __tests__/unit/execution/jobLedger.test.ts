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

  it('recovers a read step as paused and holds an interrupted external action for review', () => {
    const base = makeJob({ id: 'j1', kind: 'longrun', title: 'Read files' }, 100);
    const state = {
      ...emptyLedgerState(),
      jobs: [{
        ...base, status: 'running' as const,
        steps: [
          { id: 's1', title: 'one', status: 'done' as const, attempts: 1, receipt: { stepId: 's1', idempotencyKey: 'k1', committedAt: 150, digest: 'd', summary: 'ok', ok: true } },
          { id: 's2', title: 'two', status: 'running' as const, attempts: 1, intent: { tool: 'read_file', argsHash: 'h', idempotencyKey: 'k2', recordedAt: 160 } },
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

  it('marks a running send with intent and no receipt as pending reconciliation and blocks the job', () => {
    const base = makeJob({ id: 'j-send', kind: 'chat', title: 'Send invoice' }, 100);
    const state = {
      ...emptyLedgerState(),
      jobs: [{
        ...base, status: 'running' as const,
        steps: [{
          id: 's1', title: 'email (send)', status: 'running' as const, attempts: 1,
          intent: { tool: 'email', argsHash: 'h', idempotencyKey: 'job:s1', argsPreview: '{"action":"send"}', recordedAt: 160 },
        }],
      }],
    };
    const { state: next, recovered } = recoverInterrupted(state, 500);
    expect(recovered).toEqual(['j-send']);
    expect(next.jobs[0].status).toBe('blocked');
    expect(next.jobs[0].steps[0].status).toBe('pending_reconciliation');
    expect(next.jobs[0].steps[0].pendingReason).toContain('review');
    expect(next.jobs[0].note).toContain('Check it');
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
    const send = jest.fn(async () => ({
      value: 'sent', summary: 'Sent the invoice to the client.',
      verification: { verified: true, checked: true, observedEffect: 'Mailbox readback shows the sent invoice.' },
    }));
    const result = await first.runStepOnce('job-1', { id: 'send-invoice', title: 'Send invoice', tool: 'email', idempotencyKey: 'send:invoice-7' }, send);
    expect(result.reused).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
    const running = await first.getJob('job-1');
    expect(running?.steps[0].intent?.idempotencyKey).toBe('send:invoice-7');
    expect(running?.steps[0].receipt?.ok).toBe(true);
    expect(running?.steps[0].receipt?.verification).toBe('verified');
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

  it('reuses the saved operation token and requires reconciliation before an uncertain action can resume', async () => {
    const { storage, map } = memoryStorage();
    const ledger = createExecutionLedger(storage, { now: () => 1000 });
    await ledger.createJob({ id: 'job-recon', kind: 'chat', title: 'Pay invoice', owner: { chatId: 'chat-r' } });
    await ledger.updateJob('job-recon', { status: 'running' });
    await ledger.recordStepIntent('job-recon', {
      id: 'pay-1', title: 'pay (send)', tool: 'payment', argsHash: 'ah', idempotencyKey: 'job-recon:pay-1',
      receiptKey: 'payment:ah', argsPreview: '{"amount":50}', irreversible: true,
    });
    const withIntent = await ledger.getJob('job-recon');
    expect(withIntent?.steps[0].intent?.idempotencyToken).toMatch(/^op-/);
    expect(withIntent?.steps[0].intent?.irreversible).toBe(true);
    expect(withIntent?.steps[0].intent?.receiptKey).toBe('payment:ah');

    // Simulate a crash after the external action ran but before its receipt was saved.
    const raw = JSON.parse(map.get('atlas-execution-ledger-v1')!);
    expect(raw.jobs[0].steps[0].status).toBe('running');
    const restarted = createExecutionLedger(storage, { now: () => 2000 });
    const recovered = await restarted.getJob('job-recon');
    expect(recovered?.status).toBe('blocked');
    expect(recovered?.steps[0].status).toBe('pending_reconciliation');
    expect(recovered?.steps[0].receipt).toBeUndefined();
    await expect(restarted.resumeJob('job-recon')).rejects.toThrow('Check the outcome');
    expect((await restarted.retryJob('job-recon'))?.status).toBe('blocked');

    const pending = await restarted.listPendingReconciliations('job-recon');
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ tool: 'payment', stepId: 'pay-1' });
    expect(pending[0].idempotencyToken).toBe(withIntent?.steps[0].intent?.idempotencyToken);

    // Never replay while pending.
    const payAgain = jest.fn(async () => ({ value: 'paid' }));
    const blocked = await restarted.runStepOnce('job-recon', {
      id: 'pay-1', title: 'pay', tool: 'payment', idempotencyKey: 'job-recon:pay-1', receiptKey: 'payment:ah', argsHash: 'ah', irreversible: true,
    }, payAgain);
    expect(blocked.blocked).toBe(true);
    expect(payAgain).not.toHaveBeenCalled();

    // A person confirms it did complete: a reconciled receipt is saved and resume works.
    const reconciled = await restarted.reconcileStep('job-recon', 'pay-1', { committed: true, summary: 'Payment appears in the bank feed.' });
    expect(reconciled?.status).toBe('paused');
    expect(reconciled?.steps[0].receipt?.ok).toBe(true);
    expect(reconciled?.steps[0].receipt?.reconciled).toBe(true);
    expect(reconciled?.steps[0].receipt?.idempotencyKey).toBe('payment:ah');
    expect(reconciled?.steps[0].reconciledOutcome).toBe('committed');
    expect(await restarted.listPendingReconciliations('job-recon')).toEqual([]);
    await restarted.resumeJob('job-recon');
    const reused = await restarted.runStepOnce('job-recon', {
      id: 'pay-1', title: 'pay', tool: 'payment', idempotencyKey: 'job-recon:pay-1', receiptKey: 'payment:ah', argsHash: 'ah', irreversible: true,
    }, payAgain);
    expect(reused.reused).toBe(true);
    expect(payAgain).not.toHaveBeenCalled();
  });

  it('lets a person mark an uncertain action as not committed, but only a fresh re-authorization lets it run once', async () => {
    const { storage } = memoryStorage();
    const ledger = createExecutionLedger(storage, { now: () => 1000 });
    await ledger.createJob({ id: 'job-retry', kind: 'chat', title: 'Send report', owner: { chatId: 'chat-retry' } });
    await ledger.updateJob('job-retry', { status: 'running' });
    await ledger.recordStepIntent('job-retry', {
      id: 'send-1', title: 'email (send)', tool: 'email', argsHash: 'ah2', idempotencyKey: 'job-retry:send-1',
      receiptKey: 'email:ah2', argsPreview: '{"action":"send"}', irreversible: true,
    });
    const restarted = createExecutionLedger(storage, { now: () => 2000 });
    await restarted.getJob('job-retry');
    const reconciled = await restarted.reconcileStep('job-retry', 'send-1', { committed: false, summary: 'Nothing arrived.' });
    expect(reconciled?.status).toBe('paused');
    expect(reconciled?.steps[0].status).toBe('failed');
    expect(reconciled?.steps[0].receipt?.ok).toBe(false);
    expect(reconciled?.steps[0].reconciledOutcome).toBe('not_committed');
    expect(reconciled?.steps[0].reauthRequired).toBe(true);
    await restarted.resumeJob('job-retry');

    const send = jest.fn(async () => ({
      value: 'sent', summary: 'Sent once.',
      verification: { verified: true, checked: true, observedEffect: 'Mailbox readback shows one sent item.' },
    }));
    const step = {
      id: 'send-2', title: 'email (send)', tool: 'email', idempotencyKey: 'job-retry:send-2',
      receiptKey: 'email:ah2', argsHash: 'ah2', argsPreview: '{"action":"send"}', irreversible: true,
    };
    // Resume alone does not unlock the action: the same task under a new step id is still held for a fresh approval.
    const held = await restarted.runStepOnce('job-retry', step, send);
    expect(held.blocked).toBe(true);
    expect(held.needsReauthorization).toBe(true);
    expect(held.reason).toContain('fresh approval');
    expect(send).not.toHaveBeenCalled();
    await expect(restarted.authorizeStepReplay('job-retry', 'send-1', {})).rejects.toThrow('fresh approval');
    await expect(restarted.authorizeStepReplay('job-retry', 'send-1', { grantId: 'grant-unknown' })).rejects.toThrow('not valid');

    const authorized = await restarted.authorizeStepReplay('job-retry', 'send-1', { confirmedByUser: true, note: 'Person approved the resend in the prompt.' });
    expect(authorized?.steps[0].reauthRequired).toBe(false);
    expect(authorized?.steps[0].reauthReason).toBeUndefined();
    expect(authorized?.reauthorizations?.['receipt:email:ah2']).toMatchObject({ confirmation: 'user', note: 'Person approved the resend in the prompt.' });
    const retried = await restarted.runStepOnce('job-retry', step, send);
    expect(retried.reused).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
    expect(retried.receipt?.idempotencyKey).toBe('email:ah2');
    expect(retried.receipt?.ok).toBe(true);
    expect(retried.receipt?.verification).toBe('verified');
    expect(retried.receipt?.rollback).toContain('sent items');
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

  it('holds an irreversible step that throws after intent was recorded for review and never replays it', async () => {
    const { storage } = memoryStorage();
    const ledger = createExecutionLedger(storage, { now: () => 1000 });
    await ledger.createJob({ id: 'job-throw', kind: 'chat', title: 'Send invoice', owner: { chatId: 'chat-t' } });
    await ledger.updateJob('job-throw', { status: 'running' });
    const step = { id: 'send-1', title: 'email (send)', tool: 'email', idempotencyKey: 'job-throw:send-1', receiptKey: 'email:th', argsHash: 'th', argsPreview: '{"action":"send"}', irreversible: true };
    const send = jest.fn(async () => { throw new Error('socket closed after write'); });
    await expect(ledger.runStepOnce('job-throw', step, send)).rejects.toThrow('socket closed after write');
    expect(send).toHaveBeenCalledTimes(1);

    const held = await ledger.getJob('job-throw');
    expect(held?.status).toBe('blocked');
    expect(held?.steps[0].status).toBe('pending_reconciliation');
    expect(held?.steps[0].pendingReason).toContain('outcome is unknown');
    expect(held?.steps[0].receipt).toBeUndefined();
    expect(held?.steps[0].intent?.irreversible).toBe(true);
    await expect(ledger.resumeJob('job-throw')).rejects.toThrow('Check the outcome');

    const again = jest.fn(async () => ({ value: 'sent again' }));
    const blocked = await ledger.runStepOnce('job-throw', step, again);
    expect(blocked.blocked).toBe(true);
    expect(again).not.toHaveBeenCalled();

    await ledger.reconcileStep('job-throw', 'send-1', { committed: true, summary: 'Mail server shows one sent item.' });
    await ledger.resumeJob('job-throw');
    const reused = await ledger.runStepOnce('job-throw', step, again);
    expect(reused.reused).toBe(true);
    expect(again).not.toHaveBeenCalled();
  });

  it('keeps a thrown read-only step as a normal failure that can be retried', async () => {
    const { storage } = memoryStorage();
    const ledger = createExecutionLedger(storage, { now: () => 1000 });
    await ledger.createJob({ id: 'job-read', kind: 'chat', title: 'Read notes' });
    await ledger.updateJob('job-read', { status: 'running' });
    const step = { id: 'read-1', title: 'read_file (read)', tool: 'read_file', idempotencyKey: 'job-read:read-1', argsHash: 'rh', argsPreview: '{"path":"notes.txt"}' };
    const read = jest.fn(async () => { throw new Error('file lock'); });
    await expect(ledger.runStepOnce('job-read', step, read)).rejects.toThrow('file lock');
    const failed = await ledger.getJob('job-read');
    expect(failed?.status).toBe('running');
    expect(failed?.steps[0].status).toBe('failed');
    expect(failed?.steps[0].error).toBe('file lock');
    expect(failed?.steps[0].intent?.irreversible).toBe(false);
    const retry = jest.fn(async () => ({ value: 'notes', summary: 'Read notes.' }));
    const second = await ledger.runStepOnce('job-read', step, retry);
    expect(second.reused).toBe(false);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('captures actor, permission, precondition, observed effect and rollback on a mutating step', async () => {
    const { storage } = memoryStorage();
    const ledger = createExecutionLedger(storage, { now: () => 700 });
    await ledger.createJob({ id: 'job-meta', kind: 'chat', title: 'Write note', owner: { agentId: 'coder', chatId: 'chat-7' } });
    await ledger.updateJob('job-meta', { status: 'running' });
    const write = jest.fn(async () => ({
      value: 'saved', summary: 'Saved /notes/a.txt (5 characters).',
      verification: { verified: false, checked: false, observedEffect: 'Targets: /notes/a.txt. Reported: Saved 5 characters.' },
    }));
    const result = await ledger.runStepOnce('job-meta', {
      id: 'w1', title: 'write_file (edit)', tool: 'write_file', argsHash: 'wh', argsPreview: '{"path":"/notes/a.txt"}',
      precondition: { summary: 'No notes file yet.', checkedAt: 700, argsHash: 'wh' },
    }, write);
    expect(result.receipt?.ok).toBe(true);
    expect(result.receipt?.verification).toBe('unverified');
    expect(result.receipt?.observedEffect).toContain('/notes/a.txt');
    expect(result.receipt?.rollback).toContain('checkpoints');
    expect(result.receipt?.actor).toBe('agent:coder|chat:chat-7');
    const job = await ledger.getJob('job-meta');
    expect(job?.steps[0].intent?.actor).toBe('agent:coder|chat:chat-7');
    expect(job?.steps[0].intent?.permission).toMatchObject({ risk: 'edit', needsApproval: false, source: 'policy' });
    expect(job?.steps[0].intent?.precondition).toMatchObject({ summary: 'No notes file yet.', checkedAt: 700, argsHash: 'wh' });
  });

  it('records a failed postcondition as failed and holds an irreversible action for review', async () => {
    const { storage } = memoryStorage();
    const ledger = createExecutionLedger(storage, { now: () => 1000 });
    await ledger.createJob({ id: 'job-verify', kind: 'chat', title: 'Send report', owner: { chatId: 'chat-v' } });
    await ledger.updateJob('job-verify', { status: 'running' });
    const out = await ledger.runStepOnce('job-verify', {
      id: 'email-1', title: 'email (send)', tool: 'email', argsHash: 'eh', argsPreview: '{"action":"send"}', irreversible: true,
    }, async () => ({
      value: 'ok', summary: 'Sent report',
      verification: { verified: false, observedEffect: 'Mailbox still empty', detail: 'No sent item was found.', rollback: 'Check sent items.' },
    }));
    expect(out.verificationFailed).toBe(true);
    expect(out.reason).toContain('could not be verified');
    expect(out.receipt?.ok).toBe(false);
    expect(out.receipt?.verification).toBe('failed');
    expect(out.receipt?.observedEffect).toBe('Mailbox still empty');
    expect(out.receipt?.rollback).toBe('Check sent items.');
    const held = await ledger.getJob('job-verify');
    expect(held?.status).toBe('blocked');
    expect(held?.steps[0].status).toBe('pending_reconciliation');
    await expect(ledger.resumeJob('job-verify')).rejects.toThrow('Check the outcome');

    await ledger.createJob({ id: 'job-verify-safe', kind: 'chat', title: 'Save the note' });
    await ledger.updateJob('job-verify-safe', { status: 'running' });
    const safe = await ledger.runStepOnce('job-verify-safe', {
      id: 'doc-1', title: 'write_file (edit)', tool: 'write_file', argsHash: 'dh', argsPreview: '{"path":"/notes/a.txt"}',
    }, async () => ({ value: 'x', summary: 'Saved.', verification: { verified: false, checked: true, detail: 'The new heading was not on disk.' } }));
    expect(safe.verificationFailed).toBe(true);
    expect(safe.receipt?.ok).toBe(false);
    expect(safe.receipt?.verification).toBe('failed');
    expect((await ledger.getJob('job-verify-safe'))?.steps[0].status).toBe('failed');
  });

  it('records a fresh approval as permission evidence and unlocks an irreversible retry after review', async () => {
    const { storage } = memoryStorage();
    const ledger = createExecutionLedger(storage, { now: () => 1000 });
    await ledger.createJob({ id: 'job-appr', kind: 'chat', title: 'Send report', owner: { chatId: 'chat-a' } });
    await ledger.updateJob('job-appr', { status: 'running' });
    await ledger.recordStepIntent('job-appr', {
      id: 's1', title: 'email (send)', tool: 'email', argsHash: 'ah', argsPreview: '{"action":"send"}', receiptKey: 'email:ah', irreversible: true,
    });
    const restarted = createExecutionLedger(storage, { now: () => 2000 });
    await restarted.getJob('job-appr');
    await restarted.reconcileStep('job-appr', 's1', { committed: false, summary: 'Nothing was sent.' });
    expect((await restarted.getJob('job-appr'))?.steps[0].reauthRequired).toBe(true);
    await restarted.resumeJob('job-appr');
    await restarted.requestApproval({ requestId: 'req-reauth', tool: 'email', risk: 'send', chatId: 'chat-a', inputSummary: 'Send the report again' });
    expect((await restarted.getJob('job-appr'))?.status).toBe('waiting_approval');
    const approved = await restarted.answerApproval('req-reauth', 'approved', 2500);
    expect(approved?.state).toBe('approved');
    const unlocked = await restarted.getJob('job-appr');
    expect(unlocked?.steps[0].reauthRequired).toBe(false);
    expect(unlocked?.reauthorizations?.['receipt:email:ah']).toMatchObject({ confirmation: 'approval', approvalRequestId: 'req-reauth', grantId: approved?.grantId });
    await restarted.resumeJob('job-appr', { grantId: approved!.grantId });
    const send = jest.fn(async () => ({
      value: 'sent', summary: 'Sent "Report" to a@example.test.',
      verification: { verified: true, checked: true, observedEffect: 'Mailbox readback shows the report sent.' },
    }));
    const ran = await restarted.runStepOnce('job-appr', {
      id: 's2', title: 'email (send)', tool: 'email', argsHash: 'ah', argsPreview: '{"action":"send"}', receiptKey: 'email:ah', irreversible: true,
    }, send);
    expect(ran.blocked).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
    const done = await restarted.getJob('job-appr');
    expect(done?.steps.find((s) => s.id === 's2')?.intent?.permission).toMatchObject({
      risk: 'send', needsApproval: true, source: 'approval', approvalRequestId: 'req-reauth',
    });
  });

  it('keeps completed work and never re-posts when the app dies mid-transaction', async () => {
    const { storage } = memoryStorage();
    const first = createExecutionLedger(storage, { now: () => 1000 });
    await first.createJob({ id: 'job-kill', kind: 'chat', title: 'Post invoices', owner: { chatId: 'chat-k' } });
    await first.updateJob('job-kill', { status: 'running' });
    const postOne = jest.fn(async () => ({
      value: 'posted', summary: 'Posted invoice one.',
      verification: { verified: true, checked: true, observedEffect: 'Issue readback shows invoice one.' },
    }));
    await first.runStepOnce('job-kill', {
      id: 'post-1', title: 'github_create_issue (send)', tool: 'github_create_issue', argsHash: 'p1', argsPreview: '{"title":"Invoice 1"}',
      receiptKey: 'github_create_issue:p1', irreversible: true,
    }, postOne);
    expect(postOne).toHaveBeenCalledTimes(1);
    // A second post starts; the process dies after the intent is saved and before its receipt exists.
    await first.recordStepIntent('job-kill', {
      id: 'post-2', title: 'github_create_issue (send)', tool: 'github_create_issue', argsHash: 'p2', argsPreview: '{"title":"Invoice 2"}',
      receiptKey: 'github_create_issue:p2', irreversible: true,
    });
    const second = createExecutionLedger(storage, { now: () => 2000 });
    const recovered = await second.getJob('job-kill');
    expect(recovered?.status).toBe('blocked');
    expect(recovered?.steps.find((s) => s.id === 'post-1')?.status).toBe('done');
    expect(recovered?.steps.find((s) => s.id === 'post-2')?.status).toBe('pending_reconciliation');

    const postAgain = jest.fn(async () => ({ value: 'again', summary: 'Posted invoice one again.' }));
    const blocked = await second.runStepOnce('job-kill', {
      id: 'post-1', title: 'github_create_issue (send)', tool: 'github_create_issue', argsHash: 'p1', argsPreview: '{"title":"Invoice 1"}',
      receiptKey: 'github_create_issue:p1', irreversible: true,
    }, postAgain);
    expect(blocked.blocked).toBe(true);
    expect(postAgain).not.toHaveBeenCalled();

    await second.reconcileStep('job-kill', 'post-2', { committed: true, summary: 'Invoice two is visible on the site.' });
    await second.resumeJob('job-kill');
    const reused = await second.runStepOnce('job-kill', {
      id: 'post-1', title: 'github_create_issue (send)', tool: 'github_create_issue', argsHash: 'p1', argsPreview: '{"title":"Invoice 1"}',
      receiptKey: 'github_create_issue:p1', irreversible: true,
    }, postAgain);
    expect(reused.reused).toBe(true);
    expect(postAgain).not.toHaveBeenCalled();
  });
});
