/** Live artifact editor: edit, add, undo/redo, preview, safe HTML export and local save. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { LiveArtifactEditor } from '../../../src/components/deliverables/LiveArtifactEditor';
import { createArtifact, createArtifactStorage } from '../../../src/deliverables/artifacts';

const NOW = 1_700_000_000_000;
function memoryStorage() {
  const data: Record<string, string> = {};
  const kv = { getItem: async (key: string) => (key in data ? data[key] : null), setItem: async (key: string, value: string) => { data[key] = value; } };
  return { data, storage: createArtifactStorage(kv) };
}

it('edits a doc, supports add/undo/redo, safe preview, export and save', async () => {
  const doc = createArtifact('doc', 'Notes', { now: NOW, id: 'doc-1' });
  const { data, storage } = memoryStorage();
  const exported: string[] = [];
  const view = render(<LiveArtifactEditor initialArtifact={doc} storage={storage} onExport={(html) => exported.push(html)} />);
  fireEvent.changeText(view.getByTestId('artifact-title'), 'Field notes');
  expect(view.getByTestId('artifact-title').props.value).toBe('Field notes');
  fireEvent.changeText(view.getByTestId('artifact-block-0'), '<script>alert(1)</script> safe text');
  fireEvent.press(view.getByTestId('artifact-add-block'));
  expect(view.getByTestId('artifact-block-1')).toBeTruthy();
  expect(view.getByTestId('artifact-undo').props.accessibilityState.disabled).toBe(false);
  fireEvent.press(view.getByTestId('artifact-undo'));
  expect(view.queryByTestId('artifact-block-1')).toBeNull();
  expect(view.getByTestId('artifact-redo').props.accessibilityState.disabled).toBe(false);
  fireEvent.press(view.getByTestId('artifact-redo'));
  expect(view.getByTestId('artifact-block-1')).toBeTruthy();
  fireEvent.changeText(view.getByTestId('artifact-block-1'), 'Second block');
  fireEvent.press(view.getByTestId('artifact-preview-toggle'));
  expect(view.getByTestId('artifact-preview')).toBeTruthy();
  expect(view.getByText('Field notes')).toBeTruthy();
  expect(view.getByText('Second block')).toBeTruthy();
  expect(view.queryByTestId('artifact-block-0')).toBeNull();
  fireEvent.press(view.getByTestId('artifact-export'));
  expect(exported).toHaveLength(1);
  expect(exported[0]).toContain('Field notes');
  expect(exported[0]).toContain('&lt;script&gt;alert(1)&lt;/script&gt; safe text');
  expect(exported[0]).not.toContain('<script>alert(1)</script>');
  expect(exported[0]).toContain("default-src 'none'");
  fireEvent.press(view.getByTestId('artifact-save'));
  await waitFor(() => expect(view.getByTestId('artifact-status')).toHaveTextContent('Saved on this device.'));
  expect(data['atlas-live-artifacts-v1']).toContain('Field notes');
  const saved = await storage.load();
  expect(saved[0].title).toBe('Field notes');
  expect(saved[0].kind).toBe('doc');
});

it('renders and edits sheet, slides and dashboard artifacts', () => {
  const sheet = createArtifact('sheet', 'Grid', { now: NOW, id: 'sheet-1' }) as any;
  const sheetView = render(<LiveArtifactEditor initialArtifact={sheet} storage={memoryStorage().storage} />);
  fireEvent.changeText(sheetView.getByTestId('artifact-cell-0-0'), 'Hello');
  expect(sheetView.getByTestId('artifact-cell-0-0').props.value).toBe('Hello');
  fireEvent.press(sheetView.getByTestId('artifact-add-row'));
  expect(sheetView.getByTestId('artifact-cell-2-0')).toBeTruthy();
  sheetView.unmount();

  const slides = createArtifact('slides', 'Deck', { now: NOW, id: 'slides-1' }) as any;
  const slidesView = render(<LiveArtifactEditor initialArtifact={slides} storage={memoryStorage().storage} />);
  fireEvent.changeText(slidesView.getByTestId('artifact-slide-title-0'), 'Welcome');
  fireEvent.changeText(slidesView.getByTestId('artifact-slide-bullets-0'), 'One\nTwo');
  expect(slidesView.getByTestId('artifact-slide-title-0').props.value).toBe('Welcome');
  expect(slidesView.getByTestId('artifact-slide-bullets-0').props.value).toBe('One\nTwo');
  fireEvent.press(slidesView.getByTestId('artifact-add-slide'));
  expect(slidesView.getByTestId('artifact-slide-title-1')).toBeTruthy();
  slidesView.unmount();

  const dash = createArtifact('dashboard', 'KPIs', { now: NOW, id: 'dash-1' }) as any;
  const dashView = render(<LiveArtifactEditor initialArtifact={dash} storage={memoryStorage().storage} />);
  fireEvent.changeText(dashView.getByTestId('artifact-metric-label-0'), 'Revenue');
  fireEvent.changeText(dashView.getByTestId('artifact-metric-value-0'), '42');
  fireEvent.changeText(dashView.getByTestId('artifact-metric-unit-0'), '€');
  expect(dashView.getByTestId('artifact-metric-label-0').props.value).toBe('Revenue');
  expect(dashView.getByTestId('artifact-metric-value-0').props.value).toBe('42');
  fireEvent.press(dashView.getByTestId('artifact-add-metric'));
  expect(dashView.getByTestId('artifact-metric-label-1')).toBeTruthy();
});
