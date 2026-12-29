/* eslint-disable max-params, complexity -- Event validation, dedupe, retries, cooldowns and failure history stay in one runner. */
/**
 * Runs webhook rules for one event. The same event id is handled once, retries are bounded, cooldowns and project scope
 * are enforced, and private events never reach a rule or history. A static action target is never built from event
 * text, so instructions inside an event stay data. Inbound requests are verified with an HMAC signature and a fresh
 * timestamp before they enter this runner.
 */
import { sha256 } from 'js-sha256';
import {
  eventSummary, redactEventPayload, validateEvent, type EventEnvelope,
} from './eventCatalog';
import {
  useWebhookStore, type FailedWebhook, type WebhookCondition, type WebhookHistoryEntry, type WebhookRule,
} from './webhookStore';
import { runHookCommand } from './hookRunner';
import { generateId } from '../utils/generateId';
import { fetchWithDeadline } from '../utils/fetchWithDeadline';

export interface WebhookActionOutcome { ok: boolean; note?: string }
export type WebhookActionRunner = (rule: WebhookRule, event: EventEnvelope) => Promise<WebhookActionOutcome>;

export interface WebhookRunDeps {
  runAction?: WebhookActionRunner;
  onlyRuleIds?: string[];
  retryDelayMs?: number;
  now?: number;
}

export interface WebhookRunResult {
  duplicate: boolean;
  blocked?: string;
  matched: number;
  ran: WebhookHistoryEntry[];
  notes: string[];
}

export interface WebhookDryRun {
  ok: boolean;
  reason?: string;
  matchedRules: Array<{ id: string; name: string; action: WebhookRule['action']['kind'] }>;
  preview?: { event: Record<string, unknown>; payload: Record<string, unknown> };
}

function valueAtPath(source: Record<string, unknown>, path: string): unknown {
  let current: unknown = source;
  for (const part of path.split('.')) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

/** True when all conditions of a rule match event fields. No condition matches every event. */
export function conditionsMatch(conditions: readonly WebhookCondition[], payload: Record<string, unknown>): boolean {
  return conditions.every((condition) => {
    const value = valueAtPath(payload, condition.field);
    if (typeof condition.exists === 'boolean') return condition.exists ? value !== undefined : value === undefined;
    return Object.is(value, condition.equals) || String(value ?? '') === String(condition.equals ?? '');
  });
}

/** True when a rule applies to an event: enabled, same event, scope and conditions match. */
export function ruleMatches(rule: WebhookRule, event: EventEnvelope): boolean {
  if (!rule.enabled || rule.event !== event.name) return false;
  if (rule.scope && rule.scope.projectId !== undefined && rule.scope.projectId !== null && rule.scope.projectId !== event.projectId) return false;
  return conditionsMatch(rule.conditions, event.payload);
}

/** Runs one action. The command or address comes from the rule only; event data travels as JSON. */
export const runWebhookAction: WebhookActionRunner = async (rule, event) => {
  if (rule.action.kind === 'command') {
    const reply = await runHookCommand(rule.action.command ?? '', {
      timeoutMs: 15_000, event: 'post_tool_call', payload: JSON.stringify(eventSummary(event)),
    });
    return reply.code === 0 ? { ok: true } : { ok: false, note: reply.note || `The webhook command exited with code ${reply.code}.` };
  }
  if (!rule.outboundOptIn) return { ok: false, note: 'Outbound webhooks are off. Turn them on for this rule before it sends data.' };
  if (!/^https?:\/\//i.test(rule.action.url ?? '')) return { ok: false, note: 'The webhook address is not valid.' };
  try {
    const res = await fetchWithDeadline(rule.action.url!, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ event: eventSummary(event), payload: redactEventPayload(event.payload) }),
    }, { ms: 15_000 });
    return res.ok ? { ok: true } : { ok: false, note: `The webhook address answered with status ${res.status}.` };
  } catch (error) {
    return { ok: false, note: `The webhook request failed: ${(error as Error).message}` };
  }
};

function historyEntry(rule: WebhookRule, event: EventEnvelope, status: WebhookHistoryEntry['status'], attempts: number, at: number, note = ''): WebhookHistoryEntry {
  return {
    id: generateId(), ruleId: rule.id, ruleName: rule.name, eventId: event.id, eventName: event.name,
    status, attempts, at, ...(note ? { note } : {}),
  };
}

async function wait(ms: number): Promise<void> {
  if (ms <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** Runs matching webhook rules once for an event. Never throws; failures become notes and a recoverable record. */
export async function runWebhookEvent(event: EventEnvelope, deps: WebhookRunDeps = {}): Promise<WebhookRunResult> {
  const store = useWebhookStore.getState();
  const problem = validateEvent(event);
  if (problem) return { duplicate: false, blocked: problem, matched: 0, ran: [], notes: [problem] };
  if (store.disabledAll) {
    const note = 'All webhooks are off. Turn them on before events can run rules.';
    return { duplicate: false, blocked: note, matched: 0, ran: [], notes: [note] };
  }
  if (store.seenIds[event.id]) return { duplicate: true, matched: 0, ran: [], notes: ['This event was already handled and was not run again.'] };
  const depth = typeof event.payload.depth === 'number' ? event.payload.depth : 0;
  if (depth > 2) {
    const note = 'The event chain is too deep. It was stopped to prevent a loop.';
    return { duplicate: false, blocked: note, matched: 0, ran: [], notes: [note] };
  }
  const now = deps.now ?? Date.now();
  const only = deps.onlyRuleIds ? new Set(deps.onlyRuleIds) : null;
  const rules = store.rules.filter((rule) => ruleMatches(rule, event) && (!only || only.has(rule.id)));
  if (!rules.length) return { duplicate: false, matched: 0, ran: [], notes: [] };

  store.markSeen(event.id, now);
  const run = deps.runAction ?? runWebhookAction;
  const ran: WebhookHistoryEntry[] = [];
  const notes: string[] = [];
  const failedRuleIds: string[] = [];
  for (const rule of rules) {
    const last = [...store.history].reverse().find((row) => row.ruleId === rule.id && row.status !== 'skipped');
    if (last && rule.cooldownMs > 0 && now - last.at < rule.cooldownMs) {
      const note = `${rule.name} is in its cooldown and did not run.`;
      const entry = historyEntry(rule, event, 'skipped', 0, now, note);
      store.addHistory(entry); ran.push(entry); notes.push(note);
      continue;
    }
    if (rule.action.kind === 'http' && !rule.outboundOptIn) {
      const note = `${rule.name} needs outbound permission before it can send data.`;
      const entry = historyEntry(rule, event, 'failed', 1, now, note);
      store.addHistory(entry); ran.push(entry); notes.push(note); failedRuleIds.push(rule.id);
      continue;
    }
    let attempts = 0;
    let outcome: WebhookActionOutcome = { ok: false, note: 'The webhook action did not run.' };
    for (let tryIndex = 0; tryIndex <= rule.retryLimit; tryIndex += 1) {
      attempts = tryIndex + 1;
      try { outcome = await run(rule, event); } catch (error) { outcome = { ok: false, note: (error as Error).message }; }
      if (outcome.ok) break;
      if (tryIndex < rule.retryLimit) await wait(deps.retryDelayMs ?? 0);
    }
    const entry = historyEntry(rule, event, outcome.ok ? 'passed' : 'failed', attempts, now, outcome.ok ? '' : outcome.note ?? 'The webhook action failed.');
    store.addHistory(entry); ran.push(entry);
    if (!outcome.ok) { failedRuleIds.push(rule.id); if (entry.note) notes.push(entry.note); }
  }
  if (failedRuleIds.length) store.addFailed({ event, ruleIds: failedRuleIds, at: now });
  return { duplicate: false, matched: rules.length, ran, notes };
}

/** Re-runs only the failed rules of a saved event after the cause is fixed. A completed rule is never repeated. */
export async function recoverFailedWebhook(eventId: string, deps: WebhookRunDeps = {}): Promise<WebhookRunResult> {
  const store = useWebhookStore.getState();
  const failed: FailedWebhook | undefined = store.takeFailed(eventId);
  if (!failed) return { duplicate: false, blocked: 'No failed webhook event with that id was found.', matched: 0, ran: [], notes: ['No failed webhook event with that id was found.'] };
  store.forgetSeen(eventId);
  return runWebhookEvent(failed.event, { ...deps, onlyRuleIds: failed.ruleIds });
}

/** Shows which rules would run and a redacted payload. It never calls an action or writes history. */
export function dryRunWebhookEvent(event: EventEnvelope): WebhookDryRun {
  const problem = validateEvent(event);
  if (problem) return { ok: false, reason: problem, matchedRules: [] };
  const store = useWebhookStore.getState();
  if (store.disabledAll) return { ok: false, reason: 'All webhooks are off.', matchedRules: [] };
  const matchedRules = store.rules.filter((rule) => ruleMatches(rule, event))
    .map((rule) => ({ id: rule.id, name: rule.name, action: rule.action.kind }));
  return {
    ok: true, matchedRules,
    preview: { event: eventSummary(event), payload: redactEventPayload(event.payload) },
  };
}

export interface InboundVerificationInput {
  body: string;
  signature: string;
  timestamp: string | number;
  secret: string;
  now?: number;
  maxAgeMs?: number;
}

export interface InboundVerification {
  ok: boolean;
  reason?: string;
  ageMs?: number;
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Checks the sender signature and timestamp freshness of an inbound webhook before it is accepted. */
export function verifyInboundWebhook(input: InboundVerificationInput): InboundVerification {
  const now = input.now ?? Date.now();
  const timestamp = Number(input.timestamp);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return { ok: false, reason: 'The webhook timestamp is missing or not valid.' };
  const ageMs = now - timestamp;
  const maxAgeMs = input.maxAgeMs ?? 5 * 60 * 1000;
  if (ageMs > maxAgeMs) return { ok: false, reason: 'The webhook is too old. Check the clock and send it again.', ageMs };
  if (ageMs < -60_000) return { ok: false, reason: 'The webhook timestamp is in the future.', ageMs };
  if (!input.secret) return { ok: false, reason: 'No webhook secret is set, so the sender cannot be verified.' };
  const expected = sha256.hmac(String(input.secret), `${timestamp}.${input.body}`);
  const given = String(input.signature ?? '').trim().replace(/^sha256=/i, '').toLowerCase();
  if (!given || !safeEqual(given, expected.toLowerCase())) return { ok: false, reason: 'The webhook signature does not match.', ageMs };
  return { ok: true, ageMs };
}
