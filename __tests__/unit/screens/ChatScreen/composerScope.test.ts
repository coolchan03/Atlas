import { composerScope } from '../../../../src/screens/ChatScreen/ChatMessageArea';

const none: never[] = [];
it('opens a chat started from another screen with its text in the box', () => {
  expect(composerScope({ activeConversationId: 'c1', starter: 'What is this?', starterFor: 'c1', displayMessages: none } as never).starter).toBe('What is this?');
});

it('keeps that text out of another chat, and out of the chat once it has messages', () => {
  expect(composerScope({ activeConversationId: 'c2', starter: 'What is this?', starterFor: 'c1', displayMessages: none } as never).starter).toBeUndefined();
  expect(composerScope({ activeConversationId: 'c1', starter: 'What is this?', starterFor: 'c1', displayMessages: [{}] } as never).starter).toBeUndefined();
});

it('still fills a new chat with no id', () => {
  expect(composerScope({ activeConversationId: null, starter: 'Hi', starterFor: undefined, displayMessages: none } as never)).toEqual({ key: 'new-chat-composer', starter: 'Hi' });
  expect(composerScope({ activeConversationId: 'c3', starter: 'Hi', starterFor: undefined, displayMessages: none } as never).starter).toBeUndefined();
});
