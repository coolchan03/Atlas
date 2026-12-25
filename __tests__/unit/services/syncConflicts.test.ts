/**
 * Sync conflict resolution: forked chats, projects and agents (keep the original, use the copy, keep both), and kept
 * copies of whole stores that sync replaced (put back or dismiss). The pure rules are tested directly; the live store
 * functions run against the real Zustand stores; the store copies use the AsyncStorage mock.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CONFLICT_SUFFIX,
  dismissAllStoreConflicts,
  dismissStoreConflict,
  findItemConflicts,
  listItemConflicts,
  listStoreConflicts,
  originalIdOf,
  plainLabel,
  resolveAllItemConflicts,
  resolveConflictItems,
  resolveItemConflict,
  restoreAllStoreConflicts,
  restoreStoreConflict,
  storeName,
} from '../../../src/services/nearbySync/conflicts';
import { keepConflictCopy, listConflictCopies } from '../../../src/services/nearbySync/conflictCopies';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useAgentStore } from '../../../src/stores/agentStore';

const FORK_ID = 'chat-1-peer-abcdef012345';
const AT = '2026-01-01T00:00:00.000Z';
/** A chat record: the label field is `title`. */
const chatItem = (id: string, title: string, extra: Record<string, unknown> = {}) => ({ id, title, updatedAt: AT, ...extra });
/** A project or agent record: the label field is `name`. */
const namedItem = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, updatedAt: AT, ...extra });

describe('forked item conflicts', () => {
  it('reads the original id and the plain name', () => {
    expect(originalIdOf(FORK_ID)).toBe('chat-1');
    expect(originalIdOf('chat-1')).toBe('chat-1');
    expect(plainLabel(`Trip${CONFLICT_SUFFIX}`)).toBe('Trip');
    expect(plainLabel('Trip')).toBe('Trip');
  });

  it('finds copies by their fork id or conflict suffix, and skips protected items', () => {
    const items = [
      chatItem('chat-1', 'Trip'),
      chatItem(FORK_ID, `Trip${CONFLICT_SUFFIX}`),
      chatItem('chat-2', `Work${CONFLICT_SUFFIX}`),
      chatItem('chat-3', `Secret${CONFLICT_SUFFIX}`, { pinVerifier: 'v', protectedBlob: 'blob' }),
      chatItem('chat-4', 'Normal'),
    ];
    const found = findItemConflicts(items, 'chat');
    expect(found).toEqual([
      { kind: 'chat', id: FORK_ID, originalId: 'chat-1', label: 'Trip', hasOriginal: true, updatedAt: AT },
      { kind: 'chat', id: 'chat-2', originalId: 'chat-2', label: 'Work', hasOriginal: false, updatedAt: AT },
    ]);
  });

  it('uses name for projects and agents, and title for chats', () => {
    expect(findItemConflicts([namedItem('p-peer-0123456789ab', `Home${CONFLICT_SUFFIX}`)], 'project')[0]).toMatchObject({ label: 'Home', kind: 'project' });
    expect(findItemConflicts([namedItem('a-peer-0123456789ab', `Coder${CONFLICT_SUFFIX}`)], 'agent')[0]).toMatchObject({ label: 'Coder', kind: 'agent' });
  });
});

describe('resolving a forked copy', () => {
  const now = Date.parse('2026-03-01T00:00:00.000Z');
  const makeList = () => [chatItem('chat-1', 'Trip', { updatedAt: '2026-01-02T00:00:00.000Z' }), chatItem(FORK_ID, `Trip${CONFLICT_SUFFIX}`), chatItem('chat-9', 'Other')];

  it('keep original: the copy is removed and the original is untouched', () => {
    const items = makeList();
    const r = resolveConflictItems(items, 'chat', { forkId: FORK_ID, choice: 'original', now });
    expect(r.changed).toBe(true);
    expect(r.items.map((x) => x.id)).toEqual(['chat-1', 'chat-9']);
    expect(r.items[0]).toBe(items[0]);
  });

  it('use the copy: it takes the original id and plain title, with a fresh updated time', () => {
    const r = resolveConflictItems(makeList(), 'chat', { forkId: FORK_ID, choice: 'fork', now });
    expect(r.changed).toBe(true);
    expect(r.items.map((x) => x.id)).toEqual(['chat-1', 'chat-9']);
    expect(r.items[0]).toMatchObject({ id: 'chat-1', title: 'Trip', updatedAt: '2026-03-01T00:00:00.000Z' });
  });

  it('use the copy when the original is gone: it keeps the fork place with its plain name and original id', () => {
    const items = [chatItem(FORK_ID, `Trip${CONFLICT_SUFFIX}`)];
    const r = resolveConflictItems(items, 'chat', { forkId: FORK_ID, choice: 'fork', now });
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ id: 'chat-1', title: 'Trip' });
  });

  it('keep both: the copy gets a plain name and its own id, or a numbered copy name when that is taken', () => {
    const r = resolveConflictItems(makeList(), 'chat', { forkId: FORK_ID, choice: 'both', now });
    expect(r.items.map((x) => x.title)).toEqual(['Trip', 'Trip (copy)', 'Other']);
    expect(r.items[0].id).toBe('chat-1');
    expect(r.items[1].id).not.toBe(FORK_ID);
    expect(findItemConflicts(r.items, 'chat')).toEqual([]);
    const taken = [chatItem('chat-1', 'Trip'), chatItem(FORK_ID, `Trip${CONFLICT_SUFFIX}`), chatItem('chat-10', 'Trip (copy)')];
    const again = resolveConflictItems(taken, 'chat', { forkId: FORK_ID, choice: 'both', now });
    expect(again.items.map((x) => x.title)).toEqual(['Trip', 'Trip (copy 2)', 'Trip (copy)']);
  });

  it('never replaces a protected original and ignores an unknown copy', () => {
    const items = [chatItem('chat-1', 'Trip', { pinVerifier: 'v', protectedBlob: 'sealed' }), chatItem(FORK_ID, `Trip${CONFLICT_SUFFIX}`)];
    const r = resolveConflictItems(items, 'chat', { forkId: FORK_ID, choice: 'fork', now });
    expect(r).toEqual({ items, changed: false });
    const untouched = makeList();
    expect(resolveConflictItems(untouched, 'chat', { forkId: 'nope', choice: 'original', now })).toEqual({ items: untouched, changed: false });
  });
});

describe('store names and live store resolution', () => {
  it('gives every known store a plain name and cleans up an unknown key', () => {
    expect(storeName('atlas-journal')).toBe('Journal');
    expect(storeName('atlas-trips')).toBe('Trips');
    expect(storeName('local-llm-app-storage')).toBe('App settings');
    expect(storeName('atlas-some-new-thing')).toBe('Some new thing');
  });

  it('resolves a forked chat, project and agent in the live stores', () => {
    useChatStore.setState({ conversations: [chatItem('chat-1', 'Trip') as never, chatItem(FORK_ID, `Trip${CONFLICT_SUFFIX}`) as never] });
    useProjectStore.setState({ projects: [namedItem('p1', 'Home') as never, namedItem('p1-peer-0123456789ab', `Home${CONFLICT_SUFFIX}`) as never] });
    useAgentStore.setState({ agents: [namedItem('a1', 'Coder') as never, namedItem('a1-peer-0123456789ab', `Coder${CONFLICT_SUFFIX}`) as never] });

    expect(listItemConflicts().map((c) => c.kind).sort()).toEqual(['agent', 'chat', 'project']);

    expect(resolveItemConflict('chat', FORK_ID, { choice: 'original' })).toBe(true);
    expect(useChatStore.getState().conversations.map((c) => c.id)).toEqual(['chat-1']);
    expect(resolveItemConflict('project', 'p1-peer-0123456789ab', { choice: 'fork', now: Date.parse('2026-03-01T00:00:00.000Z') })).toBe(true);
    expect(useProjectStore.getState().projects.map((p) => `${p.id}:${p.name}`)).toEqual(['p1:Home']);
    expect(resolveItemConflict('agent', 'a1-peer-0123456789ab', { choice: 'both' })).toBe(true);
    expect(useAgentStore.getState().agents.map((a) => a.name)).toEqual(['Coder', 'Coder (copy)']);
    expect(useAgentStore.getState().agents[1].id).not.toMatch(/-peer-/);
    expect(listItemConflicts()).toEqual([]);
  });

  it('settles every forked conflict at once with one choice', () => {
    useChatStore.setState({ conversations: [chatItem('c1', 'Trip') as never, chatItem(FORK_ID, `Trip${CONFLICT_SUFFIX}`) as never] });
    useProjectStore.setState({ projects: [namedItem('p1', 'Home') as never, namedItem('p1-peer-0123456789ab', `Home${CONFLICT_SUFFIX}`) as never] });
    useAgentStore.setState({ agents: [namedItem('a1', 'Coder') as never, namedItem('a1-peer-0123456789ab', `Coder${CONFLICT_SUFFIX}`) as never] });
    expect(resolveAllItemConflicts('both', { now: Date.parse('2026-03-01T00:00:00.000Z') })).toBe(3);
    expect(listItemConflicts()).toEqual([]);
    expect(useChatStore.getState().conversations.map((c) => c.title).sort()).toEqual(['Trip', 'Trip (copy)']);
    expect(resolveAllItemConflicts('original')).toBe(0);
  });
});

describe('kept copies of replaced stores', () => {
  beforeEach(() => AsyncStorage.clear());

  it('lists them with plain names, puts one back, and dismisses one', async () => {
    const mine = JSON.stringify({ state: { entries: [{ day: '2026-01-01', text: 'mine' }] } });
    const theirs = JSON.stringify({ state: { entries: [{ day: '2026-01-01', text: 'theirs' }] } });
    const now = Date.now();
    await keepConflictCopy('atlas-journal', mine, now - 2000);
    await AsyncStorage.setItem('atlas-journal', theirs);
    await keepConflictCopy('atlas-trips', JSON.stringify({ state: { trips: [] } }), now - 1000);
    const conflicts = await listStoreConflicts();
    expect(conflicts.map((c) => c.name).sort()).toEqual(['Journal', 'Trips']);

    const journal = conflicts.find((c) => c.key === 'atlas-journal')!;
    expect(await restoreStoreConflict(journal.id)).toBe(true);
    expect(JSON.parse((await AsyncStorage.getItem('atlas-journal'))!).state.entries[0].text).toBe('mine');
    // The copy that was replaced in turn is kept, so the choice can be switched back.
    expect((await listConflictCopies()).some((c) => c.key === 'atlas-journal' && c.value === theirs)).toBe(true);

    const before = await listStoreConflicts();
    const trip = before.find((c) => c.key === 'atlas-trips')!;
    expect(await dismissStoreConflict(trip.id)).toBe(true);
    expect((await listStoreConflicts()).some((c) => c.key === 'atlas-trips')).toBe(false);
  });

  it('puts all replaced stores back, or dismisses all of them', async () => {
    await AsyncStorage.clear();
    const now = Date.now();
    await keepConflictCopy('atlas-journal', JSON.stringify({ state: { mine: true } }), now - 2000);
    await keepConflictCopy('atlas-trips', JSON.stringify({ state: { mine: true } }), now - 1000);
    await AsyncStorage.setItem('atlas-journal', JSON.stringify({ state: { theirs: true } }));
    await AsyncStorage.setItem('atlas-trips', JSON.stringify({ state: { theirs: true } }));
    expect(await restoreAllStoreConflicts()).toBe(2);
    expect(JSON.parse((await AsyncStorage.getItem('atlas-journal'))!).state.mine).toBe(true);
    expect(JSON.parse((await AsyncStorage.getItem('atlas-trips'))!).state.mine).toBe(true);
    // Restoring puts the replaced versions back as new conflict copies.
    expect(await listStoreConflicts()).toHaveLength(2);
    expect(await dismissAllStoreConflicts()).toBeGreaterThanOrEqual(1);
    expect(await listStoreConflicts()).toEqual([]);
  });
});
