import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { decideDraftRecovery } from './draftRecovery';
import { setBlankChatExtraPinProvider } from '../stores/blankChats';

/**
 * The text typed but not sent, per chat, so it survives the app being killed. A new chat that has not been saved yet
 * uses NEW_CHAT_DRAFT as its key. Kept in AsyncStorage (the chat data's encrypted store only takes its own key).
 */
export const NEW_CHAT_DRAFT = '__new-chat__';

interface ChatDraftState {
  drafts: Record<string, string>;
  /** When each draft's text last changed (ms since epoch). Drives the one-day expiry in draftRecovery.ts. */
  savedAt: Record<string, number>;
  /** Keeps the text for this chat; empty text removes the draft (a sent message clears it). */
  setDraft: (draftKey: string, text: string, now?: number) => void;
}

export const useChatDrafts = create<ChatDraftState>()(
  persist(
    (set) => ({
      drafts: {},
      savedAt: {},
      setDraft: (draftKey, text, now = Date.now()) => set((state) => {
        const { [draftKey]: _previous, ...others } = state.drafts;
        const { [draftKey]: _previousTime, ...otherTimes } = state.savedAt;
        if (!text) return { drafts: others, savedAt: otherTimes };
        // Re-saving the same text (for example when the chat reopens) does not restart the expiry clock.
        const unchanged = state.drafts[draftKey] === text;
        return {
          drafts: { ...others, [draftKey]: text },
          savedAt: { ...otherTimes, [draftKey]: unchanged && state.savedAt[draftKey] !== undefined ? state.savedAt[draftKey] : now },
        };
      }),
    }),
    {
      name: 'chat-drafts',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ drafts: state.drafts, savedAt: state.savedAt }),
    },
  ),
);

// A blank chat with an unsent draft stays until that text is sent or deleted. It must not vanish when another chat opens.
setBlankChatExtraPinProvider(() => Object.keys(useChatDrafts.getState().drafts));

/**
 * The text to put back in a chat's composer on open: the saved draft when it is fresh, or '' when there is none, it is blank, or it
 * has expired (an expired or blank draft is dropped from the store).
 */
export function recoverDraft(draftKey: string, now = Date.now()): string {
  const { drafts, savedAt, setDraft } = useChatDrafts.getState();
  const text = drafts[draftKey];
  // A draft saved before timestamps existed has no time: treat it as saved now rather than discarding it.
  const decision = decideDraftRecovery(text === undefined ? null : { chatId: draftKey, text, savedAt: savedAt[draftKey] ?? now }, draftKey, now);
  if (decision.action === 'restore') return decision.text;
  if (decision.action === 'discard') setDraft(draftKey, '', now);
  return '';
}
