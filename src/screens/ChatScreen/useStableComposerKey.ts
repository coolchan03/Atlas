import { useEffect, useRef, useState } from 'react';

export const NEW_CHAT_COMPOSER_KEY = 'new-chat-composer';

/**
 * The composer keeps its React key when a new chat gets its id after the first send. A key change would remount the
 * message box, drop focus and close the keyboard while the reply streams; the person could not type the next message.
 * Switching to a different chat still gives the new chat's box a new key, so its own draft opens.
 */
export function nextComposerKey(previousId: string | null | undefined, nextId: string | null | undefined, currentKey: string): string {
  if (previousId == null && nextId) return currentKey;
  return nextId ?? NEW_CHAT_COMPOSER_KEY;
}

export function useStableComposerKey(chatId: string | null | undefined, scopeKey: string): string {
  const previousId = useRef(chatId);
  const [key, setKey] = useState(scopeKey);
  useEffect(() => {
    const next = nextComposerKey(previousId.current, chatId, key);
    previousId.current = chatId;
    if (next !== key) setKey(next);
  }, [chatId, key]);
  return key;
}
