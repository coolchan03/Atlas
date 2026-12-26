import type { Session } from '../../../src/roundtable/engine';
import {
  PROJECT_ROUNDTABLE_ACTIVE_LIMIT, ROUNDTABLE_ACTIVE_LIMIT, archiveSessionAt, combineProjectSessions,
  deleteSessionAt, normalizeLibrary, restoreSessionAt, roundtableStorageNote, saveSessionAt, splitProjectSessions,
} from '../../../src/roundtable/retention';

const session = (id: string, overrides: Partial<Session> = {}): Session => ({
  id, formatId: 'debate', topic: `Topic ${id}`, notes: '', roles: [], steps: [], cursor: 0, turns: [],
  summary: '', summarized: 0, state: '', status: 'done', createdAt: 1, ...overrides,
});

const libraryOf = (count: number) => ({ sessions: Array.from({ length: count }, (_, i) => session(`s-${i}`)), archived: [] });

it('archives the oldest active session instead of silently dropping it at the 40-session limit', () => {
  expect(ROUNDTABLE_ACTIVE_LIMIT).toBe(40);
  const full = libraryOf(40);
  const next = saveSessionAt(full, session('newest'), { now: 500 });
  expect(next.sessions).toHaveLength(40);
  expect(next.sessions[0].id).toBe('newest');
  expect(next.sessions.map((s) => s.id)).not.toContain('s-39');
  expect(next.archived).toHaveLength(1);
  expect(next.archived[0]).toMatchObject({ id: 's-39', archivedAt: 500 });
});

it('migrates a v1 session list into active and archived lists without losing or duplicating entries', () => {
  const legacy = [session('a'), session('b'), session('a')];
  const migrated = normalizeLibrary({ sessions: legacy });
  expect(migrated.sessions.map((s) => s.id)).toEqual(['a', 'b']);
  expect(migrated.archived).toEqual([]);
  const overflow = normalizeLibrary({ sessions: Array.from({ length: 45 }, (_, i) => session(`x-${i}`)), archived: [session('old'), session('a')] }, { now: 9 });
  expect(overflow.sessions).toHaveLength(40);
  expect(overflow.archived.map((s) => s.id)).toEqual(expect.arrayContaining(['x-40', 'x-41', 'x-42', 'x-43', 'x-44', 'old']));
  expect(overflow.archived.every((s) => !!s.archivedAt)).toBe(true);
});

it('archives, restores and permanently deletes only the chosen session', () => {
  const library = { sessions: [session('a'), session('b')], archived: [] };
  const archived = archiveSessionAt(library, 'a', 123);
  expect(archived.sessions.map((s) => s.id)).toEqual(['b']);
  expect(archived.archived[0]).toMatchObject({ id: 'a', archivedAt: 123 });
  const restored = restoreSessionAt(archived, 'a');
  expect(restored.sessions.map((s) => s.id)).toEqual(['a', 'b']);
  expect(restored.sessions[0].archivedAt).toBeUndefined();
  expect(restored.archived).toEqual([]);
  const deleted = deleteSessionAt(archived, 'a');
  expect(deleted.sessions.map((s) => s.id)).toEqual(['b']);
  expect(deleted.archived).toEqual([]);
});

it('restoring into a full active list archives another old session, never drops one', () => {
  const library = { sessions: Array.from({ length: 40 }, (_, i) => session(`s-${i}`)), archived: [session('restored', { archivedAt: 5 })] };
  const next = restoreSessionAt(library, 'restored', { now: 777 });
  expect(next.sessions).toHaveLength(40);
  expect(next.sessions[0].id).toBe('restored');
  expect(next.archived.map((s) => s.id)).toContain('s-39');
  expect(next.sessions.length + next.archived.length).toBe(41);
});

it('splits and combines project sessions, with archived entries kept by timestamp', () => {
  expect(PROJECT_ROUNDTABLE_ACTIVE_LIMIT).toBe(8);
  const list = [session('active-1'), session('archived-1', { archivedAt: 10 }), session('active-2')];
  const split = splitProjectSessions(list);
  expect(split.sessions.map((s) => s.id)).toEqual(['active-1', 'active-2']);
  expect(split.archived.map((s) => s.id)).toEqual(['archived-1']);
  expect(combineProjectSessions(split).map((s) => s.id)).toEqual(['active-1', 'active-2', 'archived-1']);
});

it('explains storage use when sessions are archived or the list is growing', () => {
  expect(roundtableStorageNote({ active: 5, archived: 0 })).toBeUndefined();
  expect(roundtableStorageNote({ active: 1, archived: 2 })).toMatch(/2 archived roundtables/);
  expect(roundtableStorageNote({ active: 31, archived: 0 })).toMatch(/oldest active one moves to Archived/);
});
