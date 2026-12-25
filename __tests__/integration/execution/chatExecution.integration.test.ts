import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  LEDGER_STORAGE_KEY, createDurableJob, executionLedger, getDurableJob, hashInput, listPendingReconciliations, reconcileJobStep, recordStepIntent, updateDurableJob,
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

  it('stops for review when the app closes after an external action starts and before its receipt is saved, and never replays it', async () => {
    const chatId = 'chat-exec-3';
    const jobId = 'chat:chat-exec-3:crash';
    await createDurableJob({ id: jobId, kind: 'chat', title: 'Send payment', owner: { chatId } });
    await updateDurableJob(jobId, { status: 'running' });
    const call: ToolCall = { id: 'pay-1', name: 'payment', arguments: { amount: 50, to: 'vendor@example.test' } };
    await recordStepIntent(jobId, {
      id: 'tool-pay-1', title: 'payment (send)', tool: call.name, idempotencyKey: `${jobId}:tool-pay-1`,
      receiptKey: `payment:${hashInput(call.arguments)}`, argsHash: hashInput(call.arguments), argsPreview: JSON.stringify(call.arguments), irreversible: true,
    });

    // Force close right after the external action ran, before a receipt could be saved.
    await executionLedger.reload();
    const recovered = await getDurableJob(jobId);
    expect(recovered?.status).toBe('blocked');
    expect(recovered?.steps[0].status).toBe('pending_reconciliation');
    expect(recovered?.steps[0].receipt).toBeUndefined();
    const pending = await listPendingReconciliations(jobId);
    expect(pending).toHaveLength(1);
    expect(pending[0].idempotencyToken).toBe(recovered?.steps[0].intent?.idempotencyToken);

    // Opening the chat keeps the job blocked and refuses every tool until the outcome is checked.
    expect(await beginChatExecution({ chatId, jobId, kind: 'chat', title: 'Send payment' })).toBe(jobId);
    expect((await getDurableJob(jobId))?.status).toBe('blocked');
    const pay = jest.fn(async () => okResult(call, 'Payment sent'));
    const held = await runRecordedToolCall(call, chatId, pay);
    expect(held.status).toBe('error');
    expect(held.error).toContain('Check it');
    expect(pay).not.toHaveBeenCalled();

    // A person confirms it did complete: no call runs again after resume.
    await reconcileJobStep(jobId, 'tool-pay-1', { committed: true, summary: 'Payment is in the bank feed.' });
    expect((await getDurableJob(jobId))?.status).toBe('paused');
    await beginChatExecution({ chatId, jobId, kind: 'chat', title: 'Send payment' });
    const replay = await runRecordedToolCall(call, chatId, pay);
    expect(pay).not.toHaveBeenCalled();
    expect(replay.content).toContain('Not run again');
    await finishChatExecution(chatId, jobId, { status: 'done' });
    expect((await getDurableJob(jobId))?.status).toBe('done');
  });

  it('retries a safe read-only step after a restart', async () => {
    const chatId = 'chat-exec-4';
    const jobId = 'chat:chat-exec-4:read';
    await createDurableJob({ id: jobId, kind: 'chat', title: 'Read a file', owner: { chatId } });
    await updateDurableJob(jobId, { status: 'running' });
    await recordStepIntent(jobId, { id: 'tool-read', title: 'read_file (read)', tool: 'read_file', argsHash: 'rh', argsPreview: '{"path":"notes.txt"}' });
    await executionLedger.reload();
    expect((await getDurableJob(jobId))?.status).toBe('paused');
    expect((await getDurableJob(jobId))?.steps[0].status).toBe('queued');
    await beginChatExecution({ chatId, jobId, kind: 'chat', title: 'Read a file' });
    const readCall: ToolCall = { id: 'read-1', name: 'read_file', arguments: { path: 'notes.txt' } };
    const read = jest.fn(async () => okResult(readCall, 'notes'));
    expect((await runRecordedToolCall(readCall, chatId, read)).content).toBe('notes');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('returns a truthful review error and never replays when an irreversible tool throws after it starts (L05)', async () => {
    const chatId = 'chat-exec-5';
    const jobId = 'chat:chat-exec-5:throw';
    await createDurableJob({ id: jobId, kind: 'chat', title: 'Send payment', owner: { chatId } });
    await updateDurableJob(jobId, { status: 'running' });
    await beginChatExecution({ chatId, jobId, kind: 'chat', title: 'Send payment' });
    const call: ToolCall = { id: 'pay-throw', name: 'payment', arguments: { amount: 50, to: 'vendor@example.test' } };
    const pay = jest.fn(async () => { throw new Error('connection closed after request was accepted'); });
    const held = await runRecordedToolCall(call, chatId, pay);
    expect(pay).toHaveBeenCalledTimes(1);
    expect(held.status).toBe('error');
    expect(held.error).toContain('outcome is unknown');

    const job = await getDurableJob(jobId);
    expect(job?.status).toBe('blocked');
    expect(job?.steps[0].status).toBe('pending_reconciliation');
    expect(job?.steps[0].receipt).toBeUndefined();

    // A fresh process still blocks the job and does not run the action again.
    clearActiveJobFor(chatId);
    await executionLedger.reload();
    await beginChatExecution({ chatId, jobId, kind: 'chat', title: 'Send payment' });
    const replay = jest.fn(async () => okResult(call, 'Payment sent again'));
    const blocked = await runRecordedToolCall(call, chatId, replay);
    expect(blocked.status).toBe('error');
    expect(replay).not.toHaveBeenCalled();

    // After a person confirms it committed, no call runs again on resume.
    await reconcileJobStep(jobId, job?.steps[0].id ?? 'tool-1', { committed: true, summary: 'Payment appears in the bank feed.' });
    await beginChatExecution({ chatId, jobId, kind: 'chat', title: 'Send payment' });
    const reused = await runRecordedToolCall(call, chatId, replay);
    expect(reused.content).toContain('Not run again');
    expect(replay).not.toHaveBeenCalled();
    await finishChatExecution(chatId, jobId, { status: 'done' });
  });
});
