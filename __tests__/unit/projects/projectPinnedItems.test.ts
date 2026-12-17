import { projectPinnedItems, MAX_PROJECT_PINNED } from '../../../src/projects/projectPinnedItems';

const chats = [
  { id: 'c-biz', title: 'Pricing', projectId: 'biz', messages: [] },
  { id: 'c-other', title: 'Elsewhere', projectId: 'other', messages: [] },
  { id: 'c-private', title: 'Secret', projectId: 'biz', isPrivate: true, messages: [] },
  { id: 'c-loose', title: 'Loose', messages: [] },
] as never[];
const scope = { conversations: chats, projects: [{ id: 'biz' }, { id: 'other' }] as never[] };
const pin = (id: string, conversationId: string | null, pinnedAt: number) => ({ id, text: `Answer ${id}`, conversationId, conversationTitle: 'Chat', pinnedAt });

it('shows only pins and artifacts from this project\'s ordinary chats, newest first', () => {
  const items = projectPinnedItems('biz', { pins: [pin('p1', 'c-biz', 10), pin('p2', 'c-other', 20), pin('p3', 'c-private', 30), pin('p4', null, 40)],
    artifacts: [{ id: 'a1', title: 'Price list', source: { conversationId: 'c-biz' }, revisions: [{ createdAt: 5 }, { createdAt: 15 }] },
      { id: 'a2', title: 'Loose note', source: { conversationId: 'c-loose' }, revisions: [{ createdAt: 50 }] },
      { id: 'a3', title: 'No source', revisions: [{ createdAt: 60 }] }] }, scope);
  expect(items.map((i) => `${i.kind}:${i.id}`)).toEqual(['artifact:a1', 'pin:p1']);
  expect(items[0].detail).toBe('2 versions');
});

it('follows a chat that moved to another project, because it reads the chat as it is now', () => {
  const moved = { conversations: [{ ...(chats[0] as object), projectId: 'other' }] as never[], projects: scope.projects };
  expect(projectPinnedItems('biz', { pins: [pin('p1', 'c-biz', 10)], artifacts: [] }, moved)).toEqual([]);
  expect(projectPinnedItems('other', { pins: [pin('p1', 'c-biz', 10)], artifacts: [] }, moved)).toHaveLength(1);
});

it('keeps the dashboard short', () => {
  const many = Array.from({ length: MAX_PROJECT_PINNED + 5 }, (_, i) => pin(`p${i}`, 'c-biz', i));
  expect(projectPinnedItems('biz', { pins: many, artifacts: [] }, scope)).toHaveLength(MAX_PROJECT_PINNED);
});
