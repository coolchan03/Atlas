import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  LEDGER_STORAGE_KEY, createDurableJob, executionLedger, getDurableJob, updateDurableJob,
} from '../../../src/execution';
import { beginChatExecution, clearActiveJobFor, finishChatExecution, runRecordedToolCall } from '../../../src/execution/chatExecution';
import type { ToolCall, ToolResult } from '../../../src/services/tools/types';

const okResult = (tc: ToolCall, content: string): ToolResult => ({ ...(tc.id ? { toolCallId: tc.id } : {}), name: tc.name, status: 'ok', content, durationMs: 1 });

describe('chat execution ledger integration', () => {
  beforeEach(async () => {
    await AsyncStorage.removeItem(LEDGER_STORAGE_KEY);
    await executionLedger.reload();
  });

  it('records a tool intent and completion receipt, and skips a committed side effect after an app restart', async () => {
    const chatId = 'chat-exec-1';
    const jobId = 'goal:chat-exec-1:100';
    await createDurableJob({ id: jobId, kind: 'goal', title: 'Goal: Send the invoice', owner: { chatId } });
    await updateDurableJob(jobId, { status: 'running' });
    expect(await beginChatExecution({ chatId, jobId, kind: 'goal', title: 'Goal: Send the invoice' })).toBe(jobId);

    const sendCall: ToolCall = { id: 'call-1', name: 'email', arguments: { action: 'send', to: 'client@example.test', body: 'Invoice 7' } };
    const send = jest.fn(async () => okResult(sendCall, 'Email sent to client@example.test'));
    const first = await runRecordedToolCall(sendCall, chatId, send);
    expect(first.content).toBe('Email sent to client@example.test');
    expect(send).toHaveBeenCalledTimes(1);
    const afterFirst = await getDurableJob(jobId);
    expect(afterFirst?.steps[0].intent).toMatchObject({ tool: 'email' });
    expect(afterFirst?.steps[0].intent?.idempotencyKey).toContain(jobId);
    expect(afterFirst?.steps[0].receipt?.idempotencyKey).toMatch(/^email:/);
    expect(afterFirst?.steps[0].receipt?.ok).toBe(true);
    expect(afterFirst?.steps[0].intent?.argsPreview).toContain('client@example.test');

    // Force close: memory is lost and the ledger is read from storage again. The running job becomes paused.
    clearActiveJobFor(chatId);
    await executionLedger.reload();
    const recovered = await getDurableJob(jobId);
    expect(recovered?.status).toBe('paused');
    expect(recovered?.recoveredAt).toBeDefined();

    // The user resumes: the job gets resumedAt, so a replayed action call is answered from its receipt.
    expect(await beginChatExecution({ chatId, jobId, kind: 'goal', title: 'Goal: Send the invoice' })).toBe(jobId);
    expect((await getDurableJob(jobId))?.resumedAt).toBeDefined();
    const sendAgain = jest.fn(async () => okResult(sendCall, 'Email sent again'));
    const replay = await runRecordedToolCall(sendCall, chatId, sendAgain);
    expect(sendAgain).not.toHaveBeenCalled();
    expect(replay.status).toBe('ok');
    expect(replay.content).toContain('Not run again');
    expect(replay.content).toContain('Email sent to client@example.test');

    // A different recipient is a different action and runs normally.
    const otherCall: ToolCall = { id: 'call-2', name: 'email', arguments: { action: 'send', to: 'other@example.test', body: 'Invoice 7' } };
    const other = jest.fn(async () => okResult(otherCall, 'Email sent to other@example.test'));
    expect((await runRecordedToolCall(otherCall, chatId, other)).content).toBe('Email sent to other@example.test');
    expect(other).toHaveBeenCalledTimes(1);

    // A read-only lookup with the same arguments is never skipped: the model may need to look again.
    const searchCall: ToolCall = { id: 'call-3', name: 'web_search', arguments: { query: 'vat rate' } };
    const search = jest.fn(async () => okResult(searchCall, 'Results for vat rate'));
    await runRecordedToolCall(searchCall, chatId, search);
    await runRecordedToolCall(searchCall, chatId, search);
    expect(search).toHaveBeenCalledTimes(2);

    await finishChatExecution(chatId, jobId, { status: 'done' });
    expect((await getDurableJob(jobId))?.status).toBe('done');
  });

  it('does not repeat an action when the same job resumed before the side effect was committed', async () => {
    const chatId = 'chat-exec-2';
    const jobId = 'chat:chat-exec-2:manual';
    await createDurableJob({ id: jobId, kind: 'chat', title: 'Chat turn', owner: { chatId } });
    await updateDurableJob(jobId, { status: 'running' });
    await beginChatExecution({ chatId, jobId, kind: 'chat', title: 'Chat turn' });
    const call: ToolCall = { id: 'fail-1', name: 'email', arguments: { action: 'send', to: 'a@example.test' } };
    const failing = jest.fn(async () => ({ ...okResult(call, ''), status: 'error' as const, error: 'SMTP down', content: 'Failed to send' }));
    await runRecordedToolCall(call, chatId, failing);
    const job = await getDurableJob(jobId);
    expect(job?.steps[0].status).toBe('failed');
    expect(job?.steps[0].receipt?.ok).toBe(false);

    // After a restart and resume, a call without a committed successful receipt runs again.
    clearActiveJobFor(chatId);
    await beginChatExecution({ chatId, jobId, kind: 'chat', title: 'Chat turn' });
    const retry = jest.fn(async () => okResult(call, 'Email sent to a@example.test'));
    expect((await runRecordedToolCall(call, chatId, retry)).content).toBe('Email sent to a@example.test');
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
