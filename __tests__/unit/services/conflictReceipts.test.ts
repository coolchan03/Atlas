/**
 * Resolution receipts, confirmation rules and recorded conflict choices. Receipts are persisted on this device,
 * capped, validated and shown in the Sync conflicts section. Recorded wrappers save a receipt only when the stores
 * or kept store copies actually changed.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  MAX_RESOLUTION_RECEIPTS,
  clearResolutionReceipts,
  listResolutionReceipts,
  parseResolutionReceipts,
  recordResolutionReceipt,
  resolutionSummary,
  type ResolutionReceipt,
} from '../../../src/services/nearbySync/conflictReceipts';
import { confirmationFor, requiresConfirmation } from '../../../src/services/nearbySync/conflictConfirmation';
import {
  dismissAllStoreConflictsRecorded,
  dismissStoreConflictRecorded,
  listItemConflicts,
  listStoreConflicts,
  resolveAllItemConflictsRecorded,
  resolveItemConflictRecorded,
  restoreAllStoreConflictsRecorded,
  restoreStoreConflictRecorded,
} from '../../../src/services/nearbySync/conflicts';
import { keepConflictCopy, listConflictCopies } from '../../../src/services/nearbySync/conflictCopies';
import { readResolutionLedger } from '../../../src/services/nearbySync/conflictResolutions';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useAgentStore } from '../../../src/stores/agentStore';

const KEY = 'atlas-sync-resolution-receipts';
const T = Date.parse('2026-03-01T12:00:00.000Z');
const AT = '2026-01-01T00:00:00.000Z';
const chatItem = (id: string, title: string, extra: Record<string, unknown> = {}) => ({ id, title, updatedAt: AT, ...extra });
const namedItem = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, updatedAt: AT, ...extra });

const validReceipt = (n: number): ResolutionReceipt => ({
  id: `chat:c${n}@${n}`, kind: 'chat', targetId: `c${n}`, label: `Trip ${n}`, choice: 'both',
  resolvedAt: n, count: 1, summary: `Kept both versions of "Trip ${n}".`,
});

describe('resolution receipts', () => {
  beforeEach(async () => { await AsyncStorage.clear(); });

  it('writes one plain sentence for each choice and bulk count', () => {
    expect(resolutionSummary({ kind: 'chat', choice: 'original', label: 'Trip' })).toBe('Kept the original "Trip".');
    expect(resolutionSummary({ kind: 'project', choice: 'fork', label: 'Home' })).toBe('Used the other device\'s copy of "Home".');
    expect(resolutionSummary({ kind: 'agent', choice: 'both', label: 'Coder' })).toBe('Kept both versions of "Coder".');
    expect(resolutionSummary({ kind: 'store', choice: 'restore', label: 'Journal' })).toBe('Put back the earlier version of Journal.');
    expect(resolutionSummary({ kind: 'store', choice: 'dismiss', label: 'Trips' })).toBe('Dismissed the replaced copy of Trips.');
    expect(resolutionSummary({ kind: 'multiple', choice: 'original', label: 'sync conflicts', count: 3 })).toBe('Kept the originals for 3 conflicts.');
    expect(resolutionSummary({ kind: 'multiple', choice: 'fork', label: 'sync conflicts', count: 2 })).toBe('Used the other device\'s copies for 2 conflicts.');
    expect(resolutionSummary({ kind: 'store', choice: 'restore', label: 'replaced stores', count: 2 })).toBe('Put back earlier versions of 2 replaced stores.');
    expect(resolutionSummary({ kind: 'store', choice: 'dismiss', label: 'replaced stores', count: 4 })).toBe('Dismissed 4 replaced store copies.');
  });

  it('drops damaged entries, sorts newest first and caps the saved history', () => {
    expect(parseResolutionReceipts(null)).toEqual([]);
    expect(parseResolutionReceipts('not json')).toEqual([]);
    expect(parseResolutionReceipts('{"id":"one"}')).toEqual([]);
    const many = Array.from({ length: MAX_RESOLUTION_RECEIPTS + 5 }, (_, i) => validReceipt(i + 1));
    const damaged = [
      { ...validReceipt(900), choice: 'unknown' },
      { ...validReceipt(901), resolvedAt: -1 },
      { ...validReceipt(902), count: 0 },
      { ...validReceipt(903), summary: '' },
      { ...validReceipt(904), label: 42 },
      null,
    ];
    const parsed = parseResolutionReceipts(JSON.stringify([...many, ...damaged]));
    expect(parsed).toHaveLength(MAX_RESOLUTION_RECEIPTS);
    expect(parsed[0].resolvedAt).toBe(MAX_RESOLUTION_RECEIPTS + 5);
    expect(parsed[parsed.length - 1].resolvedAt).toBe(6);
    expect(parsed.some((r) => r.targetId === 'c900')).toBe(false);
  });

  it('persists receipts, keeps duplicate timestamps distinct, and survives damaged storage', async () => {
    await AsyncStorage.setItem(KEY, 'broken json');
    expect(await listResolutionReceipts()).toEqual([]);
    const first = await recordResolutionReceipt({ kind: 'chat', targetId: 'c1', label: 'Trip', choice: 'original', now: T });
    const second = await recordResolutionReceipt({ kind: 'chat', targetId: 'c1', label: 'Trip', choice: 'fork', now: T });
    const newer = await recordResolutionReceipt({ kind: 'multiple', targetId: 'item-conflicts', label: 'sync conflicts', choice: 'both', count: 3, now: T + 1000 });
    expect(first.id).not.toBe(second.id);
    const saved = await listResolutionReceipts();
    expect(saved.map((r) => r.id)).toEqual([newer.id, second.id, first.id]);
    expect(saved[0]).toMatchObject({ kind: 'multiple', count: 3, summary: 'Kept both versions for 3 conflicts.' });
    expect(saved[1].summary).toBe('Used the other device\'s copy of "Trip".');
    await clearResolutionReceipts();
    expect(await listResolutionReceipts()).toEqual([]);
  });

  it('caps the saved list at the newest 50 receipts', async () => {
    for (let i = 1; i <= MAX_RESOLUTION_RECEIPTS + 4; i += 1) {
      await recordResolutionReceipt({ kind: 'project', targetId: `p${i}`, label: `Home ${i}`, choice: 'both', now: T + i });
    }
    const saved = await listResolutionReceipts();
    expect(saved).toHaveLength(MAX_RESOLUTION_RECEIPTS);
    expect(saved[0].targetId).toBe(`p${MAX_RESOLUTION_RECEIPTS + 4}`);
    expect(saved[saved.length - 1].targetId).toBe('p5');
  });
});

describe('confirmation rules and copy', () => {
  it('always asks for bulk choices and for single choices that remove, replace or put back', () => {
    for (const action of ['original', 'fork', 'both', 'restore', 'dismiss'] as const) {
      expect(requiresConfirmation('bulk', action)).toBe(true);
    }
    expect(requiresConfirmation('single', 'original')).toBe(true);
    expect(requiresConfirmation('single', 'fork')).toBe(true);
    expect(requiresConfirmation('single', 'dismiss')).toBe(true);
    expect(requiresConfirmation('single', 'restore')).toBe(true);
    expect(requiresConfirmation('single', 'both')).toBe(false);
  });

  it('uses plain English that says what is removed or kept', () => {
    expect(confirmationFor({ scope: 'single', action: 'original', label: 'Trip' })).toMatchObject({
      title: 'Keep the original?', confirmText: 'Keep original', destructive: true,
    });
    expect(confirmationFor({ scope: 'single', action: 'fork', label: 'Home', hasOriginal: false })).toMatchObject({
      title: 'Keep the copy?', confirmText: 'Keep copy',
    });
    expect(confirmationFor({ scope: 'single', action: 'fork', label: 'Home' }).message).toContain('replaces the original "Home"');
    expect(confirmationFor({ scope: 'single', action: 'dismiss', label: 'Journal' }).message).toContain('kept copy of Journal is removed');
    expect(confirmationFor({ scope: 'bulk', action: 'both' })).toMatchObject({ title: 'Keep both for all?', destructive: false });
    expect(confirmationFor({ scope: 'bulk', action: 'dismiss' })).toMatchObject({ title: 'Dismiss all replaced versions?', destructive: true });
  });
});

describe('recorded conflict choices', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useChatStore.setState({ conversations: [] });
    useProjectStore.setState({ projects: [] });
    useAgentStore.setState({ agents: [] });
  });

  it('records one item choice only when the store changed', async () => {
    const forkId = 'chat-1-peer-abcdef012345';
    useChatStore.setState({ conversations: [chatItem('chat-1', 'Trip') as never, chatItem(forkId, 'Trip (sync conflict)') as never] });
    const first = await resolveItemConflictRecorded('chat', forkId, { choice: 'original', now: T });
    expect(first.changed).toBe(true);
    expect(first.receipt).toMatchObject({ kind: 'chat', targetId: forkId, label: 'Trip', choice: 'original', resolvedAt: T });
    expect(useChatStore.getState().conversations.map((c) => c.id)).toEqual(['chat-1']);
    expect((await readResolutionLedger()).conversations['chat-1']).toBe(T);
    const again = await resolveItemConflictRecorded('chat', forkId, { choice: 'original', now: T + 1 });
    expect(again).toEqual({ changed: false });
    expect(await listResolutionReceipts()).toHaveLength(1);
  });

  it('records one bulk receipt with the number of settled conflicts', async () => {
    useProjectStore.setState({ projects: [namedItem('p1', 'Home') as never, namedItem('p1-peer-0123456789ab', 'Home (sync conflict)') as never] });
    useAgentStore.setState({ agents: [namedItem('a1', 'Coder') as never, namedItem('a1-peer-0123456789ab', 'Coder (sync conflict)') as never] });
    expect(listItemConflicts()).toHaveLength(2);
    const result = await resolveAllItemConflictsRecorded('both', { now: T });
    expect(result.changed).toBe(2);
    expect(result.receipt).toMatchObject({ kind: 'multiple', choice: 'both', count: 2, summary: 'Kept both versions for 2 conflicts.' });
    expect(listItemConflicts()).toEqual([]);
    const ledger = await readResolutionLedger();
    expect(ledger.projects['p1']).toBe(T);
    expect(ledger.agents['a1']).toBe(T);
    const saved = await listResolutionReceipts();
    expect(saved).toHaveLength(1);
    expect(saved[0].count).toBe(2);
  });

  it('records store restore and dismiss choices, single and bulk', async () => {
    const mine = JSON.stringify({ state: { mine: true } });
    const theirs = JSON.stringify({ state: { theirs: true } });
    const now = Date.now();
    await keepConflictCopy('atlas-journal', mine, now - 2000);
    await AsyncStorage.setItem('atlas-journal', theirs);
    await keepConflictCopy('atlas-trips', JSON.stringify({ state: { trips: 'mine' } }), now - 1000);
    await AsyncStorage.setItem('atlas-trips', JSON.stringify({ state: { trips: 'theirs' } }));

    const journal = (await listStoreConflicts()).find((c) => c.key === 'atlas-journal')!;
    const restored = await restoreStoreConflictRecorded(journal.id);
    expect(restored.changed).toBe(true);
    expect(restored.receipt).toMatchObject({ kind: 'store', label: 'Journal', choice: 'restore', count: 1 });
    expect(JSON.parse((await AsyncStorage.getItem('atlas-journal'))!).state.mine).toBe(true);
    // The version that was replaced is kept in turn, so the choice can be switched back.
    expect((await listConflictCopies()).some((c) => c.key === 'atlas-journal' && c.value === theirs)).toBe(true);

    const trips = (await listStoreConflicts()).find((c) => c.key === 'atlas-trips')!;
    const dismissed = await dismissStoreConflictRecorded(trips.id);
    expect(dismissed.changed).toBe(true);
    expect(dismissed.receipt).toMatchObject({ kind: 'store', label: 'Trips', choice: 'dismiss' });
    expect((await listStoreConflicts()).some((c) => c.key === 'atlas-trips')).toBe(false);
    expect((await dismissStoreConflictRecorded('missing@1')).changed).toBe(false);

    const all = await restoreAllStoreConflictsRecorded();
    expect(all.changed).toBe(1);
    expect(all.receipt).toMatchObject({ kind: 'store', choice: 'restore', count: all.changed });
    const dropped = await dismissAllStoreConflictsRecorded();
    expect(dropped.changed).toBe(1);
    expect(dropped.receipt).toMatchObject({ kind: 'store', choice: 'dismiss', count: dropped.changed });
    expect((await dismissAllStoreConflictsRecorded()).changed).toBe(0);
    expect(await listStoreConflicts()).toEqual([]);

    const receipts = await listResolutionReceipts();
    expect(receipts.length).toBeGreaterThanOrEqual(4);
    expect(receipts.some((r) => r.summary === 'Dismissed the replaced copy of Trips.')).toBe(true);
  });
});
