import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { branchChatFromMessage } from '../../services/chatBranches';
import type { Message } from '../../types';

interface BranchActionsOptions { chatId?: string | null; busy: boolean; openChat: (id: string) => void }
export function useChatBranchActions(options: BranchActionsOptions) {
  const latest = useRef(options);
  latest.current = options;
  const [comparisonId, setComparisonId] = useState<string | null>(null);
  const request = (message: Message) => {
    const { chatId, busy } = latest.current;
    if (!chatId || busy) return;
    Alert.alert('Create an independent text branch?', 'The original stays unchanged. Text through this message is copied; files, audio, and tool-call records are not. Private chats remain temporary. A protected branch keeps the source protection and opens with its PIN.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Create branch', onPress: async () => {
        try {
          if (latest.current.chatId !== chatId || latest.current.busy) throw new Error('The chat changed or started generating. Try again.');
          const id = await branchChatFromMessage(chatId, message.id);
          if (latest.current.chatId === chatId) latest.current.openChat(id);
        } catch (e) { Alert.alert('Could not create branch', (e as Error).message); }
      } },
    ]);
  };
  return { request, comparisonId, closeComparison: () => setComparisonId(null), compare: () => {
    if (!latest.current.busy && latest.current.chatId) setComparisonId(latest.current.chatId);
  } };
}
