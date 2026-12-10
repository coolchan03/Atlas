/**
 * Remote usage owner: tokens, money and time per remote reply, and the monthly spend cap that
 * stops further remote calls. The generation service calls assertWithinMonthlyCap before a remote
 * dispatch and recordRemoteUsage after it. Local replies are never counted here.
 */
import type { Message } from '../types';
import { useChatStore } from '../stores/chatStore';
import { useRemoteUsageStore, type UsageEntry, type UsageSettings } from '../stores/remoteUsageStore';
import { showMoney } from '../currency/convert';

/** Thrown before a remote call when this month's spend has reached the cap. */
export class RemoteCapReachedError extends Error {}

const TOKENS_PER_MILLION = 1_000_000;

/** A rough token count from text length, the same estimate the remote meta already uses. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function costOf(inputTokens: number, outputTokens: number, prices: UsageSettings): number {
  return (inputTokens * prices.inputPricePerMTok + outputTokens * prices.outputPricePerMTok) / TOKENS_PER_MILLION;
}

/** Midnight on the first day of the month that contains `now`. */
export function monthStart(now: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

/** Total cost of the entries logged at or after `since`, optionally limited to one chat or project. */
export function spentSince(entries: UsageEntry[], since: number, scope: { conversationId?: string; projectId?: string } = {}): number {
  return entries
    .filter((e) => e.at >= since)
    .filter((e) => !scope.conversationId || e.conversationId === scope.conversationId)
    .filter((e) => !scope.projectId || e.projectId === scope.projectId)
    .reduce((sum, e) => sum + e.costUnits, 0);
}

/** Refuses a remote call once this month's spend has reached the cap. A cap of 0 means no cap. */
export function assertWithinMonthlyCap(now: number = Date.now()): void {
  const { entries, settings } = useRemoteUsageStore.getState();
  if (settings.monthlyCap <= 0) return;
  const spent = spentSince(entries, monthStart(now));
  if (spent >= settings.monthlyCap) {
    throw new RemoteCapReachedError(
      `Monthly cap reached: ${showMoney(spent)} of ${showMoney(settings.monthlyCap)} spent this month. Remote replies stay paused until next month or until the cap is raised.`,
    );
  }
}

/** Logs one finished remote reply. The reply is the assistant message finalized since `startedAt`. */
export function recordRemoteUsage(conversationId: string, messages: Message[], startedAt: number): void {
  const conversation = useChatStore.getState().conversations.find((c) => c.id === conversationId);
  const reply = (conversation?.messages ?? []).filter((m) => m.role === 'assistant' && m.timestamp >= startedAt).pop();
  const inputTokens = messages.reduce((n, m) => n + estimateTokens(m.content ?? ''), 0);
  const outputTokens = reply?.generationMeta?.tokenCount ?? 0;
  const { settings } = useRemoteUsageStore.getState();
  useRemoteUsageStore.getState().append({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    conversationId,
    projectId: conversation?.projectId,
    at: Date.now(),
    inputTokens,
    outputTokens,
    costUnits: costOf(inputTokens, outputTokens, settings),
    durationMs: Math.max(0, Date.now() - startedAt),
  });
}

export interface UsageTotals { replies: number; inputTokens: number; outputTokens: number; costUnits: number; durationMs: number }

/** Sums a list of entries into one set of totals. */
export function usageTotals(entries: UsageEntry[]): UsageTotals {
  return entries.reduce<UsageTotals>((t, e) => ({
    replies: t.replies + 1,
    inputTokens: t.inputTokens + e.inputTokens,
    outputTokens: t.outputTokens + e.outputTokens,
    costUnits: t.costUnits + e.costUnits,
    durationMs: t.durationMs + e.durationMs,
  }), { replies: 0, inputTokens: 0, outputTokens: 0, costUnits: 0, durationMs: 0 });
}
