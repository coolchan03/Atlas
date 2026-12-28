/** The edit-and-resend undo snapshot restores the old turn and replaces any reply made after the edit. */
jest.mock('../../../src/stores/chatStore', () => ({ useChatStore: { getState: jest.fn() } }));

import { useChatStore } from '../../../src/stores/chatStore';
import {
  clearChatUndo, offerChatEditUndo, rememberChatEditResend, subscribeChatEditUndo,
  undoableChatEdit, undoChatChange, undoChatEditNow,
} from '../../../src/services/undo/chatUndo';

const message = (id: string, role: 'user' | 'assistant', content: string) => ({ id, role, content, timestamp: 1 }) as never;

describe('edit-and-resend chat undo', () => {
  afterEach(() => { clearChatUndo(); jest.clearAllMocks(); });

  it('restores the old text and tail and drops the new reply', () => {
    const oldTail = [message('u1', 'user', 'old question'), message('a1', 'assistant', 'old reply'), message('u2', 'user', 'second')];
    const id = rememberChatEditResend('c1', 'u1', oldTail)!;
    expect(id).toBeTruthy();
    const store = {
      conversations: [{ id: 'c1', messages: [message('u1', 'user', 'new question'), message('a2', 'assistant', 'new reply')] }],
      updateMessageContent: jest.fn(), deleteMessagesAfter: jest.fn(), restoreMessages: jest.fn(),
    };
    (useChatStore.getState as jest.Mock).mockReturnValue(store);
    expect(undoChatChange(id)).toBe('Edit undone.');
    expect(store.updateMessageContent).toHaveBeenCalledWith('c1', 'u1', 'old question');
    expect(store.deleteMessagesAfter).toHaveBeenCalledWith('c1', 'u1');
    expect(store.restoreMessages).toHaveBeenCalledWith('c1', oldTail.slice(1), 1);
  });

  it('returns null and keeps the chat when the edited message is gone', () => {
    const id = rememberChatEditResend('c1', 'u1', [message('u1', 'user', 'old')])!;
    const store = { conversations: [{ id: 'c1', messages: [] }], updateMessageContent: jest.fn(), deleteMessagesAfter: jest.fn(), restoreMessages: jest.fn() };
    (useChatStore.getState as jest.Mock).mockReturnValue(store);
    expect(undoChatChange(id)).toBeNull();
    expect(store.deleteMessagesAfter).not.toHaveBeenCalled();
  });

  it('keeps no snapshot for an empty tail', () => {
    expect(rememberChatEditResend('c1', 'u1', [])).toBeNull();
  });

  it('offers and consumes one pending edit undo', () => {
    const listener = jest.fn();
    const stop = subscribeChatEditUndo(listener);
    offerChatEditUndo(null);
    expect(undoableChatEdit()).toBe(false);
    const remembered = rememberChatEditResend('c1', 'u1', [message('u1', 'user', 'old'), message('a1', 'assistant', 'old reply')])!;
    offerChatEditUndo(remembered);
    expect(undoableChatEdit()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    const store = {
      conversations: [{ id: 'c1', messages: [message('u1', 'user', 'edited')] }],
      updateMessageContent: jest.fn(), deleteMessagesAfter: jest.fn(), restoreMessages: jest.fn(),
    };
    (useChatStore.getState as jest.Mock).mockReturnValue(store);
    expect(undoChatEditNow()).toBe(true);
    expect(undoableChatEdit()).toBe(false);
    expect(undoChatEditNow()).toBe(false);
    stop();
  });
});
