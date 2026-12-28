import React from 'react';
import { Dimensions, Platform, Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { WideNavLayout, resetOpenOnChat } from '../../../src/navigation/WideNavLayout';
import { LayoutsSheet } from '../../../src/windowsHost/LayoutsSheet';
import { useDesktopLayout } from '../../../src/windowsHost/desktopLayout';
import { useShellPrefs } from '../../../src/design/shellPrefs';
import { useLayoutsSheetOpen } from '../../../src/navigation/commandPaletteOpen';
import { useSchedule } from '../../../src/schedule/store';
import { useChatStore } from '../../../src/stores/chatStore';

const originalOS = Platform.OS;
const asWindows = (width = 1600) => {
  Platform.OS = 'web';
  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 900, scale: 1, fontScale: 1 });
};
const body = <WideNavLayout enabled><Text>main tab</Text></WideNavLayout>;

beforeEach(() => {
  useShellPrefs.setState({ sidebarCollapsed: false, inspectorOpen: false });
  useDesktopLayout.setState({
    sidebarWidth: 240, inspectorWidth: 340, inspectorDock: 'right', tabs: [], activeTabKey: null, closedTabs: [],
    layouts: [], restoreSession: true, chatFirst: false, toolsOpen: false, split: null, assistantFor: null, splitWidth: 520,
  });
  useChatStore.setState({ conversations: [] });
  useSchedule.setState({ tasks: [] } as never);
  useLayoutsSheetOpen.setState({ open: false });
  resetOpenOnChat();
});
afterEach(() => {
  Platform.OS = originalOS;
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  jest.restoreAllMocks();
});

describe('desktop shell window layout wiring (H02)', () => {
  it('puts the docked inspector before the workspace on the left and after it on the right', () => {
    asWindows();
    useShellPrefs.setState({ inspectorOpen: true });
    useDesktopLayout.setState({ inspectorDock: 'left' });
    const left = render(body);
    expect(left.getByTestId('inspector-slot-left')).toBeTruthy();
    expect(left.getByTestId('desktop-inspector')).toBeTruthy();
    expect(left.getByTestId('inspector-divider')).toBeTruthy();
    const leftTree = JSON.stringify(left.toJSON());
    expect(leftTree.indexOf('inspector-slot-left')).toBeLessThan(leftTree.indexOf('desktop-workspace'));
    left.unmount();

    useDesktopLayout.setState({ inspectorDock: 'right' });
    const right = render(body);
    expect(right.getByTestId('inspector-slot-right')).toBeTruthy();
    const rightTree = JSON.stringify(right.toJSON());
    expect(rightTree.indexOf('desktop-workspace')).toBeLessThan(rightTree.indexOf('inspector-slot-right'));
  });

  it('keeps the main pane usable: the split pane hides when the window is too narrow even with a left dock', () => {
    asWindows(700);
    useShellPrefs.setState({ inspectorOpen: true });
    useDesktopLayout.setState({ inspectorDock: 'left', split: { kind: 'widget', id: 'w1' } });
    const narrow = render(body);
    expect(narrow.getByTestId('inspector-slot-left')).toBeTruthy();
    expect(narrow.queryByTestId('desktop-split')).toBeNull();
    expect(narrow.queryByTestId('split-divider')).toBeNull();
    expect(narrow.getByTestId('desktop-workspace')).toBeTruthy();
    narrow.unmount();

    asWindows(560);
    const tiny = render(body);
    expect(tiny.queryByTestId('inspector-slot-left')).toBeNull();
    expect(tiny.queryByTestId('desktop-inspector')).toBeNull();
    expect(tiny.queryByTestId('desktop-split')).toBeNull();
    expect(tiny.getByTestId('desktop-workspace')).toBeTruthy();
  });

  it('switches the inspector side from the layouts sheet', () => {
    asWindows();
    useLayoutsSheetOpen.setState({ open: true });
    const sheet = render(<LayoutsSheet />);
    fireEvent.press(sheet.getByTestId('layout-dock-left'));
    expect(useDesktopLayout.getState().inspectorDock).toBe('left');
    fireEvent.press(sheet.getByTestId('layout-dock-right'));
    expect(useDesktopLayout.getState().inspectorDock).toBe('right');
  });

  it('resets the workspace layout but keeps open tabs and saved layouts', () => {
    asWindows();
    useDesktopLayout.setState({
      sidebarWidth: 400, inspectorWidth: 500, inspectorDock: 'left', splitWidth: 800,
      split: { kind: 'widget', id: 'w1' }, assistantFor: 'widget:w1',
      tabs: [{ kind: 'chat', id: 'c1' }], activeTabKey: 'chat:c1', layouts: [],
    });
    useShellPrefs.setState({ sidebarCollapsed: true, inspectorOpen: true });
    useLayoutsSheetOpen.setState({ open: true });
    const sheet = render(<LayoutsSheet />);
    fireEvent.press(sheet.getByTestId('layout-reset'));
    const state = useDesktopLayout.getState();
    expect(state.sidebarWidth).toBe(240);
    expect(state.inspectorWidth).toBe(300);
    expect(state.inspectorDock).toBe('right');
    expect(state.splitWidth).toBe(520);
    expect(state.split).toBeNull();
    expect(state.assistantFor).toBeNull();
    expect(state.tabs).toEqual([{ kind: 'chat', id: 'c1' }]);
    expect(state.activeTabKey).toBe('chat:c1');
    expect(useShellPrefs.getState().sidebarCollapsed).toBe(false);
    expect(useShellPrefs.getState().inspectorOpen).toBe(false);
    expect(useLayoutsSheetOpen.getState().open).toBe(false);
  });
});
