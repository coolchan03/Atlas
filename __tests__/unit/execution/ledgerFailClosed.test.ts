/** AG-002/003/008: durable ledger failures fail closed, surface typed errors and never replay uncertain effects. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  LEDGER_STORAGE_KEY, createExecutionLedger, executionLedger, StepOutcomeUncertainError, LedgerUnavailableError,
  operationClassFor, isIrreversibleOperation,
} from '../../../src/execution';
import { FlowStepError, createOrResumeFlowJobResult, runFlowStep, updateFlowJob } from '../../../src/execution/flowJobs';
import { beginCodingJob, codingStepRecorder } from '../../../src/coding/codingLedger';
import { runRecordedToolCall } from '../../../src/execution/chatExecution';
import type { ToolResult } from '../../../src/services/tools/types';

const STORAGE_KEY = 'atlas-execution-ledger-v1';

function makeStorage(initial?: Record<string, string>) {
  const map = new Map(Object.entries(initial ?? {}));
  let failFrom = -1;
  let failUntil = -1;
  let writes = 0;
  const quota = () => Object.assign(new Error('QuotaExceededError: storage is full'), { name: 'QuotaExceededError' });
  const storage = {
    getItem: jest.fn(async (key: string) => map.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      writes += 1;
      if (failFrom >= 0 && writes >= failFrom && writes <= failUntil) throw quota();
      map.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => { map.delete(key); }),
  };
  return {
    map, storage,
    writes: () => writes,
    failNextWriteOnce: () => { failFrom = writes + 1; failUntil = writes + 1; },
    failWritesFromNow: (offset = 1) => { failFrom = writes + offset; failUntil = Number.POSITIVE_INFINITY; },
    stopFailing: () => { failFrom = -1; failUntil = -1; },
  };
}

const sendStep = (jobId: string, id = 'send-1') => ({
  id, title: 'email (send)', tool: 'email', idempotencyKey: `${jobId}:${id}`, receiptKey: 'email:send-hash', argsHash: 'send-hash',
  argsPreview: '{"action":"send","to":"client@example.test"}', irreversible: true,
});

const verifiedSend = (summary = 'Sent the invoice.') => ({
  value: 'sent', summary,
  verification: { verified: true, checked: true, observedEffect: 'Mailbox readback shows one sent item.' },
});

describe('operation class rules', () => {
  it('classifies reads, writes, sends, executes, destructive and financial actions explicitly', () => {
    expect(operationClassFor('read_file')).toBe('read');
    expect(operationClassFor('email', { action: 'list' })).toBe('read');
    expect(operationClassFor('email', { action: 'draft' })).toBe('write');
    expect(operationClassFor('email', { action: 'send' })).toBe('send');
    expect(operationClassFor('email')).toBe('send');
    expect(operationClassFor('write_file')).toBe('write');
    expect(operationClassFor('coding_task')).toBe('write');
    expect(operationClassFor('git_push')).toBe('execute');
    expect(operationClassFor('delete_file')).toBe('destructive');
    expect(operationClassFor('propose_actions')).toBe('financial');
    expect(operationClassFor('payment')).toBe('financial');
    expect(operationClassFor('unknown_tool')).toBe('write');
    expect(isIrreversibleOperation('send', 'email', { action: 'send' })).toBe(true);
    expect(isIrreversibleOperation('write', 'write_file')).toBe(false);
    expect(isIrreversibleOperation('financial', 'propose_actions')).toBe(true);
  });
});

describe('durable ledger storage failure semantics', () => {
  it('rolls back quota-failed creates and updates and surfaces a typed storage error', async () => {
    const h = makeStorage();
    const ledger = createExecutionLedger(h.storage, { now: () => 100 });
    h.failNextWriteOnce();
    await expect(ledger.createJob({ id: 'job-quota', kind: 'team', title: 'Quota' })).rejects.toMatchObject({ code: 'LEDGER_WRITE_FAILED' });
    expect(await ledger.getJob('job-quota')).toBeUndefined();
    expect(await ledger.listJobs()).toEqual([]);
    expect(h.map.size).toBe(0);

    await ledger.createJob({ id: 'job-quota', kind: 'team', title: 'Quota' });
    await ledger.updateJob('job-quota', { status: 'running' });
    h.failNextWriteOnce();
    await expect(ledger.updateJob('job-quota', { status: 'done' })).rejects.toThrow('QuotaExceededError');
    expect((await ledger.getJob('job-quota'))?.status).toBe('running');
    expect(JSON.parse(h.map.get(STORAGE_KEY)!).jobs[0].status).toBe('running');
    expect((await ledger.updateJob('job-quota', { status: 'done' }))?.status).toBe('done');
  });

  it('fails closed on a corrupt ledger without overwriting it and never runs a step', async () => {
    const raw = '{not valid json';
    const h = makeStorage({ [STORAGE_KEY]: raw });
    const ledger = createExecutionLedger(h.storage, { now: () => 200 });
    expect(await ledger.getJob('job-x')).toBeUndefined();
    const action = jest.fn(async () => ({ value: 'sent' }));
    await expect(ledger.runStepOnce('job-x', sendStep('job-x'), action)).rejects.toThrow('no longer in the ledger');
    expect(action).not.toHaveBeenCalled();
    await expect(ledger.createJob({ id: 'job-new', kind: 'chat', title: 'New' })).rejects.toMatchObject({ code: 'LEDGER_UNAVAILABLE' });
    expect(h.map.get(STORAGE_KEY)).toBe(raw);
  });

  it('fails closed when read permission is revoked', async () => {
    const h = makeStorage();
    h.storage.getItem.mockRejectedValueOnce(Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' }));
    const ledger = createExecutionLedger(h.storage, { now: () => 300 });
    expect(await ledger.getJob('job-x')).toBeUndefined();
    await expect(ledger.createJob({ id: 'job-y', kind: 'chat', title: 'Y' })).rejects.toMatchObject({ code: 'LEDGER_UNAVAILABLE' });
    expect(h.map.size).toBe(0);
  });
});

describe('unconfirmed and uncertain outcomes', () => {
  it('holds reported-success for review, never marks it verified, and blocks replay after restart', async () => {
    const h = makeStorage();
    const ledger = createExecutionLedger(h.storage, { now: () => 400 });
    await ledger.createJob({ id: 'job-reported', kind: 'chat', title: 'Send invoice' });
    await ledger.updateJob('job-reported', { status: 'running' });
    const step = sendStep('job-reported');
    const send = jest.fn(async () => ({
      value: 'sent', summary: 'Sent "Invoice 7" to client@example.test.',
      verification: {
        verified: false, checked: false, status: 'reported-success' as const, reportedSuccess: true,
        detail: 'The mail tool reported a sent message, but no independent mailbox readback confirmed it.',
        observedEffect: 'Targets: mailto:client@example.test. Reported: Sent "Invoice 7".',
      },
    }));
    const out = await ledger.runStepOnce('job-reported', step, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(out.verificationFailed).toBe(true);
    expect(out.outcomeStatus).toBe('reported-success');
    expect(out.reason).toContain('reported success');
    const held = await ledger.getJob('job-reported');
    expect(held?.status).toBe('blocked');
    expect(held?.steps[0].status).toBe('pending_reconciliation');
    expect(held?.steps[0].receipt?.ok).toBe(false);
    expect(held?.steps[0].receipt?.verification).toBe('reported-success');
    expect(held?.steps[0].receipt?.observedEffect).toContain('client@example.test');
    await expect(ledger.resumeJob('job-reported')).rejects.toThrow('Check the outcome');

    const restarted = createExecutionLedger(h.storage, { now: () => 500 });
    const again = jest.fn(async () => ({ value: 'sent again' }));
    const blocked = await restarted.runStepOnce('job-reported', step, again);
    expect(blocked.blocked).toBe(true);
    expect(again).not.toHaveBeenCalled();
  });

  it('marks the outcome unknown and holds when the verification provider cannot run', async () => {
    const h = makeStorage();
    const ledger = createExecutionLedger(h.storage, { now: () => 600 });
    await ledger.createJob({ id: 'job-unknown', kind: 'chat', title: 'Send invoice' });
    await ledger.updateJob('job-unknown', { status: 'running' });
    const step = sendStep('job-unknown');
    const send = jest.fn(async () => ({
      value: 'sent', summary: 'Sent "Invoice 7".', verification: {
        verified: false, checked: true, status: 'unknown' as const,
        detail: 'The postcondition verifier could not run: mailbox provider offline.',
      },
    }));
    const out = await ledger.runStepOnce('job-unknown', step, send);
    expect(out.verificationFailed).toBe(true);
    expect(out.outcomeStatus).toBe('unknown');
    const held = await ledger.getJob('job-unknown');
    expect(held?.status).toBe('blocked');
    expect(held?.steps[0].status).toBe('pending_reconciliation');
    expect(held?.steps[0].receipt?.verification).toBe('unknown');
    const again = jest.fn(async () => ({ value: 'sent again' }));
    expect((await ledger.runStepOnce('job-unknown', step, again)).blocked).toBe(true);
    expect(again).not.toHaveBeenCalled();
  });

  it('holds a crashing payment after the side effect ran and before its receipt saved, then replays never', async () => {
    const h = makeStorage();
    const ledger = createExecutionLedger(h.storage, { now: () => 1000 });
    await ledger.createJob({ id: 'job-crash', kind: 'chat', title: 'Pay invoice' });
    await ledger.updateJob('job-crash', { status: 'running' });
    const step = {
      id: 'pay-1', title: 'payment (send)', tool: 'payment', idempotencyKey: 'job-crash:pay-1', receiptKey: 'payment:ph',
      argsHash: 'ph', argsPreview: '{"amount":50,"to":"vendor@example.test"}', irreversible: true,
    };
    const pay = jest.fn(async () => ({
      value: 'paid', summary: 'Paid $50.',
      verification: { verified: true, checked: true, observedEffect: 'Bank feed shows payment 123.' },
    }));
    // The intent write succeeds; the receipt write and any cleanup write fail, like a hard crash or full storage.
    h.failWritesFromNow(2);
    await expect(ledger.runStepOnce('job-crash', step, pay)).rejects.toBeInstanceOf(StepOutcomeUncertainError);
    expect(pay).toHaveBeenCalledTimes(1);
    const memory = await ledger.getJob('job-crash');
    expect(memory?.status).toBe('blocked');
    expect(memory?.steps[0].status).toBe('pending_reconciliation');
    const raw = JSON.parse(h.map.get(STORAGE_KEY)!);
    expect(raw.jobs[0].status).toBe('running');
    expect(raw.jobs[0].steps[0].status).toBe('running');
    expect(raw.jobs[0].steps[0].receipt).toBeUndefined();
    expect(raw.jobs[0].steps[0].intent?.idempotencyToken).toBeTruthy();

    // Storage works again after the restart: the saved intent forces review, never an automatic retry.
    h.stopFailing();
    const restarted = createExecutionLedger(h.storage, { now: () => 2000 });
    const recovered = await restarted.getJob('job-crash');
    expect(recovered?.status).toBe('blocked');
    expect(recovered?.steps[0].status).toBe('pending_reconciliation');
    expect(recovered?.steps[0].receipt).toBeUndefined();
    await expect(restarted.resumeJob('job-crash')).rejects.toThrow('Check the outcome');
    const payAgain = jest.fn(async () => ({ value: 'paid again' }));
    expect((await restarted.runStepOnce('job-crash', step, payAgain)).blocked).toBe(true);
    expect(payAgain).not.toHaveBeenCalled();

    await restarted.reconcileStep('job-crash', 'pay-1', { committed: true, summary: 'Bank feed shows one payment.' });
    await restarted.resumeJob('job-crash');
    const reused = await restarted.runStepOnce('job-crash', step, payAgain);
    expect(reused.reused).toBe(true);
    expect(payAgain).not.toHaveBeenCalled();
  });

  it('holds an action that threw after start when saving the review hold also fails', async () => {
    const h = makeStorage();
    const ledger = createExecutionLedger(h.storage, { now: () => 3000 });
    await ledger.createJob({ id: 'job-throw', kind: 'chat', title: 'Send invoice' });
    await ledger.updateJob('job-throw', { status: 'running' });
    const step = sendStep('job-throw', 'send-throw');
    const send = jest.fn(async () => { throw new Error('socket closed after the request was accepted'); });
    h.failWritesFromNow(2);
    await expect(ledger.runStepOnce('job-throw', step, send)).rejects.toMatchObject({ code: 'OUTCOME_UNCERTAIN' });
    expect(send).toHaveBeenCalledTimes(1);
    expect((await ledger.getJob('job-throw'))?.steps[0].status).toBe('pending_reconciliation');
    h.stopFailing();
    const restarted = createExecutionLedger(h.storage, { now: () => 4000 });
    const recovered = await restarted.getJob('job-throw');
    expect(recovered?.status).toBe('blocked');
    expect(recovered?.steps[0].status).toBe('pending_reconciliation');
    const again = jest.fn(async () => verifiedSend());
    expect((await restarted.runStepOnce('job-throw', step, again)).blocked).toBe(true);
    expect(again).not.toHaveBeenCalled();
  });

  it('returns the real result and records unverified when no verifier exists for an execute tool', async () => {
    const h = makeStorage();
    const ledger = createExecutionLedger(h.storage, { now: () => 5000 });
    await ledger.createJob({ id: 'job-exec', kind: 'chat', title: 'Run code' });
    await ledger.updateJob('job-exec', { status: 'running' });
    const step = {
      id: 'run-1', title: 'run_code (execute)', tool: 'run_code', idempotencyKey: 'job-exec:run-1',
      argsHash: 'rh', argsPreview: '{"code":"1+1"}', irreversible: true,
    };
    const out = await ledger.runStepOnce('job-exec', step, async () => ({
      value: 'sandbox ok', summary: 'sandbox ok',
      verification: { verified: false, checked: false, status: 'unverified' as const, observedEffect: 'Reported: sandbox ok' },
    }));
    expect(out.verificationFailed).toBeUndefined();
    expect(out.value).toBe('sandbox ok');
    expect(out.receipt?.ok).toBe(true);
    expect(out.receipt?.verification).toBe('unverified');
    expect((await ledger.getJob('job-exec'))?.status).toBe('running');
  });
});

describe('flow jobs fail closed without a durable ledger', () => {
  beforeEach(async () => {
    await AsyncStorage.removeItem(LEDGER_STORAGE_KEY);
    await executionLedger.reload();
  });

  it('refuses every mutating operation class without a job and allows only configured pure reads', async () => {
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['email', { action: 'send', to: 'a@example.test' }, 'send'],
      ['write_file', { path: 'notes/a.txt' }, 'write'],
      ['git_push', { remote: 'origin' }, 'execute'],
      ['propose_actions', { client: 'acme', year: 2026 }, 'financial'],
      ['delete_file', { path: 'notes/a.txt' }, 'destructive'],
      ['run_shell', { command: 'dir' }, 'execute'],
      ['unknown_mutator', {}, 'write'],
    ];
    for (const [tool, args] of cases) {
      const action = jest.fn(async () => ({ value: 'ran' }));
      await expect(runFlowStep(undefined, { id: `step-${tool}`, title: tool, tool, argsPreview: JSON.stringify(args) }, action))
        .rejects.toMatchObject({ code: 'STEP_REQUIRES_LEDGER' });
      expect(action).not.toHaveBeenCalled();
    }
    const read = jest.fn(async () => ({ value: 'notes' }));
    await expect(runFlowStep(undefined, { id: 'read-1', title: 'Read', tool: 'read_file', argsPreview: '{"path":"notes.txt"}' }, read)).resolves.toBe('notes');
    expect(read).toHaveBeenCalledTimes(1);
    const strictRead = jest.fn(async () => ({ value: 'notes' }));
    await expect(runFlowStep(undefined, { id: 'read-2', title: 'Read', tool: 'read_file', allowUnledgeredRead: false }, strictRead))
      .rejects.toMatchObject({ code: 'STEP_REQUIRES_LEDGER' });
    expect(strictRead).not.toHaveBeenCalled();
  });

  it('returns typed create/update failures on quota, blocks follow-on steps, then recovers', async () => {
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('QuotaExceededError'));
    const started = await createOrResumeFlowJobResult({ id: 'flow-quota', kind: 'team', title: 'Quota flow' });
    expect(started).toMatchObject({ ok: false, code: 'LEDGER_WRITE_FAILED' });
    const send = jest.fn(async () => verifiedSend());
    await expect(runFlowStep('flow-quota', {
      id: 'send-1', title: 'Send', tool: 'email', argsHash: 'h1', argsPreview: '{"action":"send","to":"a@example.test"}',
    }, send)).rejects.toMatchObject({ code: 'STEP_REQUIRES_LEDGER' });
    expect(send).not.toHaveBeenCalled();
    expect(await executionLedger.getJob('flow-quota')).toBeUndefined();

    expect(await createOrResumeFlowJobResult({ id: 'flow-quota', kind: 'team', title: 'Quota flow' })).toEqual({ ok: true, jobId: 'flow-quota' });
    await expect(runFlowStep('flow-quota', {
      id: 'send-2', title: 'Send', tool: 'email', argsHash: 'h2', argsPreview: '{"action":"send","to":"a@example.test"}',
    }, send)).resolves.toBe('sent');
    expect(send).toHaveBeenCalledTimes(1);

    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('QuotaExceededError'));
    expect(await updateFlowJob('flow-quota', { status: 'done' })).toMatchObject({ ok: false, code: 'LEDGER_WRITE_FAILED' });
    expect((await executionLedger.getJob('flow-quota'))?.status).toBe('running');
    expect(await updateFlowJob('flow-quota', { status: 'done' })).toMatchObject({ ok: true, jobId: 'flow-quota' });
    expect(await updateFlowJob('missing-job', { status: 'done' })).toMatchObject({ ok: false, code: 'JOB_NOT_FOUND' });
    expect(await updateFlowJob(undefined, { status: 'done' })).toMatchObject({ ok: false, code: 'JOB_NOT_FOUND' });
  });

  it('blocks flow creation and mutating steps when ledger storage cannot be read', async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' }));
    await executionLedger.reload();
    const started = await createOrResumeFlowJobResult({ id: 'flow-unreadable', kind: 'team', title: 'Unreadable' });
    expect(started).toMatchObject({ ok: false, code: 'LEDGER_UNAVAILABLE' });
    const write = jest.fn(async () => ({ value: 'wrote' }));
    await expect(runFlowStep('flow-unreadable', {
      id: 'write-1', title: 'Write', tool: 'write_file', argsPreview: '{"path":"notes/a.txt"}',
    }, write)).rejects.toMatchObject({ code: 'STEP_REQUIRES_LEDGER' });
    expect(write).not.toHaveBeenCalled();
  });

  it('holds a flow send whose verification is only reported-success and refuses a direct replay', async () => {
    expect(await createOrResumeFlowJobResult({ id: 'flow-reported', kind: 'team', title: 'Reported' })).toEqual({ ok: true, jobId: 'flow-reported' });
    const send = jest.fn(async () => ({
      value: 'sent', summary: 'Sent "Invoice 7".',
      verification: {
        verified: false, checked: false, status: 'reported-success' as const, reportedSuccess: true,
        detail: 'The mail tool reported a sent message, but no independent mailbox readback confirmed it.',
      },
    }));
    const step = {
      id: 'send-1', title: 'email (send)', tool: 'email', argsHash: 'rh', argsPreview: '{"action":"send","to":"a@example.test"}',
      receiptKey: 'email:rh',
    };
    await expect(runFlowStep('flow-reported', step, send)).rejects.toBeInstanceOf(FlowStepError);
    expect(send).toHaveBeenCalledTimes(1);
    const job = await executionLedger.getJob('flow-reported');
    expect(job?.status).toBe('blocked');
    expect(job?.steps[0].status).toBe('pending_reconciliation');
    expect(job?.steps[0].receipt?.verification).toBe('reported-success');
    const again = jest.fn(async () => verifiedSend());
    await expect(runFlowStep('flow-reported', step, again)).rejects.toMatchObject({ code: 'STEP_BLOCKED' });
    expect(again).not.toHaveBeenCalled();
  });

  it('fails closed for chat tool calls without a job and for coding steps without a ledger job', async () => {
    const send = jest.fn(async (): Promise<ToolResult> => ({ name: 'email', status: 'ok', content: 'Sent "X".', durationMs: 1 }));
    const emailResult = await runRecordedToolCall(
      { id: 'c1', name: 'email', arguments: { action: 'send', to: 'a@example.test', body: 'Invoice' } }, 'chat-no-job', send,
    );
    expect(emailResult.status).toBe('error');
    expect(emailResult.error).toContain('ledger is not available');
    expect(emailResult.error).toContain('not run');
    expect(send).not.toHaveBeenCalled();

    const write = jest.fn(async (): Promise<ToolResult> => ({ name: 'write_file', status: 'ok', content: 'Saved.', durationMs: 1 }));
    const writeResult = await runRecordedToolCall(
      { id: 'c2', name: 'write_file', arguments: { path: 'notes/a.txt', content: 'x' } }, 'chat-no-job', write,
    );
    expect(writeResult.status).toBe('error');
    expect(write).not.toHaveBeenCalled();

    const read = jest.fn(async (): Promise<ToolResult> => ({ toolCallId: 'c3', name: 'read_file', status: 'ok', content: 'notes', durationMs: 1 }));
    const readResult = await runRecordedToolCall({ id: 'c3', name: 'read_file', arguments: { path: 'notes.txt' } }, 'chat-no-job', read);
    expect(readResult.content).toBe('notes');
    expect(read).toHaveBeenCalledTimes(1);

    const recorder = codingStepRecorder(undefined);
    const codingWrite = jest.fn(async () => 'written');
    await expect(recorder({ text: 'Write src/a.ts', tool: 'coding', hash: 'ch' }, codingWrite)).rejects.toBeInstanceOf(LedgerUnavailableError);
    expect(codingWrite).not.toHaveBeenCalled();

    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('QuotaExceededError'));
    await expect(beginCodingJob('Add a.txt', { conversationId: 'chat-quota' }, 1000)).rejects.toMatchObject({ code: 'LEDGER_WRITE_FAILED' });
  });
});
