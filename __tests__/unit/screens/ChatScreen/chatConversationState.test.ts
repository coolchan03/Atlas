import {
  isStreamingForOpenConversation, shouldDrainModelQueue,
} from '../../../../src/screens/ChatScreen/chatConversationState';

describe('isStreamingForOpenConversation', () => {
  it('is false for a fresh chat where both ids are empty (no false "Preparing reply")', () => {
    expect(isStreamingForOpenConversation(null, null)).toBe(false);
    expect(isStreamingForOpenConversation(undefined, null)).toBe(false);
    expect(isStreamingForOpenConversation(null, 'chat-1')).toBe(false);
    expect(isStreamingForOpenConversation('', '')).toBe(false);
  });

  it('is true only when the streaming reply belongs to the open saved chat', () => {
    expect(isStreamingForOpenConversation('chat-1', 'chat-1')).toBe(true);
    expect(isStreamingForOpenConversation('chat-1', 'chat-2')).toBe(false);
    expect(isStreamingForOpenConversation('chat-2', 'chat-1')).toBe(false);
  });
});

describe('shouldDrainModelQueue', () => {
  it('waits while the model loads or the model is not ready', () => {
    expect(shouldDrainModelQueue({ isModelLoading: true, ready: true, queuedForChat: true })).toBe(false);
    expect(shouldDrainModelQueue({ isModelLoading: false, ready: false, queuedForChat: true })).toBe(false);
    expect(shouldDrainModelQueue({ isModelLoading: false, ready: true, queuedForChat: false })).toBe(false);
  });

  it('drains once the load finished, the model is ready and a message waits for this chat', () => {
    expect(shouldDrainModelQueue({ isModelLoading: false, ready: true, queuedForChat: true })).toBe(true);
  });
});
