import { isPlainChatItem, messageGroupFlags, senderLabelFor } from '../../../src/chats/messageGroups';

describe('messageGroupFlags', () => {
  it('groups two consecutive messages from the same sender and shows the gap only around the group', () => {
    const items = [
      { id: 'u1', role: 'user' },
      { id: 'a1', role: 'assistant' },
      { id: 'a2', role: 'assistant' },
      { id: 'a3', role: 'assistant' },
      { id: 'u2', role: 'user' },
    ];
    expect(messageGroupFlags(items)).toEqual([
      { groupStart: true, groupEnd: true },
      { groupStart: true, groupEnd: false },
      { groupStart: false, groupEnd: false },
      { groupStart: false, groupEnd: true },
      { groupStart: true, groupEnd: true },
    ]);
  });

  it('breaks a group at tool rows, system notes and work groups', () => {
    const items = [
      { id: 'a1', role: 'assistant', content: 'thinking aloud' },
      { id: 't1', role: 'tool', toolName: 'calculator' },
      { id: 'a2', role: 'assistant', content: 'answer' },
      { id: 's1', role: 'system', isSystemInfo: true },
      { id: 'a3', role: 'assistant', content: 'after note' },
      { id: 'wg', kind: 'work-group', messages: [] },
      { id: 'a4', role: 'assistant', content: 'after work' },
    ];
    const flags = messageGroupFlags(items);
    expect(flags[0]).toEqual({ groupStart: true, groupEnd: true });
    expect(flags[1]).toEqual({ groupStart: true, groupEnd: true });
    expect(flags[2]).toEqual({ groupStart: true, groupEnd: true });
    expect(flags[4]).toEqual({ groupStart: true, groupEnd: true });
    expect(flags[6]).toEqual({ groupStart: true, groupEnd: true });
  });

  it('treats an assistant message with tool calls as not plain, so the next reply starts a group', () => {
    expect(isPlainChatItem({ role: 'assistant', toolCalls: [{ id: 'c', name: 'web_search', arguments: '{}' }] })).toBe(false);
    expect(isPlainChatItem({ role: 'assistant', toolCalls: [] })).toBe(true);
    expect(isPlainChatItem({ role: 'user' })).toBe(true);
    expect(isPlainChatItem(null)).toBe(false);
  });

  it('groups a streaming reply as part of the assistant group when it follows an assistant message', () => {
    const flags = messageGroupFlags([
      { id: 'a1', role: 'assistant', content: 'first' },
      { id: 'streaming', role: 'assistant', content: 'second', isStreaming: true },
    ]);
    expect(flags[0]).toEqual({ groupStart: true, groupEnd: false });
    expect(flags[1]).toEqual({ groupStart: false, groupEnd: true });
  });
});

describe('senderLabelFor', () => {
  it('names the person and the assistant', () => {
    expect(senderLabelFor('user', 'Ada')).toBe('You');
    expect(senderLabelFor('assistant', 'Ada')).toBe('Ada');
    expect(senderLabelFor('assistant', '  ')).toBe('Shelly');
    expect(senderLabelFor('assistant')).toBe('Shelly');
  });
});
