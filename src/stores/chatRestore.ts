export function nextUpdatedAt(previousUpdatedAt?: string): string {
  const now = Date.now();
  if (!previousUpdatedAt) return new Date(now).toISOString();
  const previousTime = Date.parse(previousUpdatedAt);
  const nextTime = Number.isNaN(previousTime) ? now : Math.max(now, previousTime + 1);
  return new Date(nextTime).toISOString();
}

/** Puts messages back into a conversation at `index` (undo of a removal). Messages already present are skipped. */
import type { Conversation, Message } from '../types';

export function restoreMessagesInConv(conv: Conversation, messages: Message[], index: number): Conversation {
  const present = new Set(conv.messages.map((m) => m.id));
  const back = messages.filter((m) => !present.has(m.id));
  const at = Math.max(0, Math.min(index, conv.messages.length));
  return { ...conv, messages: [...conv.messages.slice(0, at), ...back, ...conv.messages.slice(at)], updatedAt: nextUpdatedAt(conv.updatedAt) };
}
