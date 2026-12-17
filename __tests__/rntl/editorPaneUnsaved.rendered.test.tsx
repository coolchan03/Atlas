/**
 * The document, spreadsheet and code editors report unsaved work to the pane that shows them, so a side panel asks before
 * closing or replacing one. The reporter here does what the tablet layout's useUnsavedInPane does.
 */
jest.mock('../../src/shell/destinations', () => ({ go: jest.fn(), goTab: jest.fn(), openEmergency: jest.fn() }));
import React, { useEffect } from 'react';
import { Alert } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { useArtifacts } from '../../src/artifacts/store';
import { useWidgetInstances } from '../../src/widgets/host/instances';
import { WidgetFrame } from '../../src/widgets/host/WidgetFrame';
import { openArtifact } from '../../src/artifacts/editorSession';
import { setPaneUnsavedReporter } from '../../src/artifacts/editors/paneUnsaved';
import { confirmDiscard, useUnsaved } from '../../src/shell/unsavedChanges';
import '../../src/artifacts/editors/register';

const PREFIX = 'pane:host-1:beside:';
function usePaneReporter(dirty: boolean, label: string): void {
  const id = PREFIX + label;
  useEffect(() => {
    if (dirty) useUnsaved.getState().markUnsaved(id, label); else useUnsaved.getState().clearUnsaved(id);
  }, [id, dirty, label]);
  useEffect(() => () => useUnsaved.getState().clearUnsaved(id), [id]);
}
const art = (id: string, title: string, format: 'csv' | 'markdown' | 'code', text: string) =>
  ({ id, title, format, revisions: [{ id: `${id}-r1`, text, createdAt: 1 }] });
const closeAsks = () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const proceed = jest.fn();
  confirmDiscard({ filter: (id) => id.startsWith(PREFIX), action: 'Close', proceed });
  const result = { asked: alert.mock.calls.length === 1, closed: proceed.mock.calls.length === 1, message: String(alert.mock.calls[0]?.[1] ?? '') };
  alert.mockRestore();
  return result;
};

beforeAll(() => setPaneUnsavedReporter(usePaneReporter));
afterAll(() => setPaneUnsavedReporter(null));
beforeEach(() => {
  useWidgetInstances.setState({ instances: {}, favorites: [], recent: [] });
  useArtifacts.setState({ artifacts: [art('d', 'Letter', 'markdown', 'Hello'), art('s', 'Budget', 'csv', 'A,B\n1,2'), art('c', 'main.py', 'code', 'print(1)')] });
});

it.each([
  ['document', 'd', 'artifact-text', 'Hello there'],
  ['code file', 'c', 'artifact-text', 'print(2)'],
])('a %s with unsaved edits makes the side panel ask before closing, and not after Save', (_kind, id, field, text) => {
  const s = render(<WidgetFrame instanceId={openArtifact(id)} presentation="workspace" />);
  expect(closeAsks().closed).toBe(true);
  fireEvent.changeText(s.getByTestId(field), text);
  const before = closeAsks();
  expect(before.asked).toBe(true);
  expect(before.closed).toBe(false);
  fireEvent.press(s.getByTestId('artifact-save'));
  expect(closeAsks().closed).toBe(true);
});

it('a spreadsheet with an edited cell makes the side panel ask, and stops once the editor closes', () => {
  const s = render(<WidgetFrame instanceId={openArtifact('s')} presentation="workspace" />);
  fireEvent.press(s.getByTestId('sheet-cell-A2'));
  fireEvent.changeText(s.getByTestId('sheet-formula'), '5');
  const before = closeAsks();
  expect(before.asked).toBe(true);
  expect(before.message).toContain('Budget');
  s.unmount();
  expect(closeAsks().closed).toBe(true);
});
