/**
 * Takes back changes to a chat: a deleted message, messages removed when you resend or retry, and an edited message's old text.
 * The last few are kept in memory only, so they are gone after the app restarts (chats themselves are saved; this list is not).
 */
import { useChatStore } from '../../stores/chatStore';
import type { Message } from '../../types';

export type ChatChange =
  | { kind: 'removed'; id: string; conversationId: string; messages: Message[]; index: number }
  | { kind: 'edited'; id: string; conversationId: string; messageId: string; previousContent: string }
  | { kind: 'tail'; id: string; conversationId: string; messageId: string; previous: Message[] };

/** How many recent chat changes can be taken back. */
export const MAX_CHAT_UNDO = 10;
const EDIT_UNDO_MS = 15000;
let changes: ChatChange[] = [];
let counter = 0;
let pendingEdit: string[] | null = null;
let pendingEditTimer: ReturnType<typeof setTimeout> | null = null;
const editListeners = new Set<() => void>();
const emitEdit = () => editListeners.forEach((fn) => fn());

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

/**
 * Saves the whole tail that an edit-and-resend will replace, starting at the edited message. Undo puts the old text
 * and the old replies back and removes any new reply generated after the edit.
 */
export function rememberChatEditResend(conversationId: string, messageId: string, previousTail: Message[]): string | null {
  if (!previousTail.length) return null;
  return keep({ kind: 'tail', id: `chat-${++counter}`, conversationId, messageId, previous: previousTail });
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
  if (change.kind === 'tail') {
    const conv = store.conversations.find((c) => c.id === change.conversationId);
    const index = conv?.messages.findIndex((m) => m.id === change.messageId) ?? -1;
    const edited = change.previous[0];
    if (!conv || index === -1 || !edited) return null;
    store.updateMessageContent(change.conversationId, change.messageId, edited.content);
    // Drop every reply made after the edit, then put the old following messages back.
    store.deleteMessagesAfter(change.conversationId, change.messageId);
    if (change.previous.length > 1) store.restoreMessages(change.conversationId, change.previous.slice(1), index + 1);
    return 'Edit undone.';
  }
  store.updateMessageContent(change.conversationId, change.messageId, change.previousContent);
  return 'Edit undone.';
}

/** For tests and for when a conversation is deleted for good. */
export const clearChatUndo = (): void => {
  changes = [];
  pendingEdit = null;
  if (pendingEditTimer) clearTimeout(pendingEditTimer);
  pendingEditTimer = null;
  emitEdit();
};

export const undoableChatEdit = (): boolean => pendingEdit !== null;
export const subscribeChatEditUndo = (fn: () => void) => { editListeners.add(fn); return () => { editListeners.delete(fn); }; };

/** Shows the Undo bar for an edit-and-resend for a few seconds. */
export function offerChatEditUndo(id: string | null): void {
  if (!id) return;
  if (pendingEditTimer) clearTimeout(pendingEditTimer);
  pendingEdit = [id];
  pendingEditTimer = setTimeout(() => { pendingEdit = null; pendingEditTimer = null; emitEdit(); }, EDIT_UNDO_MS);
  emitEdit();
}

/** Undoes the pending edit-and-resend. Returns false when nothing can be restored. */
export function undoChatEditNow(): boolean {
  if (!pendingEdit) return false;
  const ids = pendingEdit;
  if (pendingEditTimer) clearTimeout(pendingEditTimer);
  pendingEdit = null;
  pendingEditTimer = null;
  const done = !!undoAll(ids);
  emitEdit();
  return done;
}

/** Undoes several changes made by one action, newest first. Returns the lines to show, or null if none were still in the list. */
export function undoAll(ids: Array<string | null>): string | null {
  const lines = ids.filter((id): id is string => !!id).reverse().map(undoChatChange).filter((line): line is string => !!line);
  return lines.length ? lines.join(' ') : null;
}
