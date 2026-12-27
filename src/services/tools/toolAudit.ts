/**
 * Persisted log of every tool call (audit D05).
 *
 * Besides the tool, short input summary, status and time, an entry can hold the parts of an action separately:
 * - proposedAction: what the tool was asked to do;
 * - approval: who allowed it (the person, an existing policy, or nobody);
 * - executed: whether the tool body actually ran;
 * - outputSummary: a short, secret-free copy of what came back;
 * - changedResources: files, URLs or recipients the call named;
 * - verification: whether a postcondition was checked, could not be checked, or the call failed.
 * Older entries without these fields stay valid.
 *
 * Secrets are masked from the input, output summary and resource list. The gate records refused calls too.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ToolRiskClass } from './toolPolicy';
import { isSessionOnlyChat } from './chatPrivacy';

export type ToolAuditStatus = 'ok' | 'empty' | 'error' | 'refused';
/** Who allowed the call: nobody needed to, policy already allowed it, the person approved it, or the person/refusal stopped it. */
export type ToolAuditApproval = 'not-needed' | 'policy-allowed' | 'person-approved' | 'person-denied' | 'refused';
/** Whether anything checked that the action really took effect. */
export type ToolAuditVerification = 'not-applicable' | 'unverified' | 'verified' | 'failed';

export interface ToolAuditEntry {
  id: string;
  tool: string;
  risk: ToolRiskClass;
  inputSummary: string;
  status: ToolAuditStatus;
  at: number;
  durationMs: number;
  chatId?: string;
  /** Session-only event from an incognito or protected chat; never written to AsyncStorage. */
  ephemeral?: boolean;
  /** What the tool was asked to do, e.g. "write_file(path=notes.txt)". */
  proposedAction?: string;
  /** Who allowed it, or why it was stopped. */
  approval?: ToolAuditApproval;
  /** True when the tool body started; false for refused or denied calls. */
  executed?: boolean;
  /** Short, secret-free copy of the result or error. */
  outputSummary?: string;
  /** Files, folders, URLs, recipients or ids the call named. Empty when it did not run. */
  changedResources?: string[];
  /** Whether a postcondition was checked. */
  verification?: ToolAuditVerification;
  /** One line that explains the verification value. */
  verificationNote?: string;
  /** Task id of the active per-run authorization that covered this call, when one did. */
  taskId?: string;
}

export type ToolAuditDetails = Pick<ToolAuditEntry,
  'proposedAction' | 'approval' | 'executed' | 'outputSummary' | 'changedResources' | 'verification' | 'verificationNote' | 'taskId'>;

export interface ToolAuditDetailInput {
  tool: string;
  args?: Record<string, unknown>;
  status: ToolAuditStatus;
  content?: string;
  error?: string;
  approval: ToolAuditApproval;
  executed: boolean;
  taskId?: string;
  /** Optional explicit values; when absent they are derived from the call. */
  changedResources?: string[];
  verification?: ToolAuditVerification;
  verificationNote?: string;
}

const MAX_ENTRIES = 500;
const SECRET_KEY = /key|token|secret|password|passphrase|auth|cookie|credential/i;
const MAX_VALUE_CHARS = 60;
const MAX_SUMMARY_CHARS = 240;
const MAX_RESOURCE_CHARS = 160;
const MAX_RESOURCES = 8;
const MAX_OUTPUT_CHARS = 180;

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

const TOKEN_PATTERNS: Array<[RegExp, string]> = [
  [/\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|xoxb|xoxp|AIza)[-_A-Za-z0-9]{8,}\b/g, '[redacted]'],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, 'Bearer [redacted]'],
];
const NAMED_SECRET = /\b(api[_-]?key|token|secret|password|passwd|pwd|authorization|cookie|credential)\b(\s*[=:]\s*)([^\s,;&]+)/gi;

/** Masks credential-looking text in free text (output summaries, resource lists). */
export function redactAuditText(text: string): string {
  let out = String(text ?? '');
  for (const [pattern, replacement] of TOKEN_PATTERNS) out = out.replace(pattern, replacement);
  return out.replace(NAMED_SECRET, (_match, name: string, sep: string) => `${name}${sep}[redacted]`);
}

function clip(text: string, max: number): string {
  const flat = redactAuditText(text).replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 3)}...` : flat;
}

/** Short, secret-free copy of what the tool returned or why it failed. Empty when there is nothing to show. */
export function summarizeToolOutput(status: ToolAuditStatus, content?: string, error?: string): string {
  const raw = status === 'error' || status === 'refused' ? (error ?? '') : (content ?? '');
  return clip(raw, MAX_OUTPUT_CHARS);
}

const RESOURCE_KEYS = [
  'path', 'file', 'file_path', 'filePath', 'folder', 'directory', 'dir', 'from', 'to', 'cc', 'recipients',
  'target', 'destination', 'source', 'url', 'uri', 'attachment_id', 'chat_ids',
];
const MAIL_KEYS = new Set(['to', 'cc', 'recipients']);

function resourceValues(value: unknown): string[] {
  if (typeof value === 'string' || typeof value === 'number') return [String(value)];
  if (Array.isArray(value)) return value.filter((item) => typeof item === 'string' || typeof item === 'number').map(String);
  return [];
}

/** Files, folders, URLs, recipients and ids a call named in its arguments; nothing is inferred from untrusted output. */
export function changedResourcesFor(args: Record<string, unknown> | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const key of RESOURCE_KEYS) {
    const value = args?.[key];
    if (value === undefined || value === null || value === '') continue;
    for (const raw of resourceValues(value)) {
      const clean = clip(raw, MAX_RESOURCE_CHARS);
      if (!clean) continue;
      const label = MAIL_KEYS.has(key) && clean.includes('@') ? `mailto:${clean}` : clean;
      if (seen.has(label)) continue;
      seen.add(label);
      out.push(label);
      if (out.length >= MAX_RESOURCES) return out;
    }
  }
  return out;
}

const READ_ONLY_TOOL = /^(read_|list_|search_|get_|find_|check_|inspect_|describe_|calculator$|random_number$|roll_dice$|web_search$|x_search$|agent_reach$|screen_look$|screen_wait$|ssh_hosts$|checkpoint_diff$|ask_specialist$)/;

/** True for tools that only read or calculate, so there is no change to verify. */
export function isReadOnlyTool(tool: string): boolean {
  return READ_ONLY_TOOL.test(tool);
}

/** How much of the action was checked, and a plain sentence about it. */
export function defaultVerification(tool: string, status: ToolAuditStatus, executed: boolean): { verification: ToolAuditVerification; note: string } {
  if (status === 'error') return { verification: 'failed', note: 'The tool reported an error. Nothing was verified as done.' };
  if (!executed || status === 'refused') return { verification: 'not-applicable', note: 'The tool did not run, so there was nothing to check.' };
  if (isReadOnlyTool(tool)) return { verification: 'not-applicable', note: 'This tool reads or calculates; it makes no change to check.' };
  return { verification: 'unverified', note: 'The tool returned a result; no separate postcondition check was recorded.' };
}

/** Builds the separate audit fields for one call. Pure; callers can override the change list or verification. */
export function auditDetails(input: ToolAuditDetailInput): ToolAuditDetails {
  const stopped = input.approval === 'refused' || input.approval === 'person-denied';
  const executed = stopped ? false : input.executed;
  const check = defaultVerification(input.tool, input.status, executed);
  const resources = stopped ? [] : (input.changedResources ?? changedResourcesFor(input.args));
  return {
    proposedAction: `${input.tool}(${summarizeToolInput(input.args) || 'no arguments'})`.slice(0, 300),
    approval: input.approval,
    executed,
    outputSummary: summarizeToolOutput(input.status, input.content, input.error),
    changedResources: resources,
    verification: input.verification ?? check.verification,
    verificationNote: input.verificationNote ?? check.note,
    ...(input.taskId ? { taskId: input.taskId } : {}),
  };
}

interface ToolAuditState {
  entries: ToolAuditEntry[];
  record: (entry: Omit<ToolAuditEntry, 'id'>) => void;
  recordSession: (entry: Omit<ToolAuditEntry, 'id'>) => void;
  forgetChat: (chatId: string) => void;
  clear: () => void;
}

function prepend(entries: ToolAuditEntry[], entry: Omit<ToolAuditEntry, 'id'>): ToolAuditEntry[] {
  return [{ ...entry, id: `audit-${entry.at}-${entries.length}-${Math.random().toString(36).slice(2, 8)}` }, ...entries].slice(0, MAX_ENTRIES);
}

export function persistentToolAuditEntries(entries: ToolAuditEntry[]): ToolAuditEntry[] {
  return entries.filter((entry) => !entry.ephemeral && !isSessionOnlyChat(entry.chatId));
}

export const useToolAudit = create<ToolAuditState>()(persist((set) => ({
  entries: [],
  record: (entry) => set((s) => ({ entries: prepend(s.entries, { ...entry, ephemeral: false }) })),
  recordSession: (entry) => set((s) => ({ entries: prepend(s.entries, { ...entry, ephemeral: true }) })),
  forgetChat: (chatId) => set((s) => ({ entries: s.entries.filter((entry) => !(entry.ephemeral && entry.chatId === chatId)) })),
  clear: () => set({ entries: [] }),
}), {
  name: 'atlas-tool-audit',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ entries: persistentToolAuditEntries(s.entries) }),
}));
