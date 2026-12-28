import { getDisplayMessages } from '../../../src/screens/ChatScreen/types';
import { Message } from '../../../src/types';

const base = (): StreamingArg => ({
  isThinking: false,
  streamingMessage: '',
  streamingReasoningContent: '',
  isStreamingForThisConversation: false,
});
type StreamingArg = Parameters<typeof getDisplayMessages>[1];

const msgs: Message[] = [
  { id: 'u1', role: 'user', content: 'hi', timestamp: 1 } as Message,
];

describe('getDisplayMessages', () => {
  it('does not add an empty reply bubble while the model loads for this reply', () => {
    // The compact status strip above the composer explains the wait. No empty assistant bubble is added.
    const out = getDisplayMessages(msgs, {
      ...base(),
      isModelLoading: true,
      loadingModelName: 'Qwen3.5-0.8B',
      isGeneratingForThisConversation: true,
    });
    expect(out).toBe(msgs);
  });

  it('does not add a bare thinking bubble once generation starts without tokens', () => {
    const out = getDisplayMessages(msgs, { ...base(), isThinking: true, isStreamingForThisConversation: true });
    expect(out).toBe(msgs);
  });

  it('adds the streaming bubble as soon as tokens arrive (it replaces the waiting status in place)', () => {
    const out = getDisplayMessages(msgs, {
      ...base(),
      streamingMessage: 'hello',
      isStreamingForThisConversation: true,
    });
    const last = out[out.length - 1] as any;
    expect(last.id).toBe('streaming');
    expect(last.content).toBe('hello');
    expect(out).toHaveLength(msgs.length + 1);
  });

  it('keeps a streaming reasoning block visible even before answer tokens', () => {
    const out = getDisplayMessages(msgs, {
      ...base(),
      streamingReasoningContent: 'weighing options',
      isStreamingForThisConversation: true,
    });
    const last = out[out.length - 1] as any;
    expect(last.id).toBe('streaming');
    expect(last.content).toBe('');
    expect(last.reasoningContent).toBe('weighing options');
  });

  it('does not show streaming text from another conversation', () => {
    const out = getDisplayMessages(msgs, {
      ...base(),
      streamingMessage: 'other chat',
      isStreamingForThisConversation: false,
    });
    expect(out).toBe(msgs);
  });
});
