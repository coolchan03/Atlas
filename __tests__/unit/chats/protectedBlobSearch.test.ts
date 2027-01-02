import { matchChats } from '../../../src/chats/chatSearch';
import { filterChats, filterOptionsFor, NO_CHAT_FILTERS } from '../../../src/chats/chatFilters';

const project = { id: 'p1', name: 'Secret Project', protectedBlob: 'sealed' } as never;
const chat = {
  id: 'c1', projectId: 'p1', title: 'Public title',
  messages: [{ id: 'm1', role: 'user', content: 'secret words inside the chat' }],
  updatedAt: '2026-05-01T00:00:00.000Z', protectedBlob: 'sealed',
} as never;

it('does not search, filter or offer chats that only carry a protectedBlob lock', () => {
  expect(matchChats([chat], 'secret', () => project)).toEqual([]);
  expect(matchChats([chat], 'Public', () => project)).toEqual([]);
  expect(filterChats([chat], { ...NO_CHAT_FILTERS, lockedOnly: true }, Date.parse('2026-05-02'))).toHaveLength(1);
  expect(filterOptionsFor([chat], [project as never], []).projects).toEqual([]);
});
