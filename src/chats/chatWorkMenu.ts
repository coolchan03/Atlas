/** The chat menu's "Summarise or write a book": summarises this chat, or writes a book from the story talked about in it. */
import { Alert } from 'react-native';
import { chatItem, chatTranscript, summarizeItem, type ChatLike } from '../writing/itemActions';
import { startWritingBook } from '../writing/projectActions';
import { useProjectStore } from '../stores/projectStore';

/** Starts a book in a new Writing project, using what was discussed in this chat as the story idea. */
async function bookFromChat(chat: ChatLike, transcript: string): Promise<string> {
  const name = (chat.title || 'My book').trim().slice(0, 80) || 'My book';
  const project = useProjectStore.getState().createProject({ name, description: '', systemPrompt: '', kind: 'writing' });
  return startWritingBook(project.id, transcript);
}

export function chatWorkMenu(chat: ChatLike): void {
  const item = chatItem(chat);
  const report = (p: Promise<string> | string): void => {
    Promise.resolve(p).then((text) => Alert.alert(chat.title || 'Chat', text)).catch((e) => Alert.alert('Could not finish', e instanceof Error ? e.message : String(e)));
  };
  const cancel = { text: 'Cancel', style: 'cancel' as const };
  if (typeof item === 'string') {
    const transcript = chatTranscript(chat);
    if (!chat.projectId && transcript) {
      Alert.alert('Summarise or write a book', 'Write a book uses what you discussed in this chat as the story idea and saves it in a new Writing project. To summarise, move the chat into a project first.', [
        cancel,
        { text: 'Write a book', onPress: () => report(bookFromChat(chat, transcript)) },
      ]);
      return;
    }
    Alert.alert('Summarise or write a book', item); return;
  }
  Alert.alert('Summarise or write a book', 'The result is saved in the chat\'s project. A book uses the project\'s files and chats, and its story bible if it has one. The chat itself is not changed.', [
    cancel,
    { text: 'Summarise', onPress: () => report(summarizeItem(item)) },
    { text: 'Write a book', onPress: () => report(startWritingBook(item.projectId)) },
  ]);
}
