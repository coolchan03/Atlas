jest.useFakeTimers();
const mockAsk = jest.fn(async (_s: string, _u: string) => 'Tokyo spring trip');
jest.mock('../../src/study/engine', () => ({ askModel: (s: string, u: string) => mockAsk(s, u) }));
jest.mock('../../src/services/llm', () => ({ llmService: { isModelLoaded: () => true, isCurrentlyGenerating: () => false } }));
import { useChatStore } from '../../src/stores/chatStore';
import { registerAtlasHooks } from '../../src/bootstrap/atlasHooks';

registerAtlasHooks();
const reply = (id: string, text: string) => {
  useChatStore.setState({ streamingMessage: text, streamingForConversationId: id, isStreaming: true });
  useChatStore.getState().finalizeStreamingMessage(id, 100);
};
const flush = async () => { jest.advanceTimersByTime(3000); for (let i = 0; i < 10; i += 1) await Promise.resolve(); };

describe('naming a chat after its first answer', () => {
  it('names the chat a moment after the first reply, and asks nothing after later replies', async () => {
    const st = useChatStore.getState();
    const id = st.createConversation('m1');
    st.addMessage(id, { role: 'user', content: 'Help me plan a trip to Tokyo in spring' });
    reply(id, 'Sure, spring is cherry blossom season.');
    await flush();
    expect(mockAsk).toHaveBeenCalledTimes(1);
    expect(useChatStore.getState().conversations.find((c) => c.id === id)?.title).toBe('Tokyo spring trip');

    useChatStore.getState().addMessage(id, { role: 'user', content: 'And hotels?' });
    reply(id, 'Try Asakusa.');
    await flush();
    expect(mockAsk).toHaveBeenCalledTimes(1);
  });
});
