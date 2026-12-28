/**
 * Webhook rules and their local record. A rule is an event, optional conditions and scope, one static action, a retry
 * limit and a cooldown. Rules that send data outside the device need an explicit opt-in. History keeps only small
 * event summaries, never private text or secrets.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isEventName } from './eventCatalog';
import { generateId } from '../utils/generateId';
import type { EventEnvelope, EventName } from './eventCatalog';

export interface WebhookCondition { field: string; equals?: unknown; exists?: boolean }
export interface WebhookScope { projectId?: string | null }
export interface WebhookAction { kind: 'command' | 'http'; command?: string; url?: string }

export interface WebhookRule {
  id: string;
  name: string;
  event: EventName;
  conditions: WebhookCondition[];
  scope?: WebhookScope;
  action: WebhookAction;
  retryLimit: number;
  cooldownMs: number;
  enabled: boolean;
  outboundOptIn: boolean;
  createdAt: number;
}

export type WebhookRunStatus = 'passed' | 'failed' | 'skipped' | 'duplicate';

export interface WebhookHistoryEntry {
  id: string;
  ruleId: string;
  ruleName: string;
  eventId: string;
  eventName: string;
  status: WebhookRunStatus;
  attempts: number;
  at: number;
  note?: string;
}

export interface FailedWebhook {
  event: EventEnvelope;
  ruleIds: string[];
  at: number;
}

export const WEBHOOK_LIMITS = { rules: 50, history: 200, retryLimit: 5, cooldownMs: 24 * 60 * 60 * 1000 };

export interface NewWebhookRule {
  name?: string;
  event: EventName;
  conditions?: WebhookCondition[];
  scope?: WebhookScope;
  action: WebhookAction;
  retryLimit?: number;
  cooldownMs?: number;
  outboundOptIn?: boolean;
}

function cleanConditions(value: unknown): WebhookCondition[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 12).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const raw = item as Partial<WebhookCondition>;
    const field = typeof raw.field === 'string' ? raw.field.trim().slice(0, 80) : '';
    if (!field) return [];
    if (typeof raw.exists === 'boolean') return [{ field, exists: raw.exists } as WebhookCondition];
    const condition: WebhookCondition = 'equals' in raw ? { field, equals: raw.equals } : { field, exists: true };
    return [condition];
  });
}

/** Checks a new rule and fills defaults. Throws a plain sentence when something needed is missing. */
export function normalizeWebhookRule(input: NewWebhookRule): Omit<WebhookRule, 'id' | 'createdAt'> {
  if (!input?.event) throw new Error('Choose an event for the webhook rule.');
  if (!isEventName(input.event)) throw new Error('Choose an event from the catalog for the webhook rule.');
  const action = input.action;
  if (!action || (action.kind !== 'command' && action.kind !== 'http')) throw new Error('Choose a command or web request action.');
  const target = String(action.kind === 'http' ? action.url ?? '' : action.command ?? '').trim().slice(0, 2000);
  if (!target) throw new Error('Give the webhook action a command or web address.');
  if (action.kind === 'http' && !/^https?:\/\//i.test(target)) throw new Error('The webhook address must start with https:// or http://.');
  const retryLimit = Number.isFinite(Number(input.retryLimit)) ? Math.max(0, Math.min(WEBHOOK_LIMITS.retryLimit, Math.round(Number(input.retryLimit)))) : 0;
  const cooldownMs = Number.isFinite(Number(input.cooldownMs)) ? Math.max(0, Math.min(WEBHOOK_LIMITS.cooldownMs, Math.round(Number(input.cooldownMs)))) : 0;
  return {
    name: String(input.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || `${input.event} webhook`,
    event: input.event,
    conditions: cleanConditions(input.conditions),
    ...(input.scope && 'projectId' in input.scope ? { scope: { projectId: input.scope.projectId ?? null } } : {}),
    action: action.kind === 'http' ? { kind: 'http', url: target } : { kind: 'command', command: target },
    retryLimit,
    cooldownMs,
    enabled: true,
    outboundOptIn: input.outboundOptIn === true,
  };
}

interface WebhookState {
  rules: WebhookRule[];
  history: WebhookHistoryEntry[];
  failed: FailedWebhook[];
  seenIds: Record<string, number>;
  disabledAll: boolean;
  addRule: (input: NewWebhookRule) => WebhookRule;
  removeRule: (id: string) => void;
  setRuleEnabled: (id: string, on: boolean) => void;
  setAllDisabled: (on: boolean) => void;
  addHistory: (entry: WebhookHistoryEntry) => void;
  markSeen: (eventId: string, at?: number) => void;
  forgetSeen: (eventId: string) => void;
  addFailed: (item: FailedWebhook) => void;
  takeFailed: (eventId: string) => FailedWebhook | undefined;
}

export const useWebhookStore = create<WebhookState>()(persist((set, get) => ({
  rules: [],
  history: [],
  failed: [],
  seenIds: {},
  disabledAll: false,
  addRule: (input) => {
    const rule: WebhookRule = { ...normalizeWebhookRule(input), id: generateId(), createdAt: Date.now() };
    set((s) => ({ rules: [...s.rules, rule].slice(-WEBHOOK_LIMITS.rules) }));
    return rule;
  },
  removeRule: (id) => set((s) => ({ rules: s.rules.filter((rule) => rule.id !== id) })),
  setRuleEnabled: (id, on) => set((s) => ({ rules: s.rules.map((rule) => (rule.id === id ? { ...rule, enabled: on } : rule)) })),
  setAllDisabled: (on) => set({ disabledAll: on }),
  addHistory: (entry) => set((s) => ({ history: [...s.history, entry].slice(-WEBHOOK_LIMITS.history) })),
  markSeen: (eventId, at = Date.now()) => set((s) => {
    const cutoff = at - 7 * 24 * 60 * 60 * 1000;
    const kept = Object.fromEntries(Object.entries(s.seenIds).filter(([, when]) => when >= cutoff));
    return { seenIds: { ...kept, [eventId]: at } };
  }),
  forgetSeen: (eventId) => set((s) => {
    const { [eventId]: _gone, ...rest } = s.seenIds;
    return { seenIds: rest };
  }),
  addFailed: (item) => set((s) => ({ failed: [...s.failed.filter((row) => row.event.id !== item.event.id), item].slice(-50) })),
  takeFailed: (eventId) => {
    const found = get().failed.find((row) => row.event.id === eventId);
    if (found) set((s) => ({ failed: s.failed.filter((row) => row.event.id !== eventId) }));
    return found;
  },
}), {
  name: 'atlas-webhook-rules',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ rules: s.rules, history: s.history, failed: s.failed, seenIds: s.seenIds, disabledAll: s.disabledAll }),
}));
