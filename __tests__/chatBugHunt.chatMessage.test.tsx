/**
 * Bug hunt: a reply's numbered sources are read from the reply's own chat, not whichever chat is open.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ChatMessage } from '../src/components/ChatMessage';
import { useChatStore } from '../src/stores/chatStore';

describe('chatBugHunt: ChatMessage sources follow the conversationId prop', () => {
  it('lists sources from the message\'s own conversation even when another chat is active', () => {
    const store = useChatStore.getState();
    const convId = store.createConversation('m1', 'Sources chat');
    store.addMessage(convId, { role: 'user', content: 'What is new?' });
    store.addMessage(convId, { role: 'tool', toolName: 'web_search', content: '1. [Example Guide](https://example.com/guide)\nA useful quote.' });
    const reply = store.addMessage(convId, { role: 'assistant', content: 'The guide says so [1].' });
    const otherId = store.createConversation('m1', 'Other chat');
    store.setActiveConversation(otherId);

    const view = render(<ChatMessage message={reply} conversationId={convId} />);
    expect(view.getByTestId('reply-sources')).toBeTruthy();
    expect(view.getByText('1 example.com')).toBeTruthy();
  });
});
