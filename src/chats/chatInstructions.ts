/** Writes one chat's standing instructions, from the chat settings box or the /instruct command. */
import { useChatStore } from '../stores/chatStore';

export function setChatInstructions(conversationId: string, instructions: string): void {
  useChatStore.setState((s) => ({ conversations: s.conversations.map((c) => (c.id === conversationId ? { ...c, instructions } : c)) }));
}
