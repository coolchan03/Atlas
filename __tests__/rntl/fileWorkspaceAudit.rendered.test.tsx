/**
 * Fixes from the audit of the file workspace: large spreadsheets never lose rows on save, the grid works from the keyboard,
 * code from a private chat stays in that chat, a copy keeps its project, open files are capped, and a save that meets a
 * newer version elsewhere can always finish.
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
import { MAX_OPEN_EDITORS, openArtifact, openNewFile } from '../../src/artifacts/editorSession';
import { openCodeInEditor } from '../../src/components/codeView/saveCode';
import { useChatStore } from '../../src/stores/chatStore';
import { useProjectStore } from '../../src/stores/projectStore';
import '../../src/artifacts/editors/register';
import { runWidgetTool } from '../../src/widgets/host/widgetTool';

const art = (id: string, title: string, format: 'csv' | 'markdown' | 'code', text: string, extra: object = {}) =>
  ({ id, title, format, revisions: [{ id: `${id}-r1`, text, createdAt: 1 }], ...extra });

let listeners: Array<(e: object) => void> = [];
const g = globalThis as unknown as { addEventListener?: unknown; removeEventListener?: unknown };
const press = (key: string, more: object = {}) => act(() => { listeners.forEach((l) => l({ key, preventDefault: jest.fn(), ...more })); });

beforeEach(() => {
  mockParams = undefined;
  listeners = [];
  g.addEventListener = (_t: string, l: (e: object) => void) => { listeners.push(l); };
  g.removeEventListener = (_t: string, l: (e: object) => void) => { listeners = listeners.filter((x) => x !== l); };
  useLibraryView.setState({ openId: undefined });
  useWidgetInstances.setState({ instances: {}, favorites: [], recent: [] });
  useProjectStore.setState({ projects: [] } as never);
  useChatStore.setState({ conversations: [], activeConversationId: null } as never);
  useArtifacts.setState({ artifacts: [
    art('sheet-1', 'Budget', 'csv', 'Item,Cost\nRent,1200\nFood,50'),
    art('doc-1', 'Letter', 'markdown', 'About the boiler'),
  ] });
});
afterEach(() => { delete g.addEventListener; delete g.removeEventListener; jest.restoreAllMocks(); });

it('opens a spreadsheet too large for the grid read only, and edits it as text without losing rows', () => {
  const lines = ['A,B', ...Array.from({ length: 2100 }, (_, i) => `${i},x`)];
  useArtifacts.setState({ artifacts: [art('big', 'Big', 'csv', lines.join('\n'))] });
  mockParams = { artifactId: 'big' };
  const s = render(<ArtifactsScreen />);
  expect(s.getByTestId('sheet-too-big')).toBeTruthy();
  expect(s.getByTestId('sheet-formula').props.editable).toBe(false);
  fireEvent.press(s.getByTestId('sheet-as-text'));
  fireEvent.changeText(s.getByTestId('sheet-text'), `${lines.join('\n')}\n2100,y`);
  fireEvent.press(s.getByTestId('artifact-save'));
  const saved = useArtifacts.getState().artifacts[0].revisions.at(-1)!.text.split('\n');
  expect(saved).toHaveLength(2102);
  expect(saved[2101]).toBe('2100,y');
});

it('moves, edits and cancels in the grid from the keyboard', () => {
  mockParams = { artifactId: 'sheet-1' };
  const s = render(<ArtifactsScreen />);
  fireEvent.press(s.getByTestId('sheet-cell-A2'));
  press('ArrowRight');
  expect(s.getByTestId('sheet-ref').props.children).toBe('B2');
  press('7');
  expect(s.getByTestId('sheet-input-B2').props.value).toBe('7');
  press('Enter');
  expect(within(s.getByTestId('sheet-cell-B2')).getByText('7')).toBeTruthy();
  expect(s.getByTestId('sheet-ref').props.children).toBe('B3');
  press('Enter');
  fireEvent.changeText(s.getByTestId('sheet-input-B3'), '999');
  press('Escape');
  expect(within(s.getByTestId('sheet-cell-B3')).getByText('50')).toBeTruthy();
  press('Tab', { shiftKey: true });
  expect(s.getByTestId('sheet-ref').props.children).toBe('A3');
});

it('refuses to open code from a private chat in the editor, and opens it from an ordinary chat', () => {
  const chat = (id: string, isPrivate: boolean) => ({ id, title: 'c', isPrivate, createdAt: 1, updatedAt: 1, messages: [{ id: `${id}-m`, role: 'assistant', content: 'print(1)', timestamp: 1 }] });
  useChatStore.setState({ conversations: [chat('secret', true), chat('plain', false)], activeConversationId: 'secret' } as never);
  expect(() => openCodeInEditor({ code: 'print(1)', title: 'a.py' })).toThrow('private or protected chat');
  expect(Object.keys(useWidgetInstances.getState().instances)).toHaveLength(0);
  useChatStore.setState({ activeConversationId: 'plain' } as never);
  expect(Object.keys(useWidgetInstances.getState().instances)).toHaveLength(0);
  openCodeInEditor({ code: 'print(1)', title: 'a.py' });
  expect(Object.keys(useWidgetInstances.getState().instances)).toHaveLength(1);
});

it('keeps the project and chat on a duplicate', () => {
  useArtifacts.setState({ artifacts: [art('p1', 'Plan', 'markdown', 'x', { source: { conversationId: 'c1', messageId: 'm1', projectId: 'proj' } })] });
  const id = useArtifacts.getState().duplicate('p1');
  expect(useArtifacts.getState().artifacts.find((a) => a.id === id)!.source).toEqual({ conversationId: 'c1', messageId: 'm1', projectId: 'proj' });
});

it('closes the oldest clean files past the cap, never unsaved ones, and refuses past the size budget', () => {
  useArtifacts.setState({ artifacts: Array.from({ length: 12 }, (_, i) => art(`f${i}`, `F${i}`, 'markdown', `text ${i}`)) });
  const first = openArtifact('f0');
  act(() => { useWidgetInstances.getState().setState(first, { ...(useWidgetInstances.getState().instances[first].state as object), text: 'mine' }, true); });
  for (let i = 1; i < 12; i++) openArtifact(`f${i}`);
  const open = Object.keys(useWidgetInstances.getState().instances);
  expect(open).toHaveLength(MAX_OPEN_EDITORS);
  expect(open).toContain(first);
  const big = 'x'.repeat(400000);
  const a = openNewFile('document', { text: big });
  expect(useWidgetInstances.getState().instances[a].dirty).toBe(true);
  expect(() => openNewFile('document', { text: big })).toThrow('Save or close a file');
});

it('an agent opening an editor goes through the same open-file limit', () => {
  useArtifacts.setState({ artifacts: Array.from({ length: 10 }, (_, i) => art(`g${i}`, `G${i}`, 'markdown', `text ${i}`)) });
  for (let i = 0; i < 10; i++) openArtifact(`g${i}`);
  expect(Object.keys(useWidgetInstances.getState().instances)).toHaveLength(MAX_OPEN_EDITORS);
  runWidgetTool({ action: 'open', widget: 'document-editor', input: 'Notes' });
  expect(Object.keys(useWidgetInstances.getState().instances)).toHaveLength(MAX_OPEN_EDITORS);
});

it('lets a save finish after a newer version was saved elsewhere', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockParams = { artifactId: 'doc-1' };
  const s = render(<ArtifactsScreen />);
  fireEvent.changeText(s.getByTestId('artifact-text'), 'My edit');
  act(() => { useArtifacts.getState().save('doc-1', 'doc-1-r1', { title: 'Letter', text: 'Other edit' }); });
  fireEvent.press(s.getByTestId('artifact-save'));
  expect(alert.mock.calls[0][0]).toBe('A newer version was saved elsewhere');
  const mine = (alert.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>).find((b) => b.text === 'Save mine as newest')!;
  act(() => mine.onPress!());
  const revs = useArtifacts.getState().artifacts.find((a) => a.id === 'doc-1')!.revisions;
  expect(revs.map((r) => r.text)).toEqual(['About the boiler', 'Other edit', 'My edit']);
  expect(s.getByTestId('artifact-text').props.value).toBe('My edit');
});
