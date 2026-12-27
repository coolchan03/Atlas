/**
 * Shows the unfinished-turn notice left by a native crash: Retry repeats the last request, Change settings
 * opens the chat settings panel, and nothing is repeated automatically. Kept out of the screen hook to keep
 * that hook under the file-size cap.
 */
import { useChatStore } from '../../stores/chatStore';
import { reportModelFailure } from '../../services/modelFailureHandler';
import { clearGenerationCheckpoint, describeUnfinishedGeneration, recoverUnfinishedGeneration } from '../../services/generationCheckpoint';
import { recordModelHealth } from '../../services/modelHealth';
import { handleRetryMessageFn } from './useChatMessageHandlers';
import type { Message } from '../../types';

export interface UnfinishedGenerationContext {
  isGenerating: () => boolean;
  getDeps: () => any;
  onReconfigure: () => void;
  deleteMessagesAfter: (chatId: string, messageId: string) => void;
  setDebugInfo: (info: any) => void;
}

export async function showUnfinishedGenerationNotice(
  ctx: UnfinishedGenerationContext,
  isCancelled: () => boolean = () => false,
): Promise<void> {
  if (ctx.isGenerating()) return;
  const cp = await recoverUnfinishedGeneration();
  if (!cp || isCancelled()) return;
  const conv = useChatStore.getState().conversations.find((c) => c.id === cp.chatId);
  if (!conv) { await clearGenerationCheckpoint(cp.chatId); return; }
  const lastUser: Message | undefined = [...(conv.messages ?? [])].reverse().find((m) => m.role === 'user');
  const stepNote = cp.lastTool ? ` at tool step "${cp.lastTool.name}"` : '';
  void recordModelHealth({
    stage: 'recovered-crash', errorCode: cp.lastTool ? 'inference_failed' : 'native_crash',
    message: `A reply did not finish after a crash${stepNote}.`,
    modelFile: cp.model, backend: cp.backend, contextLength: cp.contextLength,
  });
  reportModelFailure('text', 'Unfinished reply', {
    id: `unfinished-generation-${cp.chatId}`,
    conversationId: cp.chatId,
    title: 'Reply interrupted',
    message: describeUnfinishedGeneration(cp),
    onRetry: lastUser ? () => {
      const deps = ctx.getDeps();
      if (!deps) return;
      void handleRetryMessageFn(lastUser, deps, {
        activeConversationId: cp.chatId, hasActiveModel: deps.hasActiveModel,
        activeConversation: conv, deleteMessagesAfter: ctx.deleteMessagesAfter, setDebugInfo: ctx.setDebugInfo,
      });
    } : undefined,
    onReconfigure: ctx.onReconfigure,
  });
}
