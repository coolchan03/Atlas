import { useEffect } from 'react';
import { useChatStore } from '../../stores/chatStore';
import { CODER_AGENT_ID, isCodingConversation } from '../../coding/codingChat';

/**
 * Whether the open chat is a coding chat: started as one, run by the Coder, or inside a GitHub or Coding project. A coding chat always runs on
 * the Coder agent, the only one that writes code, so the chat is moved onto it when it is not already.
 */
export function useCodingChat(conversationId: string | null | undefined, project: { githubRepo?: string | null; kind?: string | null } | null | undefined): boolean {
  const isCodingChat = useChatStore((s) => isCodingConversation(s.conversations.find((c) => c.id === conversationId), project));
  const agentId = useChatStore((s) => s.conversations.find((c) => c.id === conversationId)?.agentId);
  useEffect(() => {
    if (isCodingChat && conversationId && agentId !== CODER_AGENT_ID) useChatStore.getState().setConversationAgent(conversationId, CODER_AGENT_ID);
  }, [isCodingChat, conversationId, agentId]);
  return isCodingChat;
}
