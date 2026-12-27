import AsyncStorage from '@react-native-async-storage/async-storage';
import { answerToolApproval, askForToolApproval, expireStaleToolApprovals } from '../../../src/services/tools/toolApprovalRequests';
import { LEDGER_STORAGE_KEY, createDurableJob, executionLedger, getDurableJob, updateDurableJob } from '../../../src/execution';

async function flush(times = 8): Promise<void> {
  for (let i = 0; i < times; i += 1) await Promise.resolve();
}

describe('durable tool approval waits (A08)', () => {
  beforeEach(async () => {
    jest.useRealTimers();
    await AsyncStorage.removeItem(LEDGER_STORAGE_KEY);
    await executionLedger.reload();
  });
  afterEach(() => { jest.useRealTimers(); });

  it('moves the chat job to waiting_approval, records approval with a scoped grant, and resumes it', async () => {
    const chatId = 'approval-chat-1';
    const jobId = 'chat:approval-chat-1:turn';
    await createDurableJob({ id: jobId, kind: 'chat', title: 'Send the invoice', owner: { chatId } });
    await updateDurableJob(jobId, { status: 'running' });

    const decision = askForToolApproval(
      { tool: 'email', risk: 'send', chatId, inputSummary: 'Send invoice 7', allowAlways: false },
      undefined,
      { idempotencyKey: 'email:invoice-7' },
    );
    await flush();
    const waitingJob = await getDurableJob(jobId);
    expect(waitingJob?.status).toBe('waiting_approval');
    const approval = executionLedger.peekApprovals();
    const request = Object.values(approval).find((a) => a.chatId === chatId)!;
    expect(request).toMatchObject({ state: 'waiting', tool: 'email', idempotencyKey: 'email:invoice-7', jobId });
    const pendingId = request.requestId;

    answerToolApproval(pendingId, 'once');
    await expect(decision).resolves.toBe('once');
    await flush();
    const answered = executionLedger.peekApprovals()[pendingId];
    expect(answered?.state).toBe('approved');
    expect(answered?.grantId).toBeTruthy();
    expect(executionLedger.getGrant(answered!.grantId!)?.tool).toBe('email');
    const running = await getDurableJob(jobId);
    expect(running?.status).toBe('running');
    expect(running?.approval?.state).toBe('approved');
  });

  it('records a denied approval and blocks the job', async () => {
    const chatId = 'approval-chat-2';
    const jobId = 'chat:approval-chat-2:turn';
    await createDurableJob({ id: jobId, kind: 'chat', title: 'Delete files', owner: { chatId } });
    await updateDurableJob(jobId, { status: 'running' });
    const decision = askForToolApproval({ tool: 'delete_file', risk: 'write', chatId, inputSummary: 'Delete a.txt', allowAlways: false });
    await flush();
    const request = Object.values(executionLedger.peekApprovals()).find((a) => a.chatId === chatId)!;
    answerToolApproval(request.requestId, 'deny');
    await expect(decision).resolves.toBe('deny');
    await flush();
    expect(executionLedger.peekApprovals()[request.requestId]?.state).toBe('denied');
    expect((await getDurableJob(jobId))?.status).toBe('blocked');
    expect(executionLedger.peekApprovals()[request.requestId]?.grantId).toBeUndefined();
  });

  it('auto-denies after a timeout and records the request as timed out', async () => {
    jest.useFakeTimers();
    const chatId = 'approval-chat-3';
    const jobId = 'chat:approval-chat-3:turn';
    await createDurableJob({ id: jobId, kind: 'chat', title: 'Unattended send', owner: { chatId } });
    await updateDurableJob(jobId, { status: 'running' });
    const decision = askForToolApproval(
      { tool: 'email', risk: 'send', chatId, inputSummary: 'Send report', allowAlways: false },
      undefined,
      { timeoutMs: 5000, idempotencyKey: 'email:report' },
    );
    await flush();
    await jest.advanceTimersByTimeAsync(5000);
    await expect(decision).resolves.toBe('deny');
    await flush();
    const request = Object.values(executionLedger.peekApprovals()).find((a) => a.chatId === chatId)!;
    expect(request.state).toBe('timed_out');
    expect(request.idempotencyKey).toBe('email:report');
    expect((await getDurableJob(jobId))?.status).toBe('blocked');
    expect(expireStaleToolApprovals(1, Date.now() + 10000)).toEqual([]);
  });

  it('times out a pending prompt through the stale sweep', async () => {
    const chatId = 'approval-chat-4';
    const decision = askForToolApproval({ tool: 'email', risk: 'send', chatId, inputSummary: 'Send', allowAlways: false });
    await flush();
    const request = Object.values(executionLedger.peekApprovals()).find((a) => a.chatId === chatId)!;
    expect(expireStaleToolApprovals(60000, Date.now() + 120000)).toEqual([request.requestId]);
    await expect(decision).resolves.toBe('deny');
    await flush();
    expect(executionLedger.peekApprovals()[request.requestId]?.state).toBe('timed_out');
  });
});
