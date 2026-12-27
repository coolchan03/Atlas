/**
 * The frame around every screen. Tablets keep their own navigation. The Windows app gets the desktop shell: the sidebar (an icon
 * rail when narrow or collapsed), workspace tabs, an optional inspector and dividers, at every window size and text scale.
 */
import React from 'react';
import { Dimensions, Platform, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { WideNavLayout, openOnChat, openOnStart, resetOpenOnChat } from '../../../src/navigation/WideNavLayout';
import { useChatStore } from '../../../src/stores/chatStore';
import { useShellPrefs } from '../../../src/design/shellPrefs';
import { useDesktopLayout } from '../../../src/windowsHost/desktopLayout';
import { useSchedule } from '../../../src/schedule/store';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useAppStore } from '../../../src/stores/appStore';
import { navigationRef } from '../../../src/utils/navigationRef';

const size = (width: number, height = 800, fontScale = 1, scale = 1) => jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height, scale, fontScale });
const originalOS = Platform.OS;
const asWindows = () => { Platform.OS = 'web'; (globalThis as { atlasHost?: unknown }).atlasHost = {}; };
const body = <WideNavLayout enabled><Text>screen body</Text></WideNavLayout>;

beforeEach(() => {
  useShellPrefs.setState({ sidebarCollapsed: false, inspectorOpen: false });
  useDesktopLayout.setState({ chatFirst: false, toolsOpen: false, tabs: [], activeTabKey: null, restoreSession: true });
  useSchedule.setState({ tasks: [] } as never);
  resetOpenOnChat();
});
afterEach(() => {
  Platform.OS = originalOS;
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  jest.restoreAllMocks();
});

it('shows the screen on a wide tablet without the desktop shell', () => {
  size(1024);
  const screen = render(body);
  expect(screen.getByText('screen body')).toBeTruthy();
  expect(screen.queryByTestId('desktop-shell')).toBeNull();
  expect(screen.queryByTestId('side-rail')).toBeNull();
});

it('keeps the desktop shell away from the plain web build', () => {
  Platform.OS = 'web';
  size(1400);
  expect(render(body).queryByTestId('desktop-shell')).toBeNull();
});

it.each([
  [1920, 1080, 1, 2],
  [1280, 800, 1, 1.5],
  [1100, 700, 1.5, 1.25],
])('lays out the sidebar, chats, tabs and screen at %ix%i (text x%s, DPI x%s)', (w, h, fontScale, scale) => {
  asWindows();
  size(w, h, fontScale, scale);
  useChatStore.setState({ conversations: [{ id: 'c1', title: 'Trip plan', messages: [], modelId: 'm', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }] as never });
  useDesktopLayout.setState({ tabs: [{ kind: 'chat', id: 'c1' }, { kind: 'document', id: 'p/4', title: 'Budget.xlsx', params: { projectId: 'p', docId: 4 } }], activeTabKey: 'chat:c1' });
  const screen = render(body);
  expect(screen.getByTestId('desktop-nav')).toBeTruthy();
  for (const id of ['home', 'chats', 'workspace', 'agents', 'artifacts', 'tools', 'tasks', 'settings']) expect(screen.getByTestId(`desktop-nav-${id}`)).toBeTruthy();
  // The Windows app has no Atlas emergency entry (device feedback row 28).
  expect(screen.queryByTestId('desktop-nav-emergency')).toBeNull();
  expect(screen.getByTestId('sidebar-divider')).toBeTruthy();
  expect(screen.getByTestId('workspace-tabs')).toBeTruthy();
  expect(screen.getByTestId('workspace-tab-document:p/4')).toBeTruthy();
  expect(screen.getByText('Budget.xlsx')).toBeTruthy();
  expect(screen.getAllByText('Trip plan').length).toBeGreaterThan(0);
  expect(screen.getByText('screen body')).toBeTruthy();
  expect(screen.queryByTestId('bottom-nav')).toBeNull();
});

it('folds the sidebar to an icon rail on a narrow window and when collapsed, keeping every place reachable', () => {
  asWindows();
  size(800, 600);
  const narrow = render(body);
  expect(narrow.getByTestId('desktop-nav-rail')).toBeTruthy();
  expect(narrow.queryByTestId('sidebar-divider')).toBeNull();
  expect(narrow.getByTestId('desktop-nav-settings')).toBeTruthy();
  narrow.unmount();
  size(1400);
  const wide = render(body);
  fireEvent.press(wide.getByTestId('desktop-nav-toggle'));
  expect(wide.getByTestId('desktop-nav-rail')).toBeTruthy();
  expect(useShellPrefs.getState().sidebarCollapsed).toBe(true);
});

it('shows the inspector only when it is open and the window has room for it', () => {
  asWindows();
  size(1400);
  useShellPrefs.setState({ inspectorOpen: true });
  const screen = render(body);
  expect(screen.getByTestId('desktop-inspector')).toBeTruthy();
  expect(screen.getByTestId('inspector-divider')).toBeTruthy();
  expect(screen.getByTestId('desktop-inspector-empty')).toBeTruthy();
  fireEvent.press(screen.getByTestId('desktop-inspector-close'));
  expect(screen.queryByTestId('desktop-inspector')).toBeNull();
  screen.unmount();
  useShellPrefs.setState({ inspectorOpen: true });
  size(560, 600);
  expect(render(body).queryByTestId('desktop-inspector')).toBeNull();
});

it('shows Tools once in the sidebar, with no second folded Tools list in the chat list', () => {
  asWindows();
  size(1400);
  const screen = render(body);
  expect(screen.getByTestId('desktop-nav-tools')).toBeTruthy();
  expect(screen.queryByTestId('sidebar-tools')).toBeNull();
  expect(screen.queryByTestId('sidebar-tools-toggle')).toBeNull();
});

it('keeps Settings in the sidebar even when a saved bar arrangement hides it', () => {
  asWindows();
  size(1400);
  useAppStore.setState({ settings: { ...useAppStore.getState().settings, navBar: { order: ['home', 'chats'], hidden: ['settings'] as never[] } } });
  try {
    const screen = render(body);
    expect(screen.getByTestId('desktop-nav-settings')).toBeTruthy();
  } finally {
    useAppStore.setState({ settings: { ...useAppStore.getState().settings, navBar: undefined } });
  }
});

it('shows the projects list in the sidebar while in Projects and opens a project from it', () => {
  asWindows();
  size(1400);
  useProjectStore.setState({ projects: [
    { id: 'p1', name: 'App rewrite', kind: 'coding', createdAt: '2026-01-01', updatedAt: '2026-01-02' } as never,
    { id: 'p2', name: 'Notes', kind: 'general', createdAt: '2026-01-01', updatedAt: '2026-01-01' } as never,
  ] });
  jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
  jest.spyOn(navigationRef, 'getCurrentRoute').mockReturnValue({ name: 'ProjectsTab', key: 'k' } as never);
  const go = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => undefined);
  const screen = render(body);
  expect(screen.getByTestId('sidebar-projects')).toBeTruthy();
  expect(screen.queryByTestId('side-rail')).toBeNull();
  expect(screen.getByText('App rewrite')).toBeTruthy();
  expect(screen.getByText('Notes')).toBeTruthy();
  fireEvent.press(screen.getByTestId('sidebar-project-p1'));
  expect(go).toHaveBeenCalledWith('ProjectDetail', { projectId: 'p1' });
});

it('shows the projects list in the sidebar on a project page too', () => {
  asWindows();
  size(1400);
  jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
  jest.spyOn(navigationRef, 'getCurrentRoute').mockReturnValue({ name: 'ProjectDetail', key: 'k', params: { projectId: 'p1' } } as never);
  const screen = render(body);
  expect(screen.getByTestId('sidebar-projects')).toBeTruthy();
  expect(screen.getByTestId('sidebar-projects-new')).toBeTruthy();
});

describe('on start', () => {
  const ready = (name: string) => {
    jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
    jest.spyOn(navigationRef, 'getCurrentRoute').mockReturnValue({ name, key: 'k' } as never);
    return jest.spyOn(navigationRef, 'navigate').mockImplementation(() => undefined);
  };

  it('stays on Home unless "Open on a new chat" is on', () => {
    const go = ready('HomeTab');
    openOnStart(false);
    expect(go).not.toHaveBeenCalled();
  });

  it('opens on a chat once, and only from a starting page', () => {
    const go = ready('HomeTab');
    openOnChat();
    openOnChat();
    expect(go).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledWith('Chat');
    resetOpenOnChat();
    go.mockClear();
    (navigationRef.getCurrentRoute as jest.Mock).mockReturnValue({ name: 'Share', key: 's' });
    openOnChat();
    expect(go).not.toHaveBeenCalled();
  });

  it('reopens the tab that was in front last time, unless that is turned off', () => {
    const go = ready('HomeTab');
    useDesktopLayout.setState({ tabs: [{ kind: 'artifact', id: 'a1' }], activeTabKey: 'artifact:a1' });
    act(() => openOnStart(true));
    expect(go).toHaveBeenCalledWith('Artifacts', { artifactId: 'a1' });
    resetOpenOnChat();
    go.mockClear();
    useDesktopLayout.setState({ restoreSession: false });
    act(() => openOnStart(false));
    expect(go).not.toHaveBeenCalled();
  });
});
