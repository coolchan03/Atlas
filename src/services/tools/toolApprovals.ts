/**
 * Tools the person has said yes to for one chat. A write, network or send tool runs in a chat only after that
 * chat is allowed to use it. The gate in toolGate.ts is the only reader; the Settings UI writes through these actions.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isSessionOnlyChat } from './chatPrivacy';

interface ToolApprovalState {
  /** chat id -> tool names the person allowed for that chat */
  allowedByChat: Record<string, string[]>;
  allowForChat: (chatId: string, tool: string) => void;
  revokeForChat: (chatId: string, tool: string) => void;
  forgetChat: (chatId: string) => void;
  /** Tools the person said always yes to, in every chat. Never set for a tool that sends outside the phone. */
  alwaysAllowed: string[];
  allowAlways: (tool: string) => void;
  /** Coding chats where the person allowed the coding run once: their built-in non-send tools run without asking again. */
  runGranted?: Record<string, true>;
  grantRun: (chatId: string) => void;
  revokeRun: (chatId: string) => void;
  /** Takes back every yes given to every chat, and every always-yes. The kill switch calls this. */
  clearAll: () => void;
}

export const useToolApprovals = create<ToolApprovalState>()(persist((set) => ({
  allowedByChat: {},
  alwaysAllowed: [],
  allowAlways: (tool) => set((s) => (s.alwaysAllowed.includes(tool) ? s : { alwaysAllowed: [...s.alwaysAllowed, tool] })),
  runGranted: {},
  grantRun: (chatId) => set((s) => ({ runGranted: { ...(s.runGranted ?? {}), [chatId]: true } })),
  revokeRun: (chatId) => set((s) => {
    const runGranted = { ...(s.runGranted ?? {}) };
    delete runGranted[chatId];
    return { runGranted };
  }),
  allowForChat: (chatId, tool) => set((s) => {
    const current = s.allowedByChat[chatId] ?? [];
    if (current.includes(tool)) return s;
    return { allowedByChat: { ...s.allowedByChat, [chatId]: [...current, tool] } };
  }),
  revokeForChat: (chatId, tool) => set((s) => ({
    allowedByChat: { ...s.allowedByChat, [chatId]: (s.allowedByChat[chatId] ?? []).filter((t) => t !== tool) },
  })),
  forgetChat: (chatId) => set((s) => {
    const allowedByChat = { ...s.allowedByChat };
    delete allowedByChat[chatId];
    const runGranted = { ...(s.runGranted ?? {}) };
    delete runGranted[chatId];
    return { allowedByChat, runGranted };
  }),
  clearAll: () => set({ allowedByChat: {}, alwaysAllowed: [], runGranted: {} }),
}), {
  name: 'atlas-tool-approvals',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({
    allowedByChat: persistentToolApprovals(s.allowedByChat),
    alwaysAllowed: s.alwaysAllowed,
    runGranted: Object.fromEntries(Object.entries(s.runGranted ?? {}).filter(([chatId]) => !isSessionOnlyChat(chatId))) as Record<string, true>,
  }),
}));

export function persistentToolApprovals(allowedByChat: Record<string, string[]>): Record<string, string[]> {
  return Object.fromEntries(Object.entries(allowedByChat).filter(([chatId]) => !isSessionOnlyChat(chatId)));
}

/** Removes every saved yes whose tool name matches, in all chats and the always-yes list. Used when a server token changes. */
export function forgetToolApprovalsMatching(match: (tool: string) => boolean): void {
  useToolApprovals.setState((s) => ({
    alwaysAllowed: s.alwaysAllowed.filter((t) => !match(t)),
    allowedByChat: Object.fromEntries(
      Object.entries(s.allowedByChat).map(([chatId, tools]) => [chatId, tools.filter((t) => !match(t))]),
    ),
  }));
}

/** True when the person said always yes to this tool, in any chat. */
export function isToolAlwaysAllowed(tool: string): boolean {
  return useToolApprovals.getState().alwaysAllowed.includes(tool);
}

/** True when the person allowed the coding run for this chat. A call with no chat is never allowed. */
export function isCodingRunGranted(chatId: string | undefined): boolean {
  if (!chatId) return false;
  return !!(useToolApprovals.getState().runGranted ?? {})[chatId];
}

/** True when the person allowed this tool for this chat. A call with no chat is never allowed. */
export function isToolAllowedForChat(chatId: string | undefined, tool: string): boolean {
  if (!chatId) return false;
  return (useToolApprovals.getState().allowedByChat[chatId] ?? []).includes(tool);
}

/** The Settings switch writes through here: allowed on, or taken back off, for one chat and one tool. */
export function setToolAllowedForChat(chatId: string, tool: string, allowed: boolean): void {
  const store = useToolApprovals.getState();
  if (allowed) store.allowForChat(chatId, tool);
  else store.revokeForChat(chatId, tool);
}

/** Lets a chat use each of these tools without asking again. Used when the person switches on tools for a team's chat. */
export function allowToolsForChat(chatId: string, tools: string[]): void {
  for (const tool of tools) setToolAllowedForChat(chatId, tool, true);
}
