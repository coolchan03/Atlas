import { useRef } from 'react';

export const NEW_CHAT_COMPOSER_KEY = 'new-chat-composer';

/**
 * The composer keeps its React key when a new chat gets its id after the first send. A key change would remount the
 * message box, drop focus and close the keyboard while the reply streams; the person could not type the next message.
 * Switching to a different chat changes the key in the same render, before the composer's draft effect runs, so an
 * old draft can never be saved under the new chat.
 */
export function nextComposerKey(previousId: string | null | undefined, nextId: string | null | undefined, currentKey: string): string {
  if (previousId == null && nextId) return currentKey;
  return nextId ?? NEW_CHAT_COMPOSER_KEY;
}

export function useStableComposerKey(chatId: string | null | undefined, scopeKey: string): string {
  const previousId = useRef(chatId);
  const previousKey = useRef(scopeKey);
  const key = nextComposerKey(previousId.current, chatId, previousKey.current) === previousKey.current
    ? previousKey.current
    : scopeKey;
  previousId.current = chatId;
  previousKey.current = key;
  return key;
}
