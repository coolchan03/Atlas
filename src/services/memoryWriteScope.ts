import { isPublicPinSource, livePinScope } from '../pins/privacy';
import { generationSession } from './generationSession';

export function resolveMemoryWriteScope(projectId?: string): { allowed: boolean; agentId?: string } {
  try {
    const state = require('../stores/chatStore').useChatStore.getState();
    const scope = livePinScope();
    // A turn continues in its own conversation even if the user opens a different chat.
    const turnId = generationSession.getConversationId() ?? state.activeConversationId;
    if (!turnId) return { allowed: !projectId };
    const chat = scope.conversations.find(c => c.id === turnId);
    if (!chat || (projectId && chat.projectId !== projectId) || !isPublicPinSource(turnId, scope)) return { allowed: false };
    return { allowed: true, agentId: chat.agentId ?? undefined };
  } catch { return { allowed: false }; }
}
