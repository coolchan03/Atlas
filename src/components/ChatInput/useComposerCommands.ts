/** The composer's side of the slash commands: runs one, keeps its note until the person types again, and recalls a sent message. */
import { useEffect, useState } from 'react';
import { runChatCommand } from '../../chats/chatCommands';
import { useChatStore } from '../../stores/chatStore';

export function useComposerCommands(message: string, conversationId?: string | null) {
  const [note, setNote] = useState('');
  useEffect(() => { if (message) setNote(''); }, [message]);
  useEffect(() => { setNote(''); }, [conversationId]);

  return {
    note,
    dismiss: () => setNote(''),
    /** Null for an ordinary message. `send` is what goes to the model; `draft` is what goes back into the box. */
    run(text: string): { send?: string; draft?: string } | null {
      const result = runChatCommand(text, conversationId);
      if (!result || !('note' in result)) return result;
      if (typeof result.note === 'string') setNote(result.note);
      else {
        setNote('Working…');
        result.note.then(setNote).catch((e: Error) => setNote(e.message));
      }
      return {};
    },
    /** The last message sent in this chat, when the box is empty. */
    recall(current: string): string | null {
      if (current) return null;
      const chat = useChatStore.getState().conversations.find((c) => c.id === conversationId);
      return [...(chat?.messages ?? [])].reverse().find((m) => m.role === 'user')?.content ?? null;
    },
  };
}
