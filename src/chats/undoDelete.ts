import { logIgnored } from '../utils/logIgnored';
/**
 * Deleting a chat takes effect at once, then waits a few seconds for an Undo. The chat's images are
 * only deleted when the wait is over, so Undo brings back everything. Undo also clears the deletion
 * record that sync would send to the other phone.
 */
import { useChatStore, useAppStore } from '../stores';
import { onnxImageGeneratorService } from '../services';
import { nearbySync } from '../services/nearbySync';
import type { Conversation } from '../types';
import { chatRecoverable, useTrash } from '../trash/trash';
import { useOfflineSendQueue } from '../services/chat/offlineSendQueue';
import { useChatDrafts } from './draftStore';

const UNDO_MS = 15000; // long enough to read the message and tap Undo

interface Pending { conversation: Conversation; timer: ReturnType<typeof setTimeout> }
let pending: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

/** The chat that can still be brought back, if any. */
export const undoableChat = (): Conversation | null => pending?.conversation ?? null;
export const subscribeUndo = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

function removeImages(conversationId: string) {
  for (const id of useAppStore.getState().removeImagesByConversationId(conversationId))
    onnxImageGeneratorService.deleteGeneratedImage(id).catch(logIgnored('onnxImageGeneratorService.deleteGeneratedImage(id)'));
}

/** Ends the wait for the chat now: its images go for good. */
function finish() {
  if (!pending) return;
  clearTimeout(pending.timer);
  const { conversation } = pending;
  pending = null;
  if(!useTrash.getState().items.some(i=>i.kind==='chat'&&i.originalId===conversation.id))removeImages(conversation.id);
  emit();
}

/** Deletes a chat for good and clears its queued message, draft and generated images. */
export function deleteChatPermanently(conversationId: string): void {
  useOfflineSendQueue.getState().removeChat(conversationId);
  useChatDrafts.getState().setDraft(conversationId, '');
  removeImages(conversationId);
  useChatStore.getState().deleteConversation(conversationId);
}

export function deleteChatWithUndo(conversationId: string): void {
  const conversation = useChatStore.getState().conversations.find((c) => c.id === conversationId);
  // Locked and private chats are not kept in memory for an Undo: they go for good.
  if (!conversation || !chatRecoverable(conversation)) {
    deleteChatPermanently(conversationId);
    return;
  }
  useOfflineSendQueue.getState().removeChat(conversationId);
  finish();
  // Kept durably too, so it can still be restored after the toast is gone or the app restarts.
  useTrash.getState().add({ kind: 'chat', originalId: conversation.id, title: conversation.title || 'Chat', payload: conversation });
  useChatStore.getState().deleteConversation(conversationId);
  pending = { conversation, timer: setTimeout(finish, UNDO_MS) };
  emit();
}

export function undoDeleteChat(): void {
  if (!pending) return;
  clearTimeout(pending.timer);
  const { conversation } = pending;
  pending = null;
  if(!chatRecoverable(conversation)){emit();return;}
  useChatStore.getState().restoreConversation(conversation);
  useTrash.getState().discard(useTrash.getState().items.find((i) => i.kind === 'chat' && i.originalId === conversation.id)?.id ?? '');
  nearbySync.forgetDeletion('conversations', conversation.id);
  emit();
}
