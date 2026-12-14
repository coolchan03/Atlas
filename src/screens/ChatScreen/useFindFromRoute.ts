import { useEffect } from 'react';
import { useRoute } from '@react-navigation/native';

/**
 * A chat opened from the search screen carries the words searched for (`find`). The chat then opens its own find bar with
 * them, so the list jumps to the first message that says them.
 */
export function useFindFromRoute(open: (query: string) => void): void {
  const route = useRoute();
  const find = (route.params as { find?: string; conversationId?: string } | undefined)?.find;
  const chatId = (route.params as { conversationId?: string } | undefined)?.conversationId;
  useEffect(() => {
    if (find && find.trim()) open(find.trim());
    // Runs once per search result opened: a new chat or new words.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [find, chatId]);
}
