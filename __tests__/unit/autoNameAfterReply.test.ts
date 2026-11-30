jest.useFakeTimers();
const mockName = jest.fn(async (_o?: unknown) => 1);
jest.mock('../../src/services/autoChatTitle', () => ({ nameChatsInBackground: (o: unknown) => mockName(o) }));
import { useChatStore } from '../../src/stores/chatStore';

describe('naming a chat after its first answer', () => {
  it('asks for a name a moment after the first reply, and not after later replies', () => {
    const st = useChatStore.getState();
    const id = st.createConversation('m1');
    st.addMessage(id, { role: 'user', content: 'Help me plan a trip to Tokyo in spring' });
    useChatStore.setState({ streamingMessage: 'Sure, spring is cherry blossom season.', streamingForConversationId: id, isStreaming: true });
    useChatStore.getState().finalizeStreamingMessage(id, 100);
    jest.advanceTimersByTime(3000);
    expect(mockName).toHaveBeenCalledTimes(1);
    expect(mockName).toHaveBeenCalledWith(expect.objectContaining({ only: id }));

    useChatStore.getState().addMessage(id, { role: 'user', content: 'And hotels?' });
    useChatStore.setState({ streamingMessage: 'Try Asakusa.', streamingForConversationId: id, isStreaming: true });
    useChatStore.getState().finalizeStreamingMessage(id, 100);
    jest.advanceTimersByTime(3000);
    expect(mockName).toHaveBeenCalledTimes(1);
  });
});
