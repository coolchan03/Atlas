/** The chat menu's "Summarise or write a book": summarises this chat, or writes a book from the chat's project files and chats. */
import { Alert } from 'react-native';
import { chatItem, summarizeItem, type ChatLike } from '../writing/itemActions';
import { startWritingBook } from '../writing/projectActions';

export function chatWorkMenu(chat: ChatLike): void {
  const item = chatItem(chat);
  if (typeof item === 'string') { Alert.alert('Summarise or write a book', item); return; }
  const report = (p: Promise<string> | string): void => {
    Promise.resolve(p).then((text) => Alert.alert(chat.title || 'Chat', text)).catch((e) => Alert.alert('Could not finish', e instanceof Error ? e.message : String(e)));
  };
  Alert.alert('Summarise or write a book', 'The result is saved in the chat\'s project. A book uses the project\'s files and chats. The chat itself is not changed.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Summarise', onPress: () => report(summarizeItem(item)) },
    { text: 'Write a book', onPress: () => report(startWritingBook(item.projectId)) },
  ]);
}
