import type { Conversation, ConversationKind } from '../types';

const PART = / \(part \d+\)$/;

/** The title of the next part of a long chat: "Book (part 3)" after two parts exist. */
export function nextPartTitle(conversations: Conversation[], conv: Conversation): string {
  const base = conv.title.replace(PART, '');
  const count = conversations.filter((c) => c.projectId === conv.projectId && c.title.replace(PART, '') === base).length;
  return `${base} (part ${count + 1})`;
}

/** The chat-store actions a next part needs. */
export interface PartActions {
  conversations: Conversation[];
  createConversation: (modelId: string, title: string, projectId: string | undefined, isPrivate: boolean, kind?: ConversationKind) => string;
  setConversationAgent: (conversationId: string, agentId: string | null) => void;
  setStoryMode: (conversationId: string, mode: 'brainstorm' | 'draft') => void;
}

/** Opens the next part of a drafting chat in the same project, with the same agent, drafting on. Returns its id. */
export function startNextPartChat(store: PartActions, conversationId: string): string | null {
  const conv = store.conversations.find((c) => c.id === conversationId);
  if (!conv) return null;
  const id = store.createConversation(conv.modelId, nextPartTitle(store.conversations, conv), conv.projectId, conv.isPrivate ?? false, conv.kind);
  store.setConversationAgent(id, conv.agentId ?? null);
  store.setStoryMode(id, 'draft');
  return id;
}
