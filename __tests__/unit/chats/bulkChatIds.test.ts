import { bulkChatIds } from '../../../src/chats/bulkChats';

describe('bulkChatIds', () => {
  const chats = [
    { id: 'c1', projectId: null },
    { id: 'c2', projectId: 'p1' },
    { id: 'c3', projectId: 'p1' },
    { id: 'c4', projectId: 'p2' },
  ];

  it('adds every chat inside the picked project folders to the picked chats, with no repeats', () => {
    expect(bulkChatIds(['c1', 'c2'], ['p1'], chats)).toEqual(['c1', 'c2', 'c3']);
    expect(bulkChatIds(['c1'], ['p1', 'p2'], chats)).toEqual(['c1', 'c2', 'c3', 'c4']);
  });

  it('returns only the picked chats when no folder is picked', () => {
    expect(bulkChatIds(['c4'], [], chats)).toEqual(['c4']);
    expect(bulkChatIds([], [], chats)).toEqual([]);
  });
});
