/**
 * Asks the person before a tool that acts on the phone or their files runs. The tool gate awaits askForToolApproval, and
 * the ToolApprovalHost shows the pending request and answers it through answerToolApproval. The service owns the waiting
 * calls; the reactive store only projects the pending list for the screen.
 *
 * Every request and answer is also recorded in the durable execution ledger (waiting, approved, denied, timed out).
 * A request may carry a timeout and an idempotency key, so an unattended job resumes only with a scoped approval grant.
 */
import { create } from 'zustand';
import type { ToolRiskClass } from './toolPolicy';
import { setToolAllowedForChat, useToolApprovals } from './toolApprovals';
import { requestJobApproval, resolveApproval, resumeDurableJobAfterApproval } from '../../execution';

/** once: run this call only. chat: run it and allow this tool for the chat. run: allow the coding run in this chat. always: every chat (never for send tools or token MCP). deny: do not run it. */
export type ToolApprovalDecision = 'once' | 'chat' | 'run' | 'always' | 'deny';

export interface ToolApprovalItem {
  tool: string;
  risk: ToolRiskClass;
  inputSummary: string;
  /** False for send tools and tools on a token-protected MCP server: the prompt hides "Always allow". */
  allowAlways: boolean;
}

export interface ToolApprovalRequest {
  id: string;
  tool: string;
  risk: ToolRiskClass;
  chatId: string | undefined;
  inputSummary: string;
  /** False for send tools and tools on a token-protected MCP server: the prompt hides "Always allow". */
  allowAlways: boolean;
  /** True when the prompt may offer "Allow all in this chat": a coding chat whose built-in tools the run covers. */
  allowRun?: boolean;
  /** Dry-run preview of the file or document change shown before the person approves (audit AG-021). */
  dryRun?: string;
  /** Set when one reply asked for several tools: the prompt lists all of them and answers once. */
  items?: ToolApprovalItem[];
}

interface ToolApprovalRequestState {
  pending: ToolApprovalRequest[];
}

export const useToolApprovalRequests = create<ToolApprovalRequestState>()(() => ({ pending: [] }));

const waiting = new Map<string, (decision: ToolApprovalDecision, expired?: boolean) => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const askedAt = new Map<string, number>();
let sequence = 0;

export interface ToolApprovalOptions {
  /** Refuse the call automatically when the person does not answer in this time. */
  timeoutMs?: number;
  /** A stable key for the action, kept with the approval and its scoped grant in the ledger. */
  idempotencyKey?: string;
  /** Dry-run preview that arrives after the prompt is queued, so queuing stays synchronous. */
  dryRun?: Promise<string | undefined>;
}

function ledgerRecordDecision(id: string, decision: ToolApprovalDecision | 'timed_out'): void {
  void resolveApproval(id, decision)
    .then(() => decision === 'timed_out' || decision === 'deny' ? undefined : resumeDurableJobAfterApproval(id))
    .catch(() => undefined);
}

/**
 * Resolves when the person answers. A call whose signal is aborted first (the chat was stopped) is denied, so a stopped
 * chat never leaves a prompt waiting or a tool running. With `timeoutMs`, no answer settles as denied and is recorded as timed out.
 */
export function askForToolApproval(request: Omit<ToolApprovalRequest, 'id'>, signal?: AbortSignal, options: ToolApprovalOptions = {}): Promise<ToolApprovalDecision> {
  if (signal?.aborted) return Promise.resolve('deny');
  const id = `tool-approval-${Date.now()}-${++sequence}`;
  return new Promise((resolve) => {
    const settle = (decision: ToolApprovalDecision, expired = false) => {
      if (!waiting.delete(id)) return;
      const timer = timers.get(id);
      if (timer) clearTimeout(timer);
      timers.delete(id);
      askedAt.delete(id);
      signal?.removeEventListener('abort', onAbort);
      useToolApprovalRequests.setState((s) => ({ pending: s.pending.filter((r) => r.id !== id) }));
      ledgerRecordDecision(id, expired ? 'timed_out' : decision);
      resolve(decision);
    };
    const onAbort = () => settle('deny');
    waiting.set(id, settle);
    askedAt.set(id, Date.now());
    signal?.addEventListener('abort', onAbort);
    if (options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0) {
      timers.set(id, setTimeout(() => settle('deny', true), options.timeoutMs));
    }
    useToolApprovalRequests.setState((s) => ({ pending: [...s.pending, { id, ...request }] }));
    if (options.dryRun) {
      void options.dryRun.then((text) => {
        if (!text) return;
        useToolApprovalRequests.setState((s) => ({ pending: s.pending.map((r) => (r.id === id && !r.dryRun ? { ...r, dryRun: text } : r)) }));
      }).catch(() => undefined);
    }
    void requestJobApproval({
      requestId: id, tool: request.tool, risk: request.risk, chatId: request.chatId, inputSummary: request.inputSummary,
      scope: request.chatId ?? 'once',
      ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
      ...(options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}),
    }).catch(() => undefined);
  });
}

/**
 * One prompt for several tool calls in the same reply. The person answers once for the whole list. "Always allow" is
 * offered only when every call in the list may be always allowed (no send tools, no token-protected MCP servers).
 */
export function askForToolBatch(items: ToolApprovalItem[], chatId: string | undefined, options: { signal?: AbortSignal; allowRun?: boolean; timeoutMs?: number; idempotencyKey?: string } = {}): Promise<ToolApprovalDecision> {
  const allowAlways = items.length > 0 && items.every((item) => item.allowAlways && item.risk !== 'send');
  const extra: ToolApprovalOptions = { ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}), ...(options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}) };
  return askForToolApproval({ tool: items[0].tool, risk: items[0].risk, chatId, inputSummary: '', allowAlways, allowRun: options.allowRun, items }, options.signal, extra);
}

/** The prompt's buttons call this. 'chat' also allows the tool for that chat, so later calls run without a prompt. */
export function answerToolApproval(id: string, decision: ToolApprovalDecision): void {
  const settle = waiting.get(id);
  if (!settle) return;
  const request = useToolApprovalRequests.getState().pending.find((r) => r.id === id);
  const items = request?.items?.length ? request.items : request ? [{ tool: request.tool, risk: request.risk, inputSummary: request.inputSummary, allowAlways: request.allowAlways }] : [];
  if (decision === 'chat' && request?.chatId) {
    for (const item of items) setToolAllowedForChat(request.chatId, item.tool, true);
  }
  if (decision === 'run' && request?.chatId) {
    useToolApprovals.getState().grantRun(request.chatId);
  }
  // Always is offered only for tools that stay on the phone; a send tool or a token-protected MCP server asks every time.
  if (decision === 'always' && request?.allowAlways) {
    for (const item of items) if (item.allowAlways && item.risk !== 'send') useToolApprovals.getState().allowAlways(item.tool);
  }
  settle(decision);
}

/** Times out still-pending prompts older than maxAgeMs. Returns the ids that were timed out. */
export function expireStaleToolApprovals(maxAgeMs: number, now = Date.now()): string[] {
  const expired: string[] = [];
  for (const [id, at] of askedAt) {
    if (now - at < maxAgeMs) continue;
    const settle = waiting.get(id);
    if (!settle) continue;
    expired.push(id);
    settle('deny', true);
  }
  return expired;
}

/** True while a prompt for this request id is still on screen. */
export const isToolApprovalPending = (id: string): boolean => waiting.has(id);
