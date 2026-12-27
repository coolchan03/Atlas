/**
 * Bug hunt: an edited message or removed tail of a chat must drop a compaction summary that was built from the old text.
 */
import { useChatStore } from '../src/stores/chatStore';

const conv = (id: string) => useChatStore.getState().conversations.find((c) => c.id === id)!;

describe('chatBugHunt: chat store drops stale compaction on edit and tail removal', () => {
  it('clears the compaction summary when a message is edited', () => {
    const store = useChatStore.getState();
    const id = store.createConversation('m1', 'Edit test');
    const msg = store.addMessage(id, { role: 'user', content: 'old words' });
    useChatStore.setState((s) => ({
      conversations: s.conversations.map((c) => c.id === id ? { ...c, compactionSummary: 'old summary', compactionCutoffMessageId: msg.id } : c),
    }));
    store.updateMessageContent(id, msg.id, 'new words');
    expect(conv(id).compactionSummary).toBeUndefined();
    expect(conv(id).compactionCutoffMessageId).toBeUndefined();
  });

  it('keeps the compaction summary when an edit does not change the text', () => {
    const store = useChatStore.getState();
    const id = store.createConversation('m1', 'Same text');
    const msg = store.addMessage(id, { role: 'user', content: 'same' });
    useChatStore.setState((s) => ({
      conversations: s.conversations.map((c) => c.id === id ? { ...c, compactionSummary: 'keep me', compactionCutoffMessageId: msg.id } : c),
    }));
    store.updateMessageContent(id, msg.id, 'same');
    expect(conv(id).compactionSummary).toBe('keep me');
  });

  it('clears the compaction summary when messages after a message are removed', () => {
    const store = useChatStore.getState();
    const id = store.createConversation('m1', 'Trim test');
    const first = store.addMessage(id, { role: 'user', content: 'first' });
    store.addMessage(id, { role: 'assistant', content: 'second' });
    useChatStore.setState((s) => ({
      conversations: s.conversations.map((c) => c.id === id ? { ...c, compactionSummary: 'stale', compactionCutoffMessageId: first.id } : c),
    }));
    store.deleteMessagesAfter(id, first.id);
    expect(conv(id).messages).toHaveLength(1);
    expect(conv(id).compactionSummary).toBeUndefined();
    expect(conv(id).compactionCutoffMessageId).toBeUndefined();
  });

  it('keeps the compaction summary when there is nothing after the chosen message', () => {
    const store = useChatStore.getState();
    const id = store.createConversation('m1', 'No trim');
    const only = store.addMessage(id, { role: 'user', content: 'only' });
    useChatStore.setState((s) => ({
      conversations: s.conversations.map((c) => c.id === id ? { ...c, compactionSummary: 'keep', compactionCutoffMessageId: only.id } : c),
    }));
    store.deleteMessagesAfter(id, only.id);
    expect(conv(id).compactionSummary).toBe('keep');
  });
});
