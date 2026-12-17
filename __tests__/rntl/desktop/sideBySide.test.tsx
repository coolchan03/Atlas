/**
 * Addendum part 4 on Windows: a tool opens without a chat, opens larger as a workspace tab (the same instance), sits beside the
 * main tab, and the assistant opens beside your work with only the text you selected.
 */
import React from 'react';
import { Dimensions, Platform, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import '../../../src/widgets/host/builtin';
import { WideNavLayout, fitSplit } from '../../../src/navigation/WideNavLayout';
import { useWidgetInstances, presentWidget } from '../../../src/widgets/host';
import { useDesktopLayout } from '../../../src/windowsHost/desktopLayout';
import { useShellPrefs } from '../../../src/design/shellPrefs';
import { closeTab, swapBeside, toggleAssistant } from '../../../src/windowsHost/workspaceActions';
import { navigationRef } from '../../../src/utils/navigationRef';
import { useUnsaved } from '../../../src/shell/unsavedChanges';

const originalOS = Platform.OS;
const asWindows = (width = 1600) => {
  Platform.OS = 'web';
  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 900, scale: 1.5, fontScale: 1 });
};
const body = <WideNavLayout enabled><Text>main tab</Text></WideNavLayout>;

beforeEach(() => {
  useShellPrefs.setState({ sidebarCollapsed: false, inspectorOpen: false });
  useDesktopLayout.setState({ tabs: [], activeTabKey: null, split: null, closedTabs: [] });
  useWidgetInstances.setState({ instances: {} } as never);
  useUnsaved.setState({ sources: {} });
});
afterEach(() => {
  Platform.OS = originalOS;
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  delete (globalThis as { getSelection?: unknown }).getSelection;
  jest.restoreAllMocks();
});

it('opens a tool larger as a workspace tab, with the same instance and state, no chat needed', () => {
  asWindows();
  const screen = render(body);
  const id = useWidgetInstances.getState().open('calculator');
  const instance = useWidgetInstances.getState().instances[id];
  const go = jest.fn();
  let where = '';
  act(() => { where = presentWidget(instance, go); });
  expect(where).toBe('workspace');
  expect(go).not.toHaveBeenCalled();
  expect(useDesktopLayout.getState().tabs).toEqual([{ kind: 'widget', id }]);
  expect(screen.getByText('Calculator')).toBeTruthy();
  screen.unmount();
  // Off the desktop the same call opens the tool's own screen.
  expect(presentWidget(instance, go)).toBe('standalone');
  expect(go).toHaveBeenCalledWith('Widget', { instanceId: id });
});

it('shows a tool beside the main tab, works through its own keys, and swaps or closes the pane', () => {
  asWindows();
  jest.spyOn(navigationRef, 'isReady').mockReturnValue(false);
  const id = useWidgetInstances.getState().open('calculator');
  useDesktopLayout.setState({ split: { kind: 'widget', id } });
  const screen = render(body);
  expect(screen.getByText('main tab')).toBeTruthy();
  expect(screen.getByTestId('desktop-split')).toBeTruthy();
  expect(screen.getByTestId('split-divider')).toBeTruthy();
  fireEvent.press(screen.getByTestId('calc-key-7'));
  expect(screen.getByTestId('calc-entry')).toHaveTextContent('7');
  fireEvent.press(screen.getByTestId('desktop-split-close'));
  expect(screen.queryByTestId('desktop-split')).toBeNull();
  expect(useWidgetInstances.getState().instances[id]).toBeTruthy();
});

it('keeps the main tab readable: no pane beside on a small window', () => {
  expect(fitSplit(520, 1500)).toBe(520);
  expect(fitSplit(900, 1000)).toBe(680);
  expect(fitSplit(520, 600)).toBe(0);
  asWindows(700);
  useDesktopLayout.setState({ split: { kind: 'widget', id: 'x' } });
  expect(render(body).queryByTestId('desktop-split')).toBeNull();
});

it('swaps the pane beside with the tab in front', () => {
  jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
  const nav = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => undefined);
  const { routeForTab } = require('../../../src/windowsHost/workspaceTabs');
  const front = routeForTab({ kind: 'artifact', id: 'a1' });
  jest.spyOn(navigationRef, 'getCurrentRoute').mockReturnValue({ ...front, key: 'a' } as never);
  useDesktopLayout.setState({ tabs: [{ kind: 'artifact', id: 'a1' }], activeTabKey: 'artifact:a1', split: { kind: 'widget', id: 'w1' } });
  swapBeside();
  expect(useDesktopLayout.getState().split).toEqual({ kind: 'artifact', id: 'a1' });
  expect(nav).toHaveBeenCalledWith('Widget', { instanceId: 'w1' });
});

it('opens the assistant on the one chat screen, moves the document beside it, and quotes only the selection', () => {
  jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
  const nav = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => undefined);
  jest.spyOn(navigationRef, 'getCurrentRoute').mockReturnValue({ name: 'ProjectDocument', key: 'd', params: { projectId: 'p1', docId: 3, name: 'Budget.pdf' } } as never);
  (globalThis as { getSelection?: unknown }).getSelection = () => ({ toString: () => 'Rent 1200\nFood 300' });
  toggleAssistant();
  expect(useDesktopLayout.getState().split).toMatchObject({ kind: 'document', id: 'p1/3' });
  expect(nav).toHaveBeenLastCalledWith('Chat', { projectId: 'p1', starter: 'About this part of Budget.pdf:\n\n> Rent 1200\n> Food 300\n\n' });
  // Pressing it again puts the document back in front; the tool or document is never closed.
  toggleAssistant();
  expect(useDesktopLayout.getState().split).toBeNull();
  expect(nav).toHaveBeenLastCalledWith('ProjectDocument', expect.objectContaining({ projectId: 'p1', docId: 3 }));
});

it('asks before closing a tab whose editor has unsaved changes', () => {
  const { Alert } = require('react-native');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  useDesktopLayout.setState({ tabs: [{ kind: 'document', id: 'p/4', params: { projectId: 'p', docId: 4 } }], activeTabKey: null });
  useUnsaved.getState().markUnsaved('document:p/4', 'Plan.docx');
  closeTab('document:p/4');
  expect(alert).toHaveBeenCalled();
  expect(useDesktopLayout.getState().tabs).toHaveLength(1);
  useUnsaved.getState().clearUnsaved('document:p/4');
  closeTab('document:p/4');
  expect(useDesktopLayout.getState().tabs).toHaveLength(0);
});

it('runs the artifact screen beside the main tab', () => {
  asWindows();
  jest.spyOn(navigationRef, 'isReady').mockReturnValue(false);
  const { useArtifacts } = require('../../../src/artifacts/store');
  useArtifacts.setState({ artifacts: [{ id: 'a9', title: 'Quarter sheet', format: 'markdown', revisions: [{ id: 'r1', text: 'Sales 40', createdAt: 1 }] }] });
  useDesktopLayout.setState({ split: { kind: 'artifact', id: 'a9' } });
  const screen = render(body);
  expect(screen.getAllByText('Quarter sheet').length).toBeGreaterThan(1);
});
