/**
 * Chat actions that offer Undo: deleting a message, and resending an edit (which replaces the text and drops the replies after it).
 * The change is recorded before it happens, so Undo puts back what it removed.
 */
import { Alert } from 'react-native';
import type { Message } from '../../types';
import { messagesFrom, rememberChatEdit, rememberChatRemoval, undoAll } from '../../services/undo/chatUndo';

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

/** Runs the edit-and-resend, then offers Undo for the text and the replies it removed. */
export async function editAndResendWithUndo(o: { chatId: string | null; message: Message; doEdit: () => Promise<void | boolean> }): Promise<void> {
  if (!o.chatId) return o.doEdit().then(() => undefined);
  const { chatId, message, doEdit } = { ...o, chatId: o.chatId };
  const { messages, index } = messagesFrom(chatId, message.id);
  const undoIds = [rememberChatEdit(chatId, message.id, message.content), rememberChatRemoval(chatId, messages.slice(1), index + 1)];
  // A refused edit (no model loaded, another reply still running) changes nothing, so do not offer Undo for it.
  const applied = await doEdit();
  if (applied === false) return;
  if (undoIds.every((id) => !id)) return;
  Alert.alert('Message changed', 'The replies after it were removed.', [
    { text: 'OK', style: 'cancel' },
    { text: 'Undo', onPress: () => { undoAll(undoIds); } },
  ]);
}
