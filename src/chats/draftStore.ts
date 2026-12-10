import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The text typed but not sent, per chat, so it survives the app being killed. A new chat that has not been saved yet
 * uses NEW_CHAT_DRAFT as its key. Kept in AsyncStorage (the chat data's encrypted store only takes its own key).
 */
export const NEW_CHAT_DRAFT = '__new-chat__';

interface ChatDraftState {
  drafts: Record<string, string>;
  /** Keeps the text for this chat; empty text removes the draft (a sent message clears it). */
  setDraft: (draftKey: string, text: string) => void;
}

export const useChatDrafts = create<ChatDraftState>()(
  persist(
    (set) => ({
      drafts: {},
      setDraft: (draftKey, text) => set((state) => {
        const { [draftKey]: _previous, ...others } = state.drafts;
        return { drafts: text ? { ...others, [draftKey]: text } : others };
      }),
    }),
    {
      name: 'chat-drafts',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ drafts: state.drafts }),
    },
  ),
);
