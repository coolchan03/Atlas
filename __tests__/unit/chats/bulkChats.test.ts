import { applyBulkChatAction } from '../../../src/chats/bulkChats';

const make = () => {
  const calls: string[] = [];
  return {
    calls,
    api: {
      archive: (id: string, archived: boolean) => calls.push(`archive:${id}:${archived}`),
      remove: (id: string) => calls.push(`remove:${id}`),
      moveToProject: (id: string, p: string | null) => calls.push(`move:${id}:${p}`),
    },
  };
};

it('archives, unarchives, deletes and moves each chat once, even if an id repeats', () => {
  const a = make();
  expect(applyBulkChatAction({ action: 'archive', ids: ['1', '2', '1'] }, a.api)).toBe(2);
  expect(a.calls).toEqual(['archive:1:true', 'archive:2:true']);
  const b = make();
  applyBulkChatAction({ action: 'unarchive', ids: ['3'] }, b.api);
  applyBulkChatAction({ action: 'delete', ids: ['4'] }, b.api);
  applyBulkChatAction({ action: 'move', ids: ['5'], projectId: 'proj' }, b.api);
  expect(b.calls).toEqual(['archive:3:false', 'remove:4', 'move:5:proj']);
});
