/**
 * Persisted log of every tool call: the tool, a short input summary with secrets removed, the result status and the time.
 * The gate writes one entry per call, including calls it refused.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ToolRiskClass } from './toolPolicy';

export type ToolAuditStatus = 'ok' | 'empty' | 'error' | 'refused';

export interface ToolAuditEntry {
  id: string;
  tool: string;
  risk: ToolRiskClass;
  inputSummary: string;
  status: ToolAuditStatus;
  at: number;
  durationMs: number;
  chatId?: string;
}

const MAX_ENTRIES = 500;
const SECRET_KEY = /key|token|secret|password|passphrase|auth|cookie|credential/i;
const MAX_VALUE_CHARS = 60;
const MAX_SUMMARY_CHARS = 240;

/** Input as a short `key=value` list. Secret-looking keys are masked and long values are cut, so the log never holds a credential. */
export function summarizeToolInput(args: Record<string, unknown> | undefined): string {
  const parts = Object.entries(args ?? {}).map(([key, value]) => {
    if (SECRET_KEY.test(key)) return `${key}=[redacted]`;
    const text = typeof value === 'string' ? value : JSON.stringify(value) ?? String(value);
    const cut = text.length > MAX_VALUE_CHARS ? `${text.slice(0, MAX_VALUE_CHARS)}...` : text;
    return `${key}=${cut}`;
  });
  return parts.join(', ').slice(0, MAX_SUMMARY_CHARS);
}

/** Entries logged since local midnight of the day `now` falls on, oldest first. */
export function todaysEntries(entries: ToolAuditEntry[], now: number = Date.now()): ToolAuditEntry[] {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  return entries.filter((e) => e.at >= midnight.getTime() && e.at <= now).sort((a, b) => a.at - b.at);
}

interface ToolAuditState {
  entries: ToolAuditEntry[];
  record: (entry: Omit<ToolAuditEntry, 'id'>) => void;
  clear: () => void;
}

export const useToolAudit = create<ToolAuditState>()(persist((set) => ({
  entries: [],
  record: (entry) => set((s) => ({
    entries: [{ ...entry, id: `audit-${entry.at}-${s.entries.length}-${Math.random().toString(36).slice(2, 8)}` }, ...s.entries].slice(0, MAX_ENTRIES),
  })),
  clear: () => set({ entries: [] }),
}), {
  name: 'atlas-tool-audit',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ entries: s.entries }),
}));
