import { create } from 'zustand';

/**
 * Chats whose last reply was stopped with the Stop button and still show the part that was written.
 * The chat screen offers Resume (continue from the shown text) until the person sends a new message,
 * resumes, dismisses the offer, or starts another reply in that chat.
 */
interface StoppedReplyState {
  stopped: Record<string, true>;
}

export const useStoppedReplyStore = create<StoppedReplyState>(() => ({ stopped: {} }));

export function markReplyStopped(chatId: string): void {
  useStoppedReplyStore.setState((state) => (
    state.stopped[chatId] ? state : { stopped: { ...state.stopped, [chatId]: true } }
  ));
}

export function clearReplyStopped(chatId: string): void {
  useStoppedReplyStore.setState((state) => {
    if (!state.stopped[chatId]) return state;
    const stopped = { ...state.stopped };
    delete stopped[chatId];
    return { stopped };
  });
}
