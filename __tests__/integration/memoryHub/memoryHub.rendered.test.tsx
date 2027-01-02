/** Memory hub screen: scope filters, search, add/edit/delete and redacted export. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { MemoryHubScreen } from '../../../src/components/memoryHub/MemoryHubScreen';
import { createMemoryEntry } from '../../../src/memoryHub/memoryModel';

const NOW = 1_700_000_000_000;
const entries = () => [
  createMemoryEntry({ text: 'Prefers metric units', scope: 'user', tags: ['units'], now: NOW, id: 'u1' }),
  createMemoryEntry({ text: 'Project uses Friday releases', scope: 'project', scopeId: 'p1', tags: ['dates'], now: NOW + 1, id: 'p1m' }),
  createMemoryEntry({ text: 'Agent keeps answers short', scope: 'agent', scopeId: 'a1', now: NOW + 2, id: 'a1m' }),
];

it('filters by scope, searches, adds, edits and deletes memories', async () => {
  const storageData: Record<string, string> = {};
  const storage = {
    load: async () => entries(),
    save: async (list: unknown[]) => { storageData.saved = JSON.stringify(list); },
  };
  const view = render(<MemoryHubScreen initialEntries={entries()} storage={storage as any} now={NOW + 10} />);
  expect(view.getByTestId('memory-item-u1')).toBeTruthy();
  expect(view.getByTestId('memory-item-p1m')).toBeTruthy();
  expect(view.getByTestId('memory-item-a1m')).toBeTruthy();

  fireEvent.press(view.getByTestId('memory-filter-project'));
  await waitFor(() => expect(view.queryByTestId('memory-item-u1')).toBeNull());
  expect(view.getByTestId('memory-item-p1m')).toBeTruthy();

  fireEvent.press(view.getByTestId('memory-filter-all'));
  fireEvent.changeText(view.getByTestId('memory-search'), 'metric');
  await waitFor(() => expect(view.queryByTestId('memory-item-p1m')).toBeNull());
  expect(view.getByTestId('memory-item-u1')).toBeTruthy();
  fireEvent.changeText(view.getByTestId('memory-search'), '');
  await waitFor(() => expect(view.getByTestId('memory-item-a1m')).toBeTruthy());

  fireEvent.press(view.getByTestId('memory-add'));
  expect(view.getByText('Memory text')).toBeTruthy();
  expect(view.getByText('Tags')).toBeTruthy();
  expect(view.getByText('Source')).toBeTruthy();
  expect(view.getByText('Confidence')).toBeTruthy();
  fireEvent.press(view.getByTestId('memory-scope-project'));
  expect(view.getByText('Scope ID')).toBeTruthy();
  fireEvent.changeText(view.getByTestId('memory-text-input'), 'Release checklist lives in Self-check');
  fireEvent.changeText(view.getByTestId('memory-tags-input'), 'release, process');
  fireEvent.press(view.getByTestId('memory-save'));
  await waitFor(() => expect(view.getByTestId('memory-status')).toHaveTextContent(/project id/));
  fireEvent.changeText(view.getByTestId('memory-scope-id-input'), 'p2');
  fireEvent.press(view.getByTestId('memory-save'));
  await waitFor(() => expect(view.getByTestId('memory-status')).toHaveTextContent('Memory saved.'));
  expect(view.getByText('Release checklist lives in Self-check')).toBeTruthy();
  expect(storageData.saved).toContain('Release checklist lives in Self-check');

  fireEvent.press(view.getByTestId('memory-edit-u1'));
  fireEvent.changeText(view.getByTestId('memory-text-input'), 'Prefers metric units and °C');
  fireEvent.press(view.getByTestId('memory-save'));
  await waitFor(() => expect(view.getByTestId('memory-status')).toHaveTextContent('Memory updated.'));
  expect(view.getByText('Prefers metric units and °C')).toBeTruthy();

  await waitFor(() => expect(view.getByTestId('memory-delete-a1m').props.accessibilityState?.disabled).toBe(false));
  await act(async () => {
    fireEvent.press(view.getByTestId('memory-delete-a1m'));
  });
  await waitFor(() => expect(view.queryByTestId('memory-item-a1m')).toBeNull(), { timeout: 5000 });
  expect(view.getByTestId('memory-status')).toHaveTextContent('Memory deleted.');
});

it('exports redacted JSON and handles empty state and storage load', async () => {
  let exported = '';
  const view = render(<MemoryHubScreen initialEntries={[createMemoryEntry({ text: 'Use token sk-hidden12345678', now: NOW, id: 's1' })]} now={NOW} onExport={(json) => { exported = json; }} />);
  fireEvent.press(view.getByTestId('memory-export'));
  expect(exported).toContain('"version": 1');
  expect(exported).not.toContain('sk-hidden12345678');
  expect(view.getByTestId('memory-status')).toHaveTextContent(/secrets redacted/);
  view.unmount();

  const empty = render(<MemoryHubScreen initialEntries={[]} now={NOW} />);
  expect(empty.getByTestId('memory-empty')).toBeTruthy();
  empty.unmount();

  const loaded = render(<MemoryHubScreen storage={{ load: async () => entries(), save: async () => undefined }} now={NOW + 10} />);
  await waitFor(() => expect(loaded.getByTestId('memory-item-u1')).toBeTruthy());
  expect(loaded.queryByText('Loading memories…')).toBeNull();
});
