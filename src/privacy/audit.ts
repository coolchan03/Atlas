/**
 * What the AI's tools did, kept on the phone so the person can see it: when, which tool, what kind of thing it touched (the internet, files,
 * the phone, or just calculation) and whether it worked or was blocked. Only names and outcomes are kept, never what was searched, read
 * or written. Each kind can be switched off: a tool of a switched-off kind is refused before it runs, in chat and in the tool layer alike.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type Family = 'internet' | 'files' | 'device' | 'agents' | 'calculation';
export const FAMILIES: Array<{ id: Family; label: string; hint: string }> = [
  { id: 'internet', label: 'Internet', hint: 'Web search, reading a page, anything that sends a request out of the phone.' },
  { id: 'files', label: 'Files', hint: 'Reading, writing or opening files in the Atlas folder.' },
  { id: 'device', label: 'Phone and PC', hint: 'Calendar, messages, location, the flashlight, and (on Windows) control of the PC.' },
  { id: 'agents', label: 'Helpers and plans', hint: 'Other agents, project plans and jobs done in steps.' },
  { id: 'calculation', label: 'Calculation and notes', hint: 'Maths, documents, sheets, data, graphs: everything that stays on the phone.' },
];

const CHAT_FILES = ['list_files', 'read_file', 'write_file', 'create_web_page', 'open_file'];
const CHAT_DEVICE = ['calendar_events', 'add_calendar_event', 'draft_message', 'schedule_task', 'my_location', 'get_device_info', 'remember'];
const CHAT_AGENTS = ['ask_specialist', 'project_plan', 'learn_task', 'work_in_steps', 'make_helper'];
const CHAT_INTERNET = ['web_search', 'read_url', 'find_image', 'source_updates', 'add_source', 'case_status', 'drug_label', 'standards_check'];

/** The kind of a tool the chat calls directly (the tool layer's tools are classified by what they declare: see familyOfPermissions). */
export function familyOfChatTool(name: string): Family {
  if (CHAT_INTERNET.includes(name)) return 'internet';
  if (CHAT_FILES.includes(name)) return 'files';
  if (CHAT_DEVICE.includes(name)) return 'device';
  if (CHAT_AGENTS.includes(name)) return 'agents';
  return 'calculation';
}

export function familyOfPermissions(permissions: string[]): Family {
  if (permissions.includes('network')) return 'internet';
  if (permissions.some((p) => p.startsWith('files'))) return 'files';
  if (permissions.includes('device')) return 'device';
  return 'calculation';
}

export interface AuditEntry { at: number; tool: string; family: Family; outcome: 'ok' | 'failed' | 'blocked'; ms: number }
const MAX_ENTRIES = 300;

interface AuditState {
  entries: AuditEntry[];
  /** Kinds the person has switched off. */
  off: Partial<Record<Family, boolean>>;
  record: (e: AuditEntry) => void;
  setOff: (family: Family, off: boolean) => void;
  clear: () => void;
}

export const useAudit = create<AuditState>()(persist((set) => ({
  entries: [], off: {},
  record: (e) => set((s) => ({ entries: [...s.entries, e].slice(-MAX_ENTRIES) })),
  setOff: (family, off) => set((s) => ({ off: { ...s.off, [family]: off } })),
  clear: () => set({ entries: [] }),
}), { name: 'atlas-privacy', storage: createJSONStorage(() => AsyncStorage) }));

export const isOff = (family: Family): boolean => !!useAudit.getState().off[family];
export const refusal = (family: Family): string => `The person turned off ${FAMILIES.find((f) => f.id === family)?.label.toLowerCase()} tools in Privacy, so this was not done. Tell them, and do not try another way around it.`;

/** Records one tool call; returns a function to call with the outcome. */
export function startRecord(tool: string, family: Family): (outcome: AuditEntry['outcome']) => void {
  const at = Date.now();
  return (outcome) => useAudit.getState().record({ at, tool, family, outcome, ms: Date.now() - at });
}

/** Calls per kind since a time. */
export function tally(entries: AuditEntry[], since: number): Record<Family, { total: number; blocked: number }> {
  const out = Object.fromEntries(FAMILIES.map((f) => [f.id, { total: 0, blocked: 0 }])) as Record<Family, { total: number; blocked: number }>;
  for (const e of entries) if (e.at >= since) { out[e.family].total++; if (e.outcome === 'blocked') out[e.family].blocked++; }
  return out;
}
