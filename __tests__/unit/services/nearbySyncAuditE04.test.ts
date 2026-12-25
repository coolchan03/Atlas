/** Audit E04: offline edits converge without phantom conflicts, lost folders, About Me edits or encrypted chat leaks. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { installNativeBoundary } from '../../harness/nativeBoundary';
import { mergeConversations, mergeProjects } from '../../../src/services/nearbySync/merge';
import type { Conversation, Project } from '../../../src/types';

const project = (id: string, name: string, at: string, extra: Partial<Project> = {}): Project => ({
  id, name, description: '', systemPrompt: '', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: at, ...extra,
});
const chat = (id: string, messages: string[], at: string, extra: Partial<Conversation> = {}): Conversation => ({
  id, title: 'Conversation', modelId: 'qwen', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: at,
  messages: messages.map((content, n) => ({ id: `${id}-m-${n}`, content, timestamp: 100 + n, role: 'user' })), ...extra,
});

function loadStores() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  return require('../../../src/services/nearbySync/stores') as typeof import('../../../src/services/nearbySync/stores');
}

const sortedShape = (items: Array<{ id: string; title?: string; name?: string; messages?: unknown }>) =>
  items.map((item) => `${item.id}|${item.title ?? item.name ?? ''}|${JSON.stringify(item.messages ?? [])}`).sort();

beforeEach(async () => { await AsyncStorage.clear(); });

describe('offline conversation edits (audit E04)', () => {
  it('does not make a phantom conflict when only the created or updated time differs', () => {
    const local = chat('c1', ['hello', 'there'], '2026-01-02T00:00:00.000Z');
    const remote = { ...chat('c1', ['hello', 'there'], '2026-01-01T00:00:00.000Z'), createdAt: '2025-12-31T00:00:00.000Z' };
    const result = mergeConversations([local], [remote]);
    expect(result.conflicts).toBe(0);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toEqual(local);
  });

  it('keeps both sides of real offline edits, converges, and is stable on a second sync', () => {
    const a = chat('c1', ['hello', 'written on phone A'], '2026-01-02T00:00:00.000Z');
    const b = chat('c1', ['hello', 'written on phone B'], '2026-01-03T00:00:00.000Z');
    const fromA = mergeConversations([a], [b]);
    const fromB = mergeConversations([b], [a]);
    expect(fromA.items).toHaveLength(2);
    expect(fromB.items).toHaveLength(2);
    expect(sortedShape(fromA.items)).toEqual(sortedShape(fromB.items));
    expect(fromA.items.some((item) => item.title.endsWith(' (sync conflict)'))).toBe(true);
    expect(sortedShape(mergeConversations(fromA.items, fromB.items).items)).toEqual(sortedShape(fromA.items));
  });

  it('never takes an encrypted chat that only opens on the other phone, and respects an open locked chat', () => {
    const locked = (blob: string, at: string) => chat('locked-1', ['Secret'], at, {
      title: 'Locked conversation', pinVerifier: 'verifier', protectedBlob: blob,
    });
    const local = locked('atlasbackup:v1:old', '2026-01-02T00:00:00.000Z');
    const remote = locked('atlasbackup:v1:new', '2026-01-03T00:00:00.000Z');
    expect(mergeConversations([local], [remote], () => false).items[0].protectedBlob).toBe('atlasbackup:v1:new');
    expect(mergeConversations([local], [remote], () => true).items[0].protectedBlob).toBe('atlasbackup:v1:old');
    // Device-bound ciphertext from the other phone is never added here.
    expect(mergeConversations([], [locked('device-key-only-blob', '2026-01-03T00:00:00.000Z')]).items).toHaveLength(0);
    expect(mergeConversations([], [chat('p1', ['temporary'], '2026-01-02T00:00:00.000Z', { isPrivate: true })]).items).toHaveLength(0);
  });
});

describe('conflicting project folders (audit E04)', () => {
  it('keeps both phones\' new client folders and a conflict copy when the folder changed on both sides', () => {
    const folderA = project('folder-1', 'Clients', '2026-01-03T00:00:00.000Z', { description: 'Changed on phone A' });
    const folderB = project('folder-1', 'Clients', '2026-01-02T00:00:00.000Z', { description: 'Changed on phone B' });
    const clientA = project('client-a', 'Acme Ltd', '2026-01-02T00:00:00.000Z', { parentId: 'folder-1' });
    const clientB = project('client-b', 'Beta Co', '2026-01-02T00:00:00.000Z', { parentId: 'folder-1' });
    const fromA = mergeProjects([folderA, clientA], [folderB, clientB]);
    const fromB = mergeProjects([folderB, clientB], [folderA, clientA]);
    const ids = (items: Project[]) => items.map((item) => item.id).sort();
    expect(ids(fromA.items)).toEqual(ids(fromB.items));
    expect(ids(fromA.items)).toContain('client-a');
    expect(ids(fromA.items)).toContain('client-b');
    expect(fromA.items.some((item) => item.name.endsWith(' (sync conflict)'))).toBe(true);
    expect(fromA.items.find((item) => item.id === 'client-a')?.parentId).toBe('folder-1');
    expect(fromA.items.find((item) => item.id === 'client-b')?.parentId).toBe('folder-1');
    // A second sync does not make more copies.
    expect(ids(mergeProjects(fromA.items, fromB.items).items)).toEqual(ids(fromA.items));
  });
});

describe('About Me updates (audit E04)', () => {
  const about = (state: Record<string, unknown>) => JSON.stringify({ state, version: 0 });
  const phoneA = {
    about: { name: 'Sam', age: '', work: 'Nurse', helpWith: '', interests: '', notes: '' },
    memories: ['Allergic to peanuts'], memoryRules: { 'Allergic to peanuts': 'ask' },
    memoryMode: 'all', allowRemoteMemories: false,
  };
  const phoneB = {
    about: { name: '', age: '34', work: 'Old job', helpWith: 'Plan my week', interests: '', notes: '' },
    memories: ['Allergic to peanuts', 'Dog is Max'], memoryRules: {},
    memoryMode: 'manual', allowRemoteMemories: true,
  };

  it('keeps each phone\'s fields and facts: the newer phone is the base, empty fields and missing facts come from the other', () => {
    const { mergeAboutMe, combine, ABOUT_ME } = loadStores();
    const merged = JSON.parse(mergeAboutMe(about(phoneA), about(phoneB), false));
    expect(merged.state.about).toEqual({ name: 'Sam', age: '34', work: 'Nurse', helpWith: 'Plan my week', interests: '', notes: '' });
    expect([...merged.state.memories].sort()).toEqual(['Allergic to peanuts', 'Dog is Max']);
    expect(merged.state.memoryRules).toEqual({ 'Allergic to peanuts': 'ask' });
    // The mode switches follow the newer phone.
    expect(merged.state.memoryMode).toBe('all');
    expect(merged.state.allowRemoteMemories).toBe(false);
    // The other phone, with the same remote (newer) copy, reaches the same result.
    const fromB = JSON.parse(mergeAboutMe(about(phoneB), about(phoneA), true));
    expect(fromB.state.about).toEqual(merged.state.about);
    expect([...fromB.state.memories].sort()).toEqual([...merged.state.memories].sort());
    const combined = JSON.parse(combine(ABOUT_ME, { local: about(phoneA), remote: about(phoneB), remoteNewer: false }) ?? '{}');
    expect(combined.state.about.work).toBe('Nurse');
    expect(combined.state.about.helpWith).toBe('Plan my week');
  });

  it('does not repeat the same fact when the two phones differ only by letter case', () => {
    const { mergeAboutMe } = loadStores();
    const merged = JSON.parse(mergeAboutMe(
      about({ ...phoneA, memories: ['Allergic to Peanuts'] }),
      about({ ...phoneB, memories: ['Allergic to peanuts'] }),
      true,
    ));
    expect(merged.state.memories).toHaveLength(1);
  });
});
