/** Folder ordering uses its newest chat, even when another chat in it is pinned and older. */
import type { Conversation } from '../../../src/types';
import { buildChatListRows } from '../../../src/screens/chatListGrouping';

const chat = (id: string, projectId: string | undefined, updatedAt: string, isPinned = false): Conversation => ({
  id, title: id, modelId: 'm', messages: [], createdAt: updatedAt, updatedAt, projectId, isPinned,
});

it('date a project folder by its newest chat, not by an older pinned chat', () => {
  const projects = [{ id: 'p1', name: 'Work' }];
  const rows = buildChatListRows([
    chat('old-pinned', 'p1', '2026-10-01T10:00:00Z', true),
    chat('fresh', 'p1', '2026-10-20T10:00:00Z'),
    chat('loose', undefined, '2026-10-10T10:00:00Z'),
  ], projects, new Set());
  const folder = rows.find((row) => row.kind === 'folder');
  expect(folder?.updatedAt).toBe('2026-10-20T10:00:00Z');
  expect(rows.map((row) => row.id)).toEqual(['project:p1', 'loose']);
});

it('sorts malformed dates oldest without throwing', () => {
  const rows = buildChatListRows([
    chat('bad', undefined, 'not-a-date'),
    chat('good', undefined, '2026-10-10T10:00:00Z'),
  ], [], new Set());
  expect(rows.map((row) => row.id)).toEqual(['good', 'bad']);
});
