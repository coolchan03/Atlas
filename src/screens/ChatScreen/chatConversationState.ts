/**
 * Pure checks for the open chat's streaming flag and for releasing a message queued behind a model load.
 */

/** True only when a streaming reply belongs to the open SAVED conversation. Two empty ids are not a match. */
export function isStreamingForOpenConversation(
  activeConversationId: string | null | undefined,
  streamingForConversationId: string | null | undefined,
): boolean {
  return !!activeConversationId && streamingForConversationId === activeConversationId;
}

/** A message queued while the model loaded goes out only when no load is running and the text model is ready. */
export function shouldDrainModelQueue(input: {
  isModelLoading: boolean;
  ready: boolean;
  queuedForChat: boolean;
}): boolean {
  return !input.isModelLoading && input.ready && input.queuedForChat;
}
