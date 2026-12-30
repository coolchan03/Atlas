/** A business worked on from two devices keeps both sides' records. The real screen; only storage is faked. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PracticeScreen } from '../../../src/practice/PracticeScreen';
import { usePractice } from '../../../src/practice/practiceStore';
import { useLeads } from '../../../src/leads/leadStore';
import { addDeadline, logTime, newClient } from '../../../src/practice/clients';
import { applyStores, localStores } from '../../../src/services/nearbySync/stores';
import { mergeProjects } from '../../../src/services/nearbySync/merge';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }), useRoute: () => ({ params: {} }) }));

const KEYS = ['atlas-practice', 'atlas-leads'];
const snapshot = async () => Object.fromEntries(Object.entries(await localStores()).filter(([k]) => KEYS.includes(k)));
const lead = (id: string) => ({ id, title: id, url: `https://example.com/${id}`, place: '', source: 'web' }) as never;
/** Stands in for switching devices: the stores as they were saved on that device. */
const become = async (stores: Record<string, { value: string }>) => {
  for (const [key, entry] of Object.entries(stores)) await AsyncStorage.setItem(key, entry.value);
  await usePractice.persist.rehydrate();
  await useLeads.persist.rehydrate();
};

it('keeps clients and leads added on either device, and does not bring back a removed client', async () => {
  const shared = newClient('Shared Bakery');
  const dropped = newClient('Dropped Cafe');
  usePractice.setState({ clients: [shared, dropped], removed: [] });
  useLeads.getState().ingest([lead('first')], { query: 'bakery' });
  const start = await snapshot();

  // Device B: logs time, adds a client, removes one, finds a lead.
  usePractice.getState().put(logTime(shared, { minutes: 45, note: 'on B' }));
  usePractice.getState().add(newClient('Added On B'));
  usePractice.getState().remove(dropped.id);
  useLeads.getState().ingest([lead('from-b')], { query: 'bakery' });
  const fromB = await snapshot();

  // Device A starts from the shared copy and does its own work afterwards, so its stores are the newer ones.
  await become(start);
  usePractice.getState().put(addDeadline(shared, 'Sales tax on A', Date.now() + 5 * 86400000));
  usePractice.getState().add(newClient('Added On A'));
  useLeads.getState().ingest([lead('from-a')], { query: 'bakery' });

  await applyStores(fromB);
  await usePractice.persist.rehydrate();
  await useLeads.persist.rehydrate();

  const screen = render(<PracticeScreen />);
  expect(screen.getAllByText(/Added On A/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/Added On B/).length).toBeGreaterThan(0);
  expect(screen.queryByText(/Dropped Cafe/)).toBeNull();
  fireEvent.press(screen.getByText(/^Shared Bakery/));
  expect(screen.getAllByText(/Sales tax on A/).length).toBeGreaterThan(0);
  expect(screen.getByText(/45 min on B/)).toBeTruthy();
  expect(useLeads.getState().leads().map((l) => l.id).sort()).toEqual(['first', 'from-a', 'from-b']);

  // The same file again changes nothing.
  const before = usePractice.getState().clients;
  await applyStores(fromB);
  await usePractice.persist.rehydrate();
  expect(usePractice.getState().clients).toEqual(before);
});

it('merges a business project\'s records in place instead of duplicating the project', () => {
  const project = (clients: unknown[], updatedAt: string) => ({
    id: 'p1', name: 'Practice', kind: 'business', createdAt: '2026-01-01T00:00:00.000Z', updatedAt,
    practiceWorkspace: { clients, business: '', letterTemplate: '', setupDone: [], idealClient: '' },
  }) as never;
  const result = mergeProjects([project([newClient('Here')], '2026-03-01T00:00:00.000Z')], [project([newClient('There')], '2026-02-01T00:00:00.000Z')]);
  expect(result.items).toHaveLength(1);
  expect(result.items[0].practiceWorkspace!.clients.map((c) => c.name).sort()).toEqual(['Here', 'There']);
});

it('keeps an item made here when a second file from the other device still lacks it', async () => {
  const key = 'atlas-saved-prompts';
  const store = (ids: string[], note: number) => JSON.stringify({ state: { prompts: ids.map((id) => ({ id, updatedAt: 1 })), note } });
  const held = async () => JSON.parse((await AsyncStorage.getItem(key))!).state.prompts.map((p: { id: string }) => p.id).sort();
  await AsyncStorage.setItem(key, store(['made-here'], 0));

  await applyStores({ [key]: { value: store(['theirs'], 1), changedAt: Date.now() + 1000 } });
  await applyStores({ [key]: { value: store(['theirs'], 2), changedAt: Date.now() + 2000 } });

  expect(await held()).toEqual(['made-here', 'theirs']);
});
