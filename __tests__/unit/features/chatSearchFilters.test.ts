import { applyChatFilters, hasActiveChatFilters } from '../../../src/chats/chatSearchFilters';
import type { Conversation } from '../../../src/types';

const chat = (over: Partial<Conversation>): Conversation => ({
  id: 'c', title: 't', modelId: 'm', messages: [], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...over,
} as Conversation);

describe('chat search filters', () => {
  const chats = [
    chat({ id: 'a', projectId: 'p1', updatedAt: '2026-03-01T00:00:00Z' }),
    chat({ id: 'b', updatedAt: '2026-06-01T00:00:00Z', isArchived: true }),
    chat({ id: 'c', updatedAt: '2026-09-01T00:00:00Z', messages: [{ id: 'm', role: 'user', content: 'x', timestamp: 0, attachments: [{ id: 'f', type: 'image', uri: 'u' } as never] }] }),
  ];

  it('keeps everything when no filter is set', () => {
    expect(applyChatFilters(chats, {}).map((c) => c.id)).toEqual(['a', 'b', 'c']);
    expect(hasActiveChatFilters({})).toBe(false);
  });

  it('filters by project, with none meaning outside any project', () => {
    expect(applyChatFilters(chats, { projectId: 'p1' }).map((c) => c.id)).toEqual(['a']);
    expect(applyChatFilters(chats, { projectId: 'none' }).map((c) => c.id)).toEqual(['b', 'c']);
  });

  it('filters by update date and archive state', () => {
    expect(applyChatFilters(chats, { updatedAfter: Date.parse('2026-05-01T00:00:00Z') }).map((c) => c.id)).toEqual(['b', 'c']);
    expect(applyChatFilters(chats, { archive: 'archived' }).map((c) => c.id)).toEqual(['b']);
    expect(applyChatFilters(chats, { archive: 'active' }).map((c) => c.id)).toEqual(['a', 'c']);
  });

  it('filters chats with attachments', () => {
    expect(applyChatFilters(chats, { withAttachments: true }).map((c) => c.id)).toEqual(['c']);
    expect(hasActiveChatFilters({ withAttachments: true })).toBe(true);
  });
});
