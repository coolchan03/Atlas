import { selectRemovable, writeToRemovable, readFromRemovable, type StorageAdapter, type StorageIdentity } from '../../../src/services/storage/removableTarget';
import { createRouteTracer, routeTraceProblems, sanitizeRouteParams } from '../../../src/navigation/routeTrace';
import { canReopenTab } from '../../../src/windowsHost/workspaceTabs';
import { selectMemories } from '../../../src/services/memorySelection';

describe('removable storage recovery', () => {
  function adapter(initial: StorageIdentity | null): StorageAdapter & { identity: StorageIdentity | null; writes: string[]; files: Map<string, string> } {
    const state = {
      identity: initial, writes: [] as string[], files: new Map<string, string>(),
      current: () => state.identity,
      write: async (id: StorageIdentity, p: string, data: string) => { state.writes.push(`${id.volumeId}:${p}`); state.files.set(p, data); },
      read: async (_id: StorageIdentity, p: string) => state.files.get(p) ?? null,
    };
    return state;
  }

  it('stops when the volume disappears mid-save and writes nothing to a new identity', async () => {
    const disk = adapter({ volumeId: 'vol-A', mountPath: '/media/usb' });
    let selection = selectRemovable(disk);
    expect(selection.needsReselect).toBe(false);
    disk.identity = null;
    selection = await writeToRemovable(disk, selection, 'notes.txt', 'first');
    expect(selection.needsReselect).toBe(true);
    expect(selection.lastError).toMatch(/disappeared/);
    expect(disk.writes).toEqual([]);
    disk.identity = { volumeId: 'vol-B', mountPath: '/media/usb' };
    selection = await writeToRemovable(disk, selection, 'notes.txt', 'second');
    expect(selection.needsReselect).toBe(true);
    expect(disk.writes).toEqual([]);
    selection = selectRemovable(disk);
    expect(selection.selected?.volumeId).toBe('vol-B');
    selection = await writeToRemovable(disk, selection, 'notes.txt', 'third');
    expect(disk.writes).toEqual(['vol-B:notes.txt']);
    const read = await readFromRemovable(disk, selection, 'notes.txt');
    expect(read.text).toBe('third');
  });
});

describe('PIN isolation and crash recovery substitutes', () => {
  it('keeps locked project content out of memory retrieval and closed-tab restore', () => {
    const facts = ['Alpha secret phrase', 'Beta secret phrase'];
    expect(selectMemories({ facts, query: 'secret', mode: 'off', rules: {}, maxChars: 500 })).toEqual([]);
    expect(canReopenTab({ kind: 'chat', id: 'locked-chat' }, [{ id: 'locked-chat', pinVerifier: 'hash' }])).toBe(false);
    expect(canReopenTab({ kind: 'chat', id: 'private-chat' }, [{ id: 'private-chat', isPrivate: true }])).toBe(false);
    expect(canReopenTab({ kind: 'chat', id: 'ordinary' }, [{ id: 'ordinary' }])).toBe(true);
  });

  it('records route transitions without chat text and flags dead ends and unknown routes', () => {
    let clock = 100;
    const tracer = createRouteTracer(() => clock++);
    tracer.record(null, 'start', 'Home');
    tracer.record('Home', 'navigate', 'Chat');
    tracer.record('Chat', 'back', 'Home');
    expect(tracer.events).toHaveLength(3);
    expect(sanitizeRouteParams({ conversationId: 'c1', draftText: 'secret', title: 'private', count: 2 })).toEqual({ conversationId: 'c1', count: 2 });
    expect(routeTraceProblems(tracer.events, ['Home', 'Chat'])).toEqual([]);
    const bad = createRouteTracer(() => 1);
    bad.record(null, 'start', 'Home');
    bad.record('Home', 'navigate', 'Missing');
    bad.record('Missing', 'navigate', 'Missing');
    expect(routeTraceProblems(bad.events, ['Home', 'Chat']).join(' ')).toMatch(/unknown route/);
    expect(routeTraceProblems(bad.events, ['Home', 'Chat']).join(' ')).toMatch(/dead-end/);
  });
});
