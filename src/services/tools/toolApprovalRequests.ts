/**
 * Asks the person before a tool that acts on the phone or their files runs. The tool gate awaits askForToolApproval, and
 * the ToolApprovalHost shows the pending request and answers it through answerToolApproval. The service owns the waiting
 * calls; the reactive store only projects the pending list for the screen.
 */
import { create } from 'zustand';
import type { ToolRiskClass } from './toolPolicy';
import { setToolAllowedForChat, useToolApprovals } from './toolApprovals';

/** once: run this call only. chat: run it and allow this tool for the chat from now on. deny: do not run it. */
export type ToolApprovalDecision = 'once' | 'chat' | 'always' | 'deny';

export interface ToolApprovalRequest {
  id: string;
  tool: string;
  risk: ToolRiskClass;
  chatId: string | undefined;
  inputSummary: string;
}

interface ToolApprovalRequestState {
  pending: ToolApprovalRequest[];
}

export const useToolApprovalRequests = create<ToolApprovalRequestState>()(() => ({ pending: [] }));

const waiting = new Map<string, (decision: ToolApprovalDecision) => void>();
let sequence = 0;

/**
 * Resolves when the person answers. A call whose signal is aborted first (the chat was stopped) is denied, so a stopped
 * chat never leaves a prompt waiting or a tool running.
 */
export function askForToolApproval(request: Omit<ToolApprovalRequest, 'id'>, signal?: AbortSignal): Promise<ToolApprovalDecision> {
  if (signal?.aborted) return Promise.resolve('deny');
  const id = `tool-approval-${Date.now()}-${++sequence}`;
  return new Promise((resolve) => {
    const settle = (decision: ToolApprovalDecision) => {
      if (!waiting.delete(id)) return;
      signal?.removeEventListener('abort', onAbort);
      useToolApprovalRequests.setState((s) => ({ pending: s.pending.filter((r) => r.id !== id) }));
      resolve(decision);
    };
    const onAbort = () => settle('deny');
    waiting.set(id, settle);
    signal?.addEventListener('abort', onAbort);
    useToolApprovalRequests.setState((s) => ({ pending: [...s.pending, { id, ...request }] }));
  });
}

/** The prompt's buttons call this. 'chat' also allows the tool for that chat, so later calls run without a prompt. */
export function answerToolApproval(id: string, decision: ToolApprovalDecision): void {
  const settle = waiting.get(id);
  if (!settle) return;
  const request = useToolApprovalRequests.getState().pending.find((r) => r.id === id);
  if (decision === 'chat' && request?.chatId) setToolAllowedForChat(request.chatId, request.tool, true);
  // Always is offered only for tools that stay on the phone; a send tool asks every time, so it is never remembered here.
  if (decision === 'always' && request && request.risk !== 'send') useToolApprovals.getState().allowAlways(request.tool);
  settle(decision);
}
