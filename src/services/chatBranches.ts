import type { Conversation } from '../types';
import { useChatStore } from '../stores/chatStore';
import { useProjectStore } from '../stores/projectStore';
import { useAppStore } from '../stores/appStore';
import { isChatUnlocked, prepareBranchCopy } from '../stores/encryptedChatStorage';
import { isProtectedProjectUnlocked } from '../stores/protectionState';
import { generationSession } from './generationSession';
import { generateId } from '../utils/generateId';
import { makeTextBranch, compareTextBranch } from './chatBranchPolicy';

const pending = new Set<string>();
function projectFor(conversation: Conversation) {
  return conversation.projectId ? useProjectStore.getState().getProject(conversation.projectId) : undefined;
}
function readable(conversation: Conversation): boolean {
  const project = projectFor(conversation);
  if (conversation.projectId && !project) return false;
  if (conversation.protectedBlob && !conversation.pinVerifier) return false;
  return (!conversation.pinVerifier || isChatUnlocked(conversation.id)) && (!project?.pinVerifier || isProtectedProjectUnlocked(project.id));
}
function assertIdle(source: Conversation): void {
  const state = useChatStore.getState();
  if (state.activeConversationId !== source.id || !state.conversations.includes(source) || !readable(source)) throw new Error('The source chat changed or locked. Open it again before branching.');
  if (state.isStreaming || state.isThinking || generationSession.getConversationId() || useAppStore.getState().isGeneratingImage) throw new Error('Finish or stop the current generation first.');
}
export async function branchChatFromMessage(sourceId: string, messageId: string): Promise<string> {
  const state = useChatStore.getState();
  if (!useChatStore.persist.hasHydrated()) throw new Error('Chat history is still opening.');
  const source = state.conversations.find(c => c.id === sourceId);
  if (!source) throw new Error('Source conversation not found.');
  assertIdle(source);
  if (pending.has(sourceId)) throw new Error('A branch is already being created.');
  pending.add(sourceId);
  try {
    const verifier = projectFor(source)?.pinVerifier;
    const copy = makeTextBranch(source, messageId, { id: generateId(), messageId: generateId, now: new Date().toISOString() });
    const prepared = await prepareBranchCopy(source, copy, !!verifier);
    try {
      assertIdle(source);
      if (projectFor(source)?.pinVerifier !== verifier) throw new Error('Project protection changed. Try again.');
      useChatStore.getState().restoreConversation(prepared.record);
    } catch (error) {
      await prepared.discard().catch(() => undefined);
      throw error;
    }
    return copy.id;
  } finally { pending.delete(sourceId); }
}
export function branchComparison(branchId: string) {
  const conversations = useChatStore.getState().conversations;
  const branch = conversations.find(c => c.id === branchId);
  const original = branch && conversations.find(c => c.id === branch.branchOrigin?.conversationId);
  if (!branch || !original || !readable(branch) || !readable(original)) return null;
  return compareTextBranch(branch, original);
}
