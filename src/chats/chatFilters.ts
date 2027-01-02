import type { Conversation } from '../types';

/**
 * Filters for the chat list search: by project, agent, date, locked, and whether the chat has documents.
 * Each filter narrows the list; the empty filter set keeps every chat. Pure, so the screen only shows the result.
 */
export type ChatDateRange = 'any' | 'week' | 'month';

export interface ChatFilters {
  projectId: string | null;
  agentId: string | null;
  dateRange: ChatDateRange;
  lockedOnly: boolean;
  withDocuments: boolean;
}

export const NO_CHAT_FILTERS: ChatFilters = { projectId: null, agentId: null, dateRange: 'any', lockedOnly: false, withDocuments: false };

const DAY_MS = 24 * 60 * 60 * 1000;
const RANGE_DAYS: Record<Exclude<ChatDateRange, 'any'>, number> = { week: 7, month: 30 };

export const hasChatFilters = (f: ChatFilters): boolean => f.projectId !== null || f.agentId !== null || f.dateRange !== 'any' || f.lockedOnly || f.withDocuments;

/** A chat has documents when one of its messages carries a document attachment. */
export const chatHasDocuments = (chat: Conversation): boolean =>
  chat.messages.some((m) => (m.attachments ?? []).some((a) => a.type === 'document'));

const withinRange = (chat: Conversation, range: ChatDateRange, now: number): boolean => {
  if (range === 'any') return true;
  const updated = Date.parse(chat.updatedAt);
  return !Number.isNaN(updated) && now - updated <= RANGE_DAYS[range] * DAY_MS;
};

/** The chats that pass every filter that is set. `now` is passed in so the date filter can be tested. */
export function filterChats(chats: Conversation[], filters: ChatFilters, now: number = Date.now()): Conversation[] {
  if (!hasChatFilters(filters)) return chats;
  return chats.filter((chat) =>
    (filters.projectId === null || chat.projectId === filters.projectId)
    && (filters.agentId === null || (chat.agentId ?? null) === filters.agentId)
    && withinRange(chat, filters.dateRange, now)
    && (!filters.lockedOnly || !!chat.pinVerifier || !!chat.protectedBlob)
    && (!filters.withDocuments || chatHasDocuments(chat)));
}

/** The projects and agents that have at least one chat in `chats`, for the filter chips. Protected projects are never offered. */
export function filterOptionsFor(
  chats: Conversation[],
  projects: Array<{ id: string; name: string; pinVerifier?: string; protectedBlob?: unknown }>,
  agents: Array<{ id: string; name: string }>,
): { projects: Array<{ id: string; name: string }>; agents: Array<{ id: string; name: string }> } {
  const projectIds = new Set(chats.map((c) => c.projectId).filter((id): id is string => !!id));
  const agentIds = new Set(chats.map((c) => c.agentId).filter((id): id is string => !!id));
  return {
    projects: projects.filter((p) => projectIds.has(p.id) && !p.pinVerifier && !p.protectedBlob).map((p) => ({ id: p.id, name: p.name })),
    agents: agents.filter((a) => agentIds.has(a.id)).map((a) => ({ id: a.id, name: a.name })),
  };
}
