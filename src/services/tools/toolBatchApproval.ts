/**
 * One prompt when a single model reply asks for several tools. The generation loop lists all calls that would ask the
 * person, asks once, and records the answer on each call: run it once, refuse it, or remember the yes for later.
 * A single call is left to the normal prompt in toolGate.
 */
import type { ToolCall } from './types';
import { approvalPromptInfo } from './toolGate';
import { setToolAllowedForChat, useToolApprovals } from './toolApprovals';
import { askForToolBatch, type ToolApprovalItem } from './toolApprovalRequests';
import { summarizeToolInput } from './toolAudit';

export async function preApproveToolCalls(calls: ToolCall[], chatId: string | undefined, signal?: AbortSignal): Promise<void> {
  const pending = calls
    .filter((call) => !call.approvalGrant)
    .map((call) => ({ call, info: approvalPromptInfo(call, chatId) }))
    .filter(({ info }) => info.prompt);
  if (pending.length < 2) return;
  const items: ToolApprovalItem[] = pending.map(({ call, info }) => ({
    tool: call.name, risk: info.risk, inputSummary: summarizeToolInput(call.arguments), allowAlways: info.allowAlways,
  }));
  const allowRun = pending.every(({ info }) => info.allowRun);
  const decision = await askForToolBatch(items, chatId, { signal, allowRun });
  if (decision === 'deny') {
    for (const { call } of pending) call.approvalGrant = 'deny';
    return;
  }
  if (decision === 'chat' && chatId) {
    for (const { call } of pending) setToolAllowedForChat(chatId, call.name, true);
  }
  if (decision === 'run' && chatId) {
    useToolApprovals.getState().grantRun(chatId);
  }
  if (decision === 'always') {
    for (const item of items) {
      if (item.allowAlways && item.risk !== 'send') useToolApprovals.getState().allowAlways(item.tool);
    }
  }
  for (const { call } of pending) call.approvalGrant = 'once';
}
