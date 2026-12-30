import { useCallback, useEffect, useRef, useState } from 'react';
import { generationService, type QueuedMessage } from '../../services/generationService';
import { dispatchGenerationFn, splitLongSend } from './useChatGenerationActions';

type QueueOptions = {
  activeConversationId: string | null | undefined;
  genDepsRef: React.MutableRefObject<any>;
  startGenerationRef: React.MutableRefObject<(id: string, text: string) => Promise<void>>;
};

/**
 * The queue bar for the open chat: it counts only the messages waiting for this chat and clears only them.
 * It also keeps the queue processor registered while the Chat screen is open, and drains sends that were
 * left waiting when the screen was closed (for example after switching chats while a reply was running).
 */
export function useChatQueue({ activeConversationId, genDepsRef, startGenerationRef }: QueueOptions) {
  const [queueCount, setQueueCount] = useState(0);
  const [queuedTexts, setQueuedTexts] = useState<string[]>([]);
  const [queuedItems, setQueuedItems] = useState<QueuedMessage[]>([]);
  const conversationIdRef = useRef(activeConversationId);
  conversationIdRef.current = activeConversationId;

  useEffect(() => {
    const apply = (queued: QueuedMessage[]) => {
      const mine = queued.filter((m) => m.conversationId === conversationIdRef.current);
      setQueueCount(mine.length);
      setQueuedTexts(mine.map((m) => m.text));
      setQueuedItems(mine);
    };
    const unsub = generationService.subscribe((state) => apply(state.queuedMessages));
    apply(generationService.getState().queuedMessages);
    return unsub;
  }, []);

  useEffect(() => {
    const mine = generationService.getState().queuedMessages.filter((m) => m.conversationId === activeConversationId);
    setQueueCount(mine.length);
    setQueuedTexts(mine.map((m) => m.text));
    setQueuedItems(mine);
  }, [activeConversationId]);

  // Drain queued messages through the same routing layer as a fresh send.
  const handleQueuedSend = useCallback(async (item: QueuedMessage) => {
    // Keeps the forced imageMode so a force-image send stays image (#510); a very long text is split like a fresh send.
    const text = splitLongSend(genDepsRef.current, item.conversationId, item.text, item.attachments, item.imageMode);
    await dispatchGenerationFn(genDepsRef.current,
      { text, attachments: item.attachments, conversationId: item.conversationId, imageMode: item.imageMode }, startGenerationRef.current);
  }, [genDepsRef, startGenerationRef]);

  useEffect(() => {
    generationService.setQueueProcessor(handleQueuedSend);
    generationService.drainQueue();
    return () => generationService.setQueueProcessor(null);
  }, [handleQueuedSend]);

  const clearQueueHere = useCallback(() => {
    generationService.clearQueue(activeConversationId ?? undefined);
  }, [activeConversationId]);

  const removeQueued = useCallback((id: string) => {
    generationService.removeFromQueue(id);
  }, []);

  return { queueCount, queuedTexts, queuedItems, clearQueueHere, removeQueued };
}
