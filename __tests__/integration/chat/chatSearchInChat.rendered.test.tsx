/**
 * Find in this chat: the search button opens a field above the messages; typing finds the messages that contain the text,
 * the count reads "n of m", and the next and previous buttons step through them. The real ChatScreen, the real stores.
 */
import { setupChatScreen } from '../../harness/chatHarness';

it('finds the messages that contain the text and steps through them', async () => {
  const h = await setupChatScreen({ engine: 'llama' });
  const { useChatStore } = require('../../../src/stores');
  const id = useChatStore.getState().createConversation('model-1', 'Trip notes');
  useChatStore.getState().addMessage(id, { role: 'user', content: 'Plan three days in Madrid.' });
  useChatStore.getState().addMessage(id, { role: 'assistant', content: 'Day 1: the Prado and lunch.' });
  useChatStore.getState().addMessage(id, { role: 'user', content: 'What about Madrid at night?' });
  const screen = h.render();
  h.rtl.act(() => useChatStore.getState().setActiveConversation(id));

  h.rtl.fireEvent.press(screen.getByTestId('chat-search-open'));
  h.rtl.fireEvent.changeText(screen.getByTestId('chat-search-input'), 'madrid');
  expect(screen.getByTestId('chat-search-status').props.children).toBe('1 of 2');

  h.rtl.fireEvent.press(screen.getByTestId('chat-search-next'));
  expect(screen.getByTestId('chat-search-status').props.children).toBe('2 of 2');
  h.rtl.fireEvent.press(screen.getByTestId('chat-search-next'));
  expect(screen.getByTestId('chat-search-status').props.children).toBe('1 of 2');

  h.rtl.fireEvent.changeText(screen.getByTestId('chat-search-input'), 'zzz');
  expect(screen.getByTestId('chat-search-status').props.children).toBe('No matches');

  h.rtl.fireEvent.press(screen.getByTestId('chat-search-close'));
  expect(screen.queryByTestId('chat-search-bar')).toBeNull();
});
