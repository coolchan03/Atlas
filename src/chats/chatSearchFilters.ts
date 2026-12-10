/**
 * Filters for the chat list, applied on top of the text match from `matchChats`. Each filter is optional; an empty filter keeps every
 * chat. Dates are compared on `updatedAt` (ISO string or epoch ms). Pure, so it is tested without a device.
 */
import type { Conversation } from '../types';

export type ArchiveState = 'active' | 'archived' | 'any';

export interface ChatSearchFilters {
  /** Only chats in this project. `'none'` means chats outside any project. */
  projectId?: string | 'none';
  /** Only chats last updated at or after this epoch ms. */
  updatedAfter?: number;
  /** Only chats last updated before this epoch ms. */
  updatedBefore?: number;
  /** Which archive state to show (default `'any'`: the chat list already picks active or archived on its own tab). */
  archive?: ArchiveState;
  /** Only chats with at least one attachment on any message. */
  withAttachments?: boolean;
}

export const EMPTY_CHAT_FILTERS: ChatSearchFilters = {};

const toMs = (value: string | number): number => (typeof value === 'number' ? value : Date.parse(value));

/** True when the filter set narrows the list at all. Used to show a "filters on" marker. */
export function hasActiveChatFilters(filters: ChatSearchFilters): boolean {
  return filters.projectId !== undefined || filters.updatedAfter !== undefined || filters.updatedBefore !== undefined
    || (filters.archive !== undefined && filters.archive !== 'any')
    || filters.withAttachments === true;
}

/** Whether one chat passes every set filter. */
export function chatPassesFilters(chat: Conversation, filters: ChatSearchFilters): boolean {
  if (filters.projectId !== undefined) {
    if (filters.projectId === 'none') { if (chat.projectId) return false; }
    else if (chat.projectId !== filters.projectId) return false;
  }
  const archived = !!chat.isArchived;
  const archive = filters.archive ?? 'any';
  if (archive === 'active' && archived) return false;
  if (archive === 'archived' && !archived) return false;
  const updated = toMs(chat.updatedAt);
  const afterOk = filters.updatedAfter === undefined || updated >= filters.updatedAfter;
  const beforeOk = filters.updatedBefore === undefined || updated < filters.updatedBefore;
  const attachmentOk = !filters.withAttachments || chat.messages.some((m) => (m.attachments?.length ?? 0) > 0);
  return afterOk && beforeOk && attachmentOk;
}

/** Keeps the chats that pass every set filter, in their original order. */
export function applyChatFilters(chats: Conversation[], filters: ChatSearchFilters): Conversation[] {
  return chats.filter((c) => chatPassesFilters(c, filters));
}
