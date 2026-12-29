/** What counts as progress for a chat reply, and what happens when there has been none for minutes. */
import { useAppStore, useChatStore } from '../stores';
import logger from '../utils/logger';
import { logIgnored } from '../utils/logIgnored';
import { startStallWatchdog, toolTurnStallLimit } from './generationWatchdog';
import { resetReplyProgress, useReplyProgress } from './progress/replyProgress';

export function watchReplyForStall(conversationId: () => string | null, stop: () => Promise<unknown>): () => void {
  resetReplyProgress();
  const { downloadedModels, activeModelId } = useAppStore.getState();
  return startStallWatchdog({
    limitMs: toolTurnStallLimit(downloadedModels.find(m => m.id === activeModelId)?.engine),
    signature: () => {
      const chat = useChatStore.getState();
      const conv = chat.conversations.find(c => c.id === conversationId());
      return `${chat.streamingMessage.length}|${chat.streamingReasoningContent.length}|${conv?.messages.length ?? 0}|${useReplyProgress.getState().tokens}`;
    },
    onStall: () => {
      logger.warn('[GenerationService] no progress for minutes - stopping the reply');
      void stop().catch(logIgnored('stopping a reply that made no progress'));
      try { require('react-native').Alert.alert('Stopped waiting', 'The model made no progress for several minutes, so Atlantis stopped it. What it had written is kept. Try again, or ask for a smaller piece at a time.'); } catch (skippedError) { /* no UI */ logIgnored('replyStallWatch')(skippedError); }
    },
  });
}
