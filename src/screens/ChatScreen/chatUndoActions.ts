/**
 * Chat actions that offer Undo: deleting a message, and resending an edit (which replaces the text and drops the replies after it).
 * The change is recorded before it happens, so Undo puts back what it removed. Deleting keeps its confirm alert; an
 * edit-and-resend shows the non-blocking Undo bar, so no "Message changed" modal follows every reply.
 */
import { Alert } from 'react-native';
import type { Message } from '../../types';
import { messagesFrom, offerChatEditUndo, rememberChatEditResend, rememberChatRemoval, undoAll } from '../../services/undo/chatUndo';

/** Runs the delete, then offers Undo. */
export function deleteMessageWithUndo(chatId: string, message: Message, doDelete: () => void): void {
  const { messages, index } = messagesFrom(chatId, message.id);
  const undoId = rememberChatRemoval(chatId, messages.slice(0, 1), index);
  doDelete();
  Alert.alert('Message deleted', undefined, [
    { text: 'OK', style: 'cancel' },
    { text: 'Undo', onPress: () => { undoAll([undoId]); } },
  ]);
}

/** Runs the edit-and-resend, then offers Undo for the old text and the tail it replaced. */
export async function editAndResendWithUndo(o: { chatId: string | null; message: Message; doEdit: () => Promise<void | boolean> }): Promise<void> {
  if (!o.chatId) { await o.doEdit(); return; }
  const { chatId, message, doEdit } = { ...o, chatId: o.chatId };
  // Read the tail BEFORE the edit; only keep it if the edit actually ran.
  const { messages } = messagesFrom(chatId, message.id);
  const applied = await doEdit();
  if (applied === false) return;
  const undoId = rememberChatEditResend(chatId, message.id, messages);
  offerChatEditUndo(undoId);
}
