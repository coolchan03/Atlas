import { nextComposerKey } from '../../../../src/screens/ChatScreen/useStableComposerKey';

describe('the message box key across chat changes', () => {
  it('keeps the same key when a new chat gets its id after the first send', () => {
    expect(nextComposerKey(null, 'chat-1', 'new-chat-composer')).toBe('new-chat-composer');
  });
  it('uses a new key when switching to a different chat', () => {
    expect(nextComposerKey('chat-1', 'chat-2', 'new-chat-composer')).toBe('chat-2');
    expect(nextComposerKey('chat-1', 'chat-2', 'chat-1')).toBe('chat-2');
  });
  it('goes back to the new-chat key when no chat is open', () => {
    expect(nextComposerKey('chat-2', null, 'chat-2')).toBe('new-chat-composer');
  });
});
