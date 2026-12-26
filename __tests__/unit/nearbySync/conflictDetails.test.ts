/**
 * Side-by-side sync conflict details: device labels, text extraction, line diff, clock-skew notes, safe merge rules
 * and store comparison. Pure rules and live-store pair reads are tested on fixtures without a device.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Message } from '../../../src/types';
import { useChatStore } from '../../../src/stores/chatStore';
import { findItemConflicts, CONFLICT_SUFFIX } from '../../../src/services/nearbySync/conflicts';
import { keepConflictCopy } from '../../../src/services/nearbySync/conflictCopies';
import { mergeConversations } from '../../../src/services/nearbySync/merge';
import {
  clockSkewFor, compareItemConflict, compareStoreConflict, conflictChoiceInfo, conflictDeviceLabels,
  conflictText, diffTextLines, mergeConflictRecords,
} from '../../../src/services/nearbySync/conflictDetails';

const T0 = '2026-01-01T00:00:00.000Z';
const NOW = Date.parse('2026-12-26T00:00:00.000Z');

const message = (id: string, content: string, timestamp: number) => ({ id, role: 'user' as const, content, timestamp });
const chat = (title: string, messages: Message[], updatedAt: string) => ({
  id: 'c1', title, modelId: 'm', messages, createdAt: T0, updatedAt,
});
const project = (name: string, description: string, extra: Record<string, unknown> = {}) => ({
  id: 'p1', name, description, systemPrompt: '', createdAt: T0, updatedAt: T0, ...extra,
});

beforeEach(async () => {
  await AsyncStorage.clear();
  useChatStore.setState({ conversations: [] });
});

describe('device labels and choices', () => {
  it('reads which device each kept version came from, for both directions', () => {
    expect(conflictDeviceLabels({ syncConflictOrigin: { side: 'local', device: 'Phone A', otherDevice: 'Phone B' } }))
      .toEqual({ original: 'Phone B', copy: 'Phone A', known: true });
    expect(conflictDeviceLabels({ syncConflictOrigin: { side: 'remote', device: 'Phone B', otherDevice: 'Phone A' } }))
      .toEqual({ original: 'Phone A', copy: 'Phone B', known: true });
    expect(conflictDeviceLabels(undefined)).toEqual({ original: 'Device not recorded', copy: 'Device not recorded', known: false });
    expect(conflictDeviceLabels({ syncConflictOrigin: { side: 'other' } }).known).toBe(false);
  });

  it('maps keep this device and keep the other device to the right stored choice', () => {
    const merged = mergeConversations(
      [chat('Trip', [message('m1', 'base', 1), message('m2', 'local edit', 2)], '2026-01-02T00:00:00.000Z')],
      [chat('Trip', [message('m1', 'base', 1), message('m2', 'remote edit', 2)], '2026-01-03T00:00:00.000Z')],
      { isOpen: () => true, origin: { localDevice: 'Phone A', remoteDevice: 'Phone B', at: NOW } },
    );
    useChatStore.setState({ conversations: merged.items as never });
    const conflict = findItemConflicts(merged.items, 'chat')[0];
    expect(conflict.id).toMatch(/-peer-/);
    const info = conflictChoiceInfo(conflict);
    // Remote won and stays in place; the local copy is the fork, so keeping this device means using the copy.
    expect(info).toMatchObject({ known: true, originalDevice: 'Phone B', copyDevice: 'Phone A', localChoice: 'fork', remoteChoice: 'original' });
  });

  it('says the device is not recorded for older conflicts made before labels were kept', () => {
    useChatStore.setState({ conversations: [
      chat('Trip', [message('m1', 'current', 1)], '2026-01-02T00:00:00.000Z'),
      { ...chat(`Trip${CONFLICT_SUFFIX}`, [message('m1', 'older', 1)], '2026-01-01T00:00:00.000Z'), id: 'c1-peer-abcdef012345' },
    ] as never });
    const conflict = findItemConflicts(useChatStore.getState().conversations, 'chat')[0];
    expect(conflictChoiceInfo(conflict)).toMatchObject({ known: false, originalDevice: 'Device not recorded', copyDevice: 'Device not recorded' });
    expect(conflictChoiceInfo(conflict).localChoice).toBeUndefined();
  });
});

describe('version text, diff and clock notes', () => {
  it('shows a chat transcript and project fields without volatile fields or the conflict suffix', () => {
    const text = conflictText('chat', {
      title: `Trip${CONFLICT_SUFFIX}`, updatedAt: T0, id: 'c1-peer-abcdef012345',
      messages: [{ role: 'user', content: 'hello\nagain' }, { role: 'assistant', content: 'hi' }],
    });
    expect(text).toContain('Title: Trip');
    expect(text).toContain('[user] hello\n  again');
    expect(text).toContain('[assistant] hi');
    expect(text).not.toContain('sync conflict');
    expect(text).not.toContain('updatedAt');
    const fields = conflictText('project', {
      ...project(`Home${CONFLICT_SUFFIX}`, 'Plan the move'), systemPrompt: 'Be brief', pinVerifier: 'secret', syncConflictOrigin: { side: 'local' },
    });
    expect(fields).toContain('Name: Home');
    expect(fields).toContain('description: Plan the move');
    expect(fields).toContain('systemPrompt: Be brief');
    expect(fields).not.toContain('pinVerifier');
    expect(fields).not.toContain('syncConflictOrigin');
    expect(fields).not.toContain('updatedAt');
  });

  it('reports removed, added and unchanged lines in order', () => {
    const lines = diffTextLines(['a', 'b', 'c'], ['a', 'B', 'c', 'd']);
    expect(lines.filter((line) => line.kind === 'removed').map((line) => line.text)).toEqual(['b']);
    expect(lines.filter((line) => line.kind === 'added').map((line) => line.text)).toEqual(['B', 'd']);
    expect(lines.filter((line) => line.kind === 'same').map((line) => line.text)).toEqual(['a', 'c']);
    expect(diffTextLines(['same'], ['same']).map((line) => line.kind)).toEqual(['same']);
  });

  it('flags a clock that is ahead, equal edit times and missing times honestly', () => {
    expect(clockSkewFor([NOW - 1000, NOW - 500], NOW).note).toBe('');
    expect(clockSkewFor([NOW + 10 * 60_000, NOW], NOW).suspect).toBe(true);
    expect(clockSkewFor([NOW + 10 * 60_000, NOW], NOW).note).toMatch(/clock is ahead/);
    expect(clockSkewFor([NOW - 1000, NOW - 1000], NOW).note).toMatch(/same edit time/);
    expect(clockSkewFor([undefined, NOW], NOW).note).toMatch(/no recorded edit time/);
    expect(clockSkewFor(['not a date'], NOW).suspect).toBe(false);
  });
});

describe('safe merge rules', () => {
  it('merges chat versions only when both sides appended different messages, in time order', () => {
    const original = chat('Trip', [message('m1', 'base', 1), message('m3', 'remote later', 300)], '2026-01-03T00:00:00.000Z');
    const copy = { ...chat(`Trip${CONFLICT_SUFFIX}`, [message('m1', 'base', 1), message('m2', 'local earlier', 200)], '2026-01-02T00:00:00.000Z'), syncConflictOrigin: { side: 'local' as const } };
    const outcome = mergeConflictRecords('chat', { original, copy, now: NOW });
    expect(outcome.ok).toBe(true);
    const merged = outcome.merged!;
    expect((merged.messages as Array<{ content: string }>).map((item) => item.content)).toEqual(['base', 'local earlier', 'remote later']);
    expect(merged.title).toBe('Trip');
    expect(merged.updatedAt).toBe(new Date(NOW).toISOString());
    expect(merged.syncConflictOrigin).toBeUndefined();
  });

  it('refuses to merge when both versions changed the same message', () => {
    const original = chat('Trip', [message('m1', 'base', 1), message('m2', 'edited on one phone', 2)], '2026-01-02T00:00:00.000Z');
    const copy = { ...chat(`Trip${CONFLICT_SUFFIX}`, [message('m1', 'base', 1), message('m2', 'edited on the other phone', 2)], '2026-01-03T00:00:00.000Z'), id: 'c1-peer-abcdef012345' };
    const outcome = mergeConflictRecords('chat', { original, copy, now: NOW });
    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toMatch(/changed the same message/);
  });

  it('refuses to merge when the original is gone, and merges matching projects only', () => {
    expect(mergeConflictRecords('chat', { copy: { messages: [] }, now: NOW })).toMatchObject({ ok: false });
    const same = mergeConflictRecords('project', { original: project('Home', 'Same'), copy: project(`Home${CONFLICT_SUFFIX}`, 'Same'), now: NOW });
    expect(same.ok).toBe(true);
    expect(same.merged?.name).toBe('Home');
    const different = mergeConflictRecords('project', { original: project('Home', 'One'), copy: project(`Home${CONFLICT_SUFFIX}`, 'Two'), now: NOW });
    expect(different.ok).toBe(false);
    expect(different.reason).toMatch(/no shared base/);
  });
});

describe('comparison views', () => {
  it('compares a live chat conflict with both texts, device labels, counts and merge validity', () => {
    const merged = mergeConversations(
      [chat('Trip', [message('m1', 'base', 1), message('m2', 'local edit', 2)], '2026-01-02T00:00:00.000Z')],
      [chat('Trip', [message('m1', 'base', 1), message('m2', 'remote edit', 2)], '2026-01-03T00:00:00.000Z')],
      { isOpen: () => true, origin: { localDevice: 'Phone A', remoteDevice: 'Phone B', at: NOW } },
    );
    useChatStore.setState({ conversations: merged.items as never });
    const conflict = findItemConflicts(merged.items, 'chat')[0];
    const view = compareItemConflict(conflict, NOW);
    expect(view).toMatchObject({ affectedType: 'Chat', label: 'Trip', canMerge: false });
    expect(view.original).toMatchObject({ device: 'Phone B', text: expect.stringContaining('remote edit') });
    expect(view.copy).toMatchObject({ device: 'Phone A', text: expect.stringContaining('local edit') });
    expect(view.added).toBeGreaterThan(0);
    expect(view.removed).toBeGreaterThan(0);
    expect(view.diff.some((line) => line.kind === 'added' && line.text.includes('local edit'))).toBe(true);
    expect(view.mergeReason).toMatch(/changed the same message/);
  });

  it('allows merging an append-only chat conflict and notes a future clock', () => {
    useChatStore.setState({ conversations: [
      chat('Trip', [message('m1', 'base', 1), message('m2', 'phone B', 20)], '2030-01-01T00:00:00.000Z'),
      {
        ...chat(`Trip${CONFLICT_SUFFIX}`, [message('m1', 'base', 1), message('m3', 'phone A', 10)], T0),
        id: 'c1-peer-abcdef012345', syncConflictOrigin: { side: 'remote', device: 'Other device', otherDevice: 'This device' },
      },
    ] as never });
    const conflict = findItemConflicts(useChatStore.getState().conversations, 'chat')[0];
    const view = compareItemConflict(conflict, NOW);
    expect(view.canMerge).toBe(true);
    expect(view.clockSkew.suspect).toBe(true);
    expect(view.original?.device).toBe('This device');
    expect(view.copy?.device).toBe('Other device');
  });

  it('compares a kept store copy with the value stored now', async () => {
    await keepConflictCopy('atlas-journal', JSON.stringify({ state: { entries: [{ text: 'mine' }] } }), NOW - 2000);
    await AsyncStorage.setItem('atlas-journal', JSON.stringify({ state: { entries: [{ text: 'theirs' }, { text: 'more' }] } }));
    const view = await compareStoreConflict({ id: `atlas-journal@${NOW - 2000}`, key: 'atlas-journal', name: 'Journal', replacedAt: NOW - 2000 }, NOW);
    expect(view.name).toBe('Journal');
    expect(view.earlierText).toContain('mine');
    expect(view.currentText).toContain('theirs');
    expect(view.added).toBeGreaterThan(0);
    expect(view.removed).toBeGreaterThan(0);
    expect(view.diff.some((line) => line.kind === 'removed' && line.text.includes('mine'))).toBe(true);
    expect(view.clockSkew.suspect).toBe(false);
  });
});
