/**
 * Lifecycle hooks the person adds, in the spirit of Hermes Agent's gateway hooks: each hook is a shell command that
 * runs when an event happens in the app (a tool is about to run, a tool finished, a chat session starts or ends).
 * Hooks are stored on this device. A hook runs only in the Windows app, where commands can run; on other builds it is
 * skipped with a note. Pure helpers (clean, validate, match) are separate from the store so they are tested on their own.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../utils/generateId';

export const HOOK_EVENTS = ['pre_tool_call', 'post_tool_call', 'session_start', 'session_end'] as const;
export type HookEvent = (typeof HOOK_EVENTS)[number];

export const HOOK_EVENT_INFO: Array<{ id: HookEvent; label: string; hint: string }> = [
  { id: 'pre_tool_call', label: 'Before a tool runs', hint: 'Runs before each matching tool call. A command that fails, times out or breaks stops the tool and tells the assistant why.' },
  { id: 'post_tool_call', label: 'After a tool runs', hint: 'Runs after each matching tool call. It cannot change the tool result.' },
  { id: 'session_start', label: 'A chat starts', hint: 'Runs when the person starts a new ordinary chat. Private chats and internal helper chats do not run it.' },
  { id: 'session_end', label: 'A chat closes', hint: 'Runs when an ordinary chat is deleted. Private chats do not run it.' },
];

/** Ready-made hooks. Each one fills the form, so the person reads the command before adding it. PowerShell, Windows only. */
export const HOOK_TEMPLATES: ReadonlyArray<{ id: string; name: string; event: HookEvent; command: string }> = [
  { id: 'log-tools', name: 'Keep a log of every tool call', event: 'post_tool_call', command: 'Add-Content -Path "$HOME\\atlantis-tools.log" -Value "$(Get-Date -Format s) $env:ATLAS_HOOK_PAYLOAD"' },
  { id: 'work-hours', name: 'Run tools only from 7 am to 10 pm', event: 'pre_tool_call', command: 'if ((Get-Date).Hour -lt 7 -or (Get-Date).Hour -ge 22) { Write-Output "Outside working hours."; exit 1 }' },
  { id: 'disk-space', name: 'Stop tools when the disk is nearly full', event: 'pre_tool_call', command: 'if ((Get-PSDrive C).Free -lt 2GB) { Write-Output "Less than 2 GB free."; exit 1 }' },
  { id: 'battery', name: 'Stop tools when the battery is low', event: 'pre_tool_call', command: '$b = Get-CimInstance Win32_Battery; if ($b -and $b.EstimatedChargeRemaining -lt 15) { Write-Output "Battery below 15 percent."; exit 1 }' },
  { id: 'log-chats', name: 'Note when each chat starts', event: 'session_start', command: 'Add-Content -Path "$HOME\\atlantis-sessions.log" -Value "$(Get-Date -Format s) chat started"' },
];

export const DEFAULT_HOOK_TIMEOUT_MS = 15000;
export const MIN_HOOK_TIMEOUT_MS = 500;
export const MAX_HOOK_TIMEOUT_MS = 60000;

export interface ExtensionHook {
  id: string;
  name: string;
  event: HookEvent;
  /**
   * Tool name this hook applies to. Empty or "*" means every tool. A trailing * matches a prefix, e.g. "github_*".
   * Session events have no tool name, so a hook with a tool matcher never runs on session_start or session_end.
   */
  matcher: string;
  command: string;
  enabled: boolean;
  timeoutMs: number;
  createdAt: number;
}

export interface NewHook {
  name?: string;
  event: HookEvent;
  matcher?: string;
  command: string;
  timeoutMs?: number;
}

/* Keep hook fields bounded so a pasted script cannot fill storage or the environment. */
export const HOOK_LIMITS = { name: 80, matcher: 80, command: 2000, hooks: 50 };

const isEvent = (value: string): value is HookEvent => (HOOK_EVENTS as readonly string[]).includes(value);

/** A short name for a hook: the given one, or the event name when empty. Pure. */
export function cleanHookName(value: unknown, event: HookEvent): string {
  const name = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, HOOK_LIMITS.name);
  return name || `${event} hook`;
}

/** A tool matcher: empty or "*" for all tools, or a name that may end with *. Pure. */
export function cleanMatcher(value: unknown): string {
  return String(value ?? '').trim().slice(0, HOOK_LIMITS.matcher);
}

/** A hook's time limit in milliseconds, kept between the allowed limits. Pure. */
export function cleanHookTimeout(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_HOOK_TIMEOUT_MS;
  return Math.min(MAX_HOOK_TIMEOUT_MS, Math.max(MIN_HOOK_TIMEOUT_MS, Math.round(n)));
}

/** Checks a new hook and fills its defaults. Throws a plain sentence when something needed is missing. Pure. */
export function normalizeHook(input: NewHook): Omit<ExtensionHook, 'id' | 'createdAt'> {
  if (!isEvent(String(input.event))) throw new Error('Choose a hook event.');
  const command = String(input.command ?? '').trim().slice(0, HOOK_LIMITS.command);
  if (!command) throw new Error('Give the hook a command to run.');
  return {
    name: cleanHookName(input.name, input.event),
    event: input.event,
    matcher: cleanMatcher(input.matcher),
    command,
    enabled: true,
    timeoutMs: cleanHookTimeout(input.timeoutMs),
  };
}

/** True when a matcher applies to a tool name. An empty matcher or "*" matches every tool. Pure. */
export function matcherMatches(matcher: string, toolName?: string): boolean {
  const m = matcher.trim().toLowerCase();
  if (!m || m === '*') return true;
  if (!toolName) return false;
  const tool = toolName.toLowerCase();
  if (m.endsWith('*')) return tool.startsWith(m.slice(0, -1));
  return tool === m;
}

/** The enabled hooks for one event that match the tool name, in the order they were added. Pure. */
export function hooksFor(hooks: ExtensionHook[], event: HookEvent, toolName?: string): ExtensionHook[] {
  return hooks.filter((hook) => hook.enabled && hook.event === event && matcherMatches(hook.matcher, toolName));
}

/** Keeps only well-formed hooks when old saved data is read back. Pure. */
export function restoreHooks(saved: unknown): ExtensionHook[] {
  if (!Array.isArray(saved)) return [];
  const out: ExtensionHook[] = [];
  for (const raw of saved) {
    if (!raw || typeof raw !== 'object') continue;
    const h = raw as Partial<ExtensionHook>;
    if (!isEvent(String(h.event)) || !String(h.command ?? '').trim()) continue;
    out.push({
      id: String(h.id ?? generateId()),
      name: cleanHookName(h.name, h.event as HookEvent),
      event: h.event as HookEvent,
      matcher: cleanMatcher(h.matcher),
      command: String(h.command).trim().slice(0, HOOK_LIMITS.command),
      enabled: h.enabled !== false,
      timeoutMs: cleanHookTimeout(h.timeoutMs),
      createdAt: Number(h.createdAt) || Date.now(),
    });
  }
  return out.slice(-HOOK_LIMITS.hooks);
}

interface HookState {
  hooks: ExtensionHook[];
  /** Adds a hook and returns it. Throws when the event or command is missing. */
  addHook: (input: NewHook) => ExtensionHook;
  removeHook: (id: string) => void;
  setEnabled: (id: string, on: boolean) => void;
}

/** Hooks the person configured, kept on this device. */
export const useHookStore = create<HookState>()(persist((set) => ({
  hooks: [],
  addHook: (input) => {
    const clean = normalizeHook(input);
    const hook: ExtensionHook = { ...clean, id: generateId(), createdAt: Date.now() };
    set((s) => ({ hooks: [...s.hooks, hook].slice(-HOOK_LIMITS.hooks) }));
    return hook;
  },
  removeHook: (id) => set((s) => ({ hooks: s.hooks.filter((hook) => hook.id !== id) })),
  setEnabled: (id, on) => set((s) => ({ hooks: s.hooks.map((hook) => (hook.id === id ? { ...hook, enabled: on } : hook)) })),
}), {
  name: 'atlas-extension-hooks',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ hooks: s.hooks }),
  merge: (saved, current) => {
    const hooks = restoreHooks((saved as { hooks?: unknown } | undefined)?.hooks);
    return { ...current, hooks };
  },
}));
