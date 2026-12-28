/**
 * A chat with nothing in it is removed automatically: when the person moves to another chat, starts a new chat, leaves the
 * chat screen or opens the app. Chats with messages, the chat being opened and a chat that is still streaming a reply are kept.
 * Generic over the few fields it reads, so it imports no store.
 */
export interface BlankCheckable {
  id: string;
  messages: unknown[];
}

/** Chats that must stay while empty, such as a new chat with a queued first message that has not gone out yet. */
let pinnedChatIds: () => string[] = () => [];
let extraPinnedChatIds: () => string[] = () => [];
export function setBlankChatPinProvider(provider: () => string[]): void { pinnedChatIds = provider; }
/** Another source of empty chats that must stay, such as unsent drafts. */
export function setBlankChatExtraPinProvider(provider: () => string[]): void { extraPinnedChatIds = provider; }

export function withoutBlankChats<T extends BlankCheckable>(conversations: T[], ...keep: Array<string | null | undefined>): T[] {
  const kept = new Set<string>([...keep.filter((id): id is string => !!id), ...pinnedChatIds(), ...extraPinnedChatIds()]);
  return conversations.filter((c) => kept.has(c.id) || c.messages.length > 0);
}

interface BlankState<T extends BlankCheckable> {
  conversations: T[];
  activeConversationId: string | null;
  streamingForConversationId?: string | null;
}

/** The store slice after removing empty chats. Returns the same state object when nothing was removed. */
export function pruneBlankState<S extends BlankState<T>, T extends BlankCheckable>(state: S, keepActive = true): S {
  const conversations = withoutBlankChats(state.conversations, state.streamingForConversationId, keepActive ? state.activeConversationId : null);
  if (conversations.length === state.conversations.length) return state;
  const activeConversationId = conversations.some((c) => c.id === state.activeConversationId) ? state.activeConversationId : null;
  return { conversations, activeConversationId } as S;
}

/** Chats loaded from storage with empty ones dropped, and the active id cleared if that chat was empty. */
export function mergeSavedChats<S extends BlankState<T>, T extends BlankCheckable>(
  saved: Partial<{ conversations: T[]; activeConversationId: string | null }> | undefined,
  current: S,
): S {
  if (!saved?.conversations) return current;
  const conversations = withoutBlankChats(saved.conversations, current.streamingForConversationId);
  const activeConversationId = conversations.some((c) => c.id === saved.activeConversationId) ? saved.activeConversationId ?? null : null;
  return { ...current, ...saved, conversations, activeConversationId } as S;
}
