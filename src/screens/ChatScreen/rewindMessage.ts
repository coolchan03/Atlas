/**
 * "Rewind to here": takes back the file changes made at or after a chat message, newest first, after the person confirms.
 * The chat messages themselves are not removed. The confirm text names how many changes will go.
 */
import { Alert } from 'react-native';
import type { Message } from '../../types';
import { changesSince, undoSince } from '../../services/undo/undoLog';

export function confirmRewind(message: Message): void {
  const since = message.timestamp;
  const count = changesSince(since).length;
  if (count === 0) {
    Alert.alert('Nothing to rewind', 'No file changes were made after this message.');
    return;
  }
  Alert.alert(
    'Rewind to here?',
    `${count} file change${count === 1 ? '' : 's'} made after this message will be taken back, newest first. Chat messages are not removed. Changes from other chats made in that time are taken back too.`,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Rewind',
        style: 'destructive',
        onPress: () => { undoSince(since).then((lines) => Alert.alert('Rewound', lines.join('\n'))).catch((e: unknown) => Alert.alert('Could not rewind', String((e as Error)?.message ?? e))); },
      },
    ],
  );
}
