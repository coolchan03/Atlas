/**
 * The file workspace (addendum part 5): files open and are edited directly without any chat, the spreadsheet edits cells and
 * works out formulas, the document toolbar formats the selection, every presentation of an open file shares one state,
 * unsaved edits survive leaving and coming back, and asking AI sends only the selection.
 */
const mockGo = jest.fn();
let mockParams: Record<string, unknown> | undefined;
jest.mock('../../src/shell/destinations', () => ({ go: (...a: unknown[]) => mockGo(...a), goTab: jest.fn(), openEmergency: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true }),
  useRoute: () => ({ params: mockParams }),
}));
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { ArtifactsScreen, useLibraryView } from '../../src/screens/ArtifactsScreen';
import { useArtifacts } from '../../src/artifacts/store';
import { useWidgetInstances } from '../../src/widgets/host/instances';
import { WidgetFrame } from '../../src/widgets/host/WidgetFrame';
import { openArtifact, openNewFile } from '../../src/artifacts/editorSession';
import { useChatStore } from '../../src/stores/chatStore';
import { useProjectStore } from '../../src/stores/projectStore';
import '../../src/artifacts/editors/register';

const art = (id: string, title: string, format: 'csv' | 'markdown' | 'code', text: string, folder?: string) =>
  ({ id, title, format, folder, revisions: [{ id: `${id}-r1`, text, createdAt: 1 }] });

beforeEach(() => {
  mockGo.mockClear();
  mockParams = undefined;
  useLibraryView.setState({ openId: undefined });
  useWidgetInstances.setState({ instances: {}, favorites: [], recent: [] });
  useProjectStore.setState({ projects: [] } as never);
  useChatStore.setState({ conversations: [] } as never);
  useArtifacts.setState({ artifacts: [
    art('sheet-1', 'Budget', 'csv', 'Item,Cost,Qty,Total\nRent,1200,1,=B2*C2\nFood,50,4,=B3*C3\n,,,=SUM(D2:D3)'),
    art('doc-1', 'Letter to landlord', 'markdown', 'About the boiler repair', 'Home'),
  ] });
});

it('edits spreadsheet cells directly and works out the formulas', () => {
  mockParams = { artifactId: 'sheet-1' };
  const s = render(<ArtifactsScreen />);
  expect(within(s.getByTestId('sheet-cell-D4')).getByText('1400')).toBeTruthy();
  fireEvent.press(s.getByTestId('sheet-cell-B3'));
  expect(s.getByTestId('sheet-formula').props.value).toBe('50');
  fireEvent.press(s.getByTestId('sheet-cell-B3'));
  fireEvent.changeText(s.getByTestId('sheet-input-B3'), '60');
  fireEvent(s.getByTestId('sheet-input-B3'), 'submitEditing');
  expect(within(s.getByTestId('sheet-cell-D4')).getByText('1440')).toBeTruthy();
  fireEvent.press(s.getByTestId('sheet-col-D'));
  expect(s.getByTestId('sheet-status').props.children).toContain('sum 2880');
  fireEvent.press(s.getByTestId('artifact-save'));
  const saved = useArtifacts.getState().artifacts.find((a) => a.id === 'sheet-1')!;
  expect(saved.revisions).toHaveLength(2);
  expect(saved.revisions[1].text).toContain('Food,60,4,=B3*C3');
});

it('shows a plain sentence for a formula it cannot work out', () => {
  mockParams = { artifactId: 'sheet-1' };
  const s = render(<ArtifactsScreen />);
  fireEvent.press(s.getByTestId('sheet-cell-A5'));
  fireEvent.changeText(s.getByTestId('sheet-formula'), '=SUM(');
  expect(within(s.getByTestId('sheet-cell-A5')).getByText('#ERROR')).toBeTruthy();
  expect(s.getByTestId('sheet-error')).toBeTruthy();
});

it('formats the selected words in a document and previews it', () => {
  mockParams = { artifactId: 'doc-1' };
  const s = render(<ArtifactsScreen />);
  const input = s.getByTestId('artifact-text');
  fireEvent(input, 'selectionChange', { nativeEvent: { selection: { start: 10, end: 16 } } });
  fireEvent.press(s.getByTestId('doc-bold'));
  expect(s.getByTestId('artifact-text').props.value).toBe('About the **boiler** repair');
  expect(s.getByTestId('editor-saved-state').props.children).toBe('Unsaved changes');
  fireEvent.press(s.getByTestId('doc-mode-preview'));
  expect(s.getByTestId('document-preview')).toBeTruthy();
});

it('asks AI only about the selection, never the whole file', () => {
  mockParams = { artifactId: 'doc-1' };
  const s = render(<ArtifactsScreen />);
  fireEvent(s.getByTestId('artifact-text'), 'selectionChange', { nativeEvent: { selection: { start: 10, end: 16 } } });
  fireEvent.press(s.getByTestId('editor-ask'));
  const [screen, params] = mockGo.mock.calls[0];
  expect(screen).toBe('Chat');
  expect(params.starter).toContain('boiler');
  expect(params.starter).not.toContain('repair');
});

it('shares one state between the inline card and the workspace tab of the same file', () => {
  const id = openArtifact('doc-1');
  const s = render(<>
    <WidgetFrame instanceId={id} presentation="inline" />
    <WidgetFrame instanceId={id} presentation="workspace" />
  </>);
  const [inline, tab] = s.getAllByTestId('artifact-text');
  fireEvent.changeText(tab, 'New words');
  expect(s.getAllByTestId('artifact-text')[0].props.value).toBe('New words');
  expect(inline).toBeTruthy();
  expect(useWidgetInstances.getState().instances[id].dirty).toBe(true);
});

it('keeps unsaved edits when the file is closed from view and opened again, without a second copy', () => {
  const id = openArtifact('doc-1');
  act(() => { useWidgetInstances.getState().setState(id, { ...(useWidgetInstances.getState().instances[id].state as object), text: 'Draft in progress' }, true); });
  expect(openArtifact('doc-1')).toBe(id);
  expect(Object.keys(useWidgetInstances.getState().instances)).toHaveLength(1);
  mockParams = { artifactId: 'doc-1' };
  const s = render(<ArtifactsScreen />);
  expect(s.getByTestId('artifact-text').props.value).toBe('Draft in progress');
});

it('searches contents, makes a new spreadsheet, renames and files it in a folder', () => {
  const s = render(<ArtifactsScreen />);
  fireEvent.changeText(s.getByTestId('library-search'), 'boiler');
  expect(s.getByTestId('library-item-doc-1')).toBeTruthy();
  expect(s.queryByTestId('library-item-sheet-1')).toBeNull();
  fireEvent.changeText(s.getByTestId('library-search'), '');

  fireEvent.press(s.getByTestId('artifact-new'));
  fireEvent.press(s.getByTestId('menu-new-sheet'));
  fireEvent.changeText(s.getByTestId('artifact-title'), 'Mileage');
  fireEvent.press(s.getByTestId('sheet-cell-A1'));
  fireEvent.changeText(s.getByTestId('sheet-formula'), '42');
  fireEvent.press(s.getByTestId('artifact-save'));
  const made = useArtifacts.getState().artifacts.find((a) => a.title === 'Mileage')!;
  expect(made.format).toBe('csv');
  expect(made.revisions[0].text).toBe('42');

  fireEvent.press(s.getByTestId('artifacts-back-to-list'));
  fireEvent.press(s.getByTestId(`library-more-${made.id}`));
  fireEvent.press(s.getByTestId('menu-rename'));
  fireEvent.changeText(s.getByTestId('prompt-input'), 'Mileage 2027');
  fireEvent.press(s.getByTestId('prompt-confirm'));
  fireEvent.press(s.getByTestId(`library-more-${made.id}`));
  fireEvent.press(s.getByTestId('menu-move'));
  fireEvent.changeText(s.getByTestId('prompt-input'), 'Car');
  fireEvent.press(s.getByTestId('prompt-confirm'));
  const after = useArtifacts.getState().artifacts.find((a) => a.id === made.id)!;
  expect(after).toMatchObject({ title: 'Mileage 2027', folder: 'Car' });
  expect(after.revisions).toHaveLength(1);
  fireEvent.press(s.getByTestId('library-folder-Car'));
  expect(s.getByTestId(`library-item-${made.id}`)).toBeTruthy();
  expect(s.queryByTestId('library-item-doc-1')).toBeNull();
});

it('finds and replaces in the code editor and reports the line and column', () => {
  useArtifacts.setState({ artifacts: [art('code-1', 'cart.ts', 'code', 'const total = 1;\nconst tax = total * 0.2;')] });
  const id = openArtifact('code-1');
  const s = render(<WidgetFrame instanceId={id} presentation="standalone" />);
  fireEvent.press(s.getByTestId('code-find-toggle'));
  fireEvent.changeText(s.getByTestId('code-find-query'), 'total');
  expect(s.getByTestId('code-find-count').props.children).toBe('1 of 2');
  fireEvent.changeText(s.getByTestId('code-replace-text'), 'sum');
  fireEvent.press(s.getByTestId('code-replace-all'));
  expect(s.getByTestId('artifact-text').props.value).toBe('const sum = 1;\nconst tax = sum * 0.2;');
  fireEvent(s.getByTestId('artifact-text'), 'selectionChange', { nativeEvent: { selection: { start: 20, end: 20 } } });
  expect(s.getByTestId('code-status').props.children).toContain('Line 2, column 6');
});

it('asks before deleting a file that is open with unsaved edits', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const id = openNewFile('document', { title: 'x' });
  expect(useWidgetInstances.getState().instances[id]).toBeTruthy();
  const docId = openArtifact('doc-1');
  act(() => { useWidgetInstances.getState().setState(docId, { ...(useWidgetInstances.getState().instances[docId].state as object), text: 'changed' }, true); });
  const s = render(<ArtifactsScreen />);
  fireEvent.press(s.getByTestId('library-more-doc-1'));
  fireEvent.press(s.getByTestId('menu-delete'));
  expect(alert.mock.calls[0][0]).toBe('Unsaved changes');
  expect(useArtifacts.getState().artifacts.some((a) => a.id === 'doc-1')).toBe(true);
  alert.mockRestore();
});

it('puts the list and the open file side by side on a wide window, and keeps the file across a resize', () => {
  mockParams = { artifactId: 'doc-1' };
  const s = render(<ArtifactsScreen />);
  const root = s.UNSAFE_root.findAll((n) => typeof n.props.onLayout === 'function')[0];
  act(() => { root.props.onLayout({ nativeEvent: { layout: { width: 1280, height: 800 } } }); });
  expect(s.getByTestId('library-item-doc-1')).toBeTruthy();
  expect(s.getByTestId('artifact-text')).toBeTruthy();
  fireEvent.changeText(s.getByTestId('artifact-text'), 'Typed on the wide window');
  act(() => { root.props.onLayout({ nativeEvent: { layout: { width: 400, height: 800 } } }); });
  expect(s.queryByTestId('library-item-doc-1')).toBeNull();
  expect(s.getByTestId('artifact-text').props.value).toBe('Typed on the wide window');
});
