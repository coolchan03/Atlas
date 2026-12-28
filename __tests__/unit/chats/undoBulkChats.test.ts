import { bulkUndoLabel, snapshotBulkChange, undoBulkChange, type UndoBulkSnapshot } from '../../../src/chats/undoBulkChats';

const chat = (id: string, extra: Record<string, unknown> = {}) => ({
  id, title: id, isArchived: false, projectId: undefined, isPrivate: false, ...extra,
});

describe('bulk chat undo snapshots', () => {
  it('records only chats that change, once each', () => {
    const chats = [chat('a'), chat('b', { isArchived: true }), chat('p', { isPrivate: true }), chat('x', { pinVerifier: 'hash' })];
    const snapshot = snapshotBulkChange('archive', ['a', 'a', 'b', 'p', 'x', 'missing'], chats);
    expect(snapshot).toEqual({ kind: 'archive', previous: { a: false }, count: 1 });
    expect(snapshotBulkChange('unarchive', ['a'], chats)).toBeNull();
    const unarchive = snapshotBulkChange('unarchive', ['b', 'p'], chats);
    expect(unarchive).toEqual({ kind: 'unarchive', previous: { b: true }, count: 1 });
  });

  it('restores archive state and skips chats deleted since the action', () => {
    const snapshot = snapshotBulkChange('archive', ['a', 'b'], [chat('a'), chat('b')])!;
    const calls: Array<[string, boolean]> = [];
    const api = { archive: (id: string, value: boolean) => calls.push([id, value]), moveToProject: jest.fn() };
    expect(undoBulkChange(snapshot, api, { exists: (id) => id !== 'b', isPrivate: () => false })).toBe(1);
    expect(calls).toEqual([['a', false]]);
  });

  it('restores the previous project and ignores a chat that became private', () => {
    const chats = [chat('a', { projectId: 'alpha' }), chat('b', { projectId: undefined }), chat('secret', { projectId: 'alpha', protectedBlob: 'blob' })];
    const snapshot = snapshotBulkChange('move', ['a', 'b', 'secret'], chats)!;
    expect(snapshot).toEqual({ kind: 'move', previous: { a: 'alpha', b: null }, count: 2 });
    const moved: Array<[string, string | null]> = [];
    const api = { archive: jest.fn(), moveToProject: (id: string, projectId: string | null) => moved.push([id, projectId]) };
    const restored = undoBulkChange(snapshot, api, { exists: () => true, isPrivate: (id) => id === 'b' });
    expect(restored).toBe(1);
    expect(moved).toEqual([['a', 'alpha']]);
  });

  it('labels the undo bar text', () => {
    expect(bulkUndoLabel('archive', 1)).toBe('1 chat archived');
    expect(bulkUndoLabel('move', 3)).toBe('3 chats moved');
    expect(bulkUndoLabel('unarchive', 2)).toBe('2 chats unarchived');
  });

  it('does not apply the same snapshot twice', () => {
    const snapshot: UndoBulkSnapshot = { kind: 'archive', previous: { a: false }, count: 1 };
    const archive = jest.fn();
    const api = { archive, moveToProject: jest.fn() };
    expect(undoBulkChange(snapshot, api, { exists: () => false, isPrivate: () => false })).toBe(0);
    expect(archive).not.toHaveBeenCalled();
  });
});
