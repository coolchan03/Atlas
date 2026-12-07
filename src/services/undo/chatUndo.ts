/**
 * Takes back changes to a chat: a deleted message, messages removed when you resend or retry, and an edited message's old text.
 * The last few are kept in memory only, so they are gone after the app restarts (chats themselves are saved; this list is not).
 */
import { useChatStore } from '../../stores/chatStore';
import type { Message } from '../../types';

export type ChatChange =
  | { kind: 'removed'; id: string; conversationId: string; messages: Message[]; index: number }
  | { kind: 'edited'; id: string; conversationId: string; messageId: string; previousContent: string };

/** How many recent chat changes can be taken back. */
export const MAX_CHAT_UNDO = 10;
let changes: ChatChange[] = [];
let counter = 0;

function keep(change: ChatChange): string {
  changes = [change, ...changes].slice(0, MAX_CHAT_UNDO);
  return change.id;
}

/** Call before messages are removed. `index` is where the first of them sat. */
export function rememberChatRemoval(conversationId: string, messages: Message[], index: number): string | null {
  if (messages.length === 0) return null;
  return keep({ kind: 'removed', id: `chat-${++counter}`, conversationId, messages, index });
}

/** Call before a message's text changes. */
export function rememberChatEdit(conversationId: string, messageId: string, previousContent: string): string {
  return keep({ kind: 'edited', id: `chat-${++counter}`, conversationId, messageId, previousContent });
}

/** Messages in a conversation that would be removed by deleting from `messageId` on (inclusive). */
export function messagesFrom(conversationId: string, messageId: string): { messages: Message[]; index: number } {
  const conv = useChatStore.getState().conversations.find((c) => c.id === conversationId);
  const index = conv?.messages.findIndex((m) => m.id === messageId) ?? -1;
  if (!conv || index === -1) return { messages: [], index: 0 };
  return { messages: conv.messages.slice(index), index };
}

/** Puts back what the change removed or replaced. Returns a line for the person, or null if the change is no longer in the list. */
export function undoChatChange(id: string): string | null {
  const change = changes.find((c) => c.id === id);
  if (!change) return null;
  changes = changes.filter((c) => c.id !== id);
  const store = useChatStore.getState();
  if (change.kind === 'removed') {
    store.restoreMessages(change.conversationId, change.messages, change.index);
    return 'Message restored.';
  }
  store.updateMessageContent(change.conversationId, change.messageId, change.previousContent);
  return 'Edit undone.';
}

/** For tests and for when a conversation is deleted for good. */
export const clearChatUndo = (): void => { changes = []; };

/** Undoes several changes made by one action, newest first. Returns the lines to show, or null if none were still in the list. */
export function undoAll(ids: Array<string | null>): string | null {
  const lines = ids.filter((id): id is string => !!id).reverse().map(undoChatChange).filter((line): line is string => !!line);
  return lines.length ? lines.join(' ') : null;
}
