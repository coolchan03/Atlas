import { lastCodingProject } from '../../../src/coding/resumeCodingProject';
import type { Conversation } from '../../../src/types';

const chat = (over: Partial<Conversation>): Conversation => ({ id: 'c', title: 't', modelId: 'm', messages: [], createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', ...over });
const projects = [{ id: 'p1', name: 'Atlas' }, { id: 'p2', name: 'Site' }];

test('the project of the newest coding chat is offered', () => {
  const found = lastCodingProject([
    chat({ id: 'a', kind: 'coding', projectId: 'p1', updatedAt: '2026-12-02T00:00:00Z' }),
    chat({ id: 'b', kind: 'coding', projectId: 'p2', updatedAt: '2026-12-05T00:00:00Z' }),
  ], projects);
  expect(found).toEqual({ id: 'p2', name: 'Site' });
});

test('normal chats, private chats, archived chats and deleted projects are skipped', () => {
  expect(lastCodingProject([
    chat({ id: 'a', projectId: 'p1', updatedAt: '2026-12-09T00:00:00Z' }),
    chat({ id: 'b', kind: 'coding', projectId: 'p1', isPrivate: true, updatedAt: '2026-12-08T00:00:00Z' }),
    chat({ id: 'c', kind: 'coding', projectId: 'p1', isArchived: true, updatedAt: '2026-12-07T00:00:00Z' }),
    chat({ id: 'd', kind: 'coding', projectId: 'gone', updatedAt: '2026-12-06T00:00:00Z' }),
  ], projects)).toBeNull();
});
