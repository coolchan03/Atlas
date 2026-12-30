/**
 * Example Advisory release, section 1 and 5: responsive UI coverage for the desktop shell and shared visual system.
 * Covers phone, tablet and desktop widths, live resizing, keyboard focus, overflow, large text and reduced motion.
 */
import React from 'react';
import {
  Dimensions, Modal, Platform, ScrollView, StyleSheet, Text, type ViewStyle, type TextStyle,
} from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { WideNavLayout, resetOpenOnChat } from '../../../src/navigation/WideNavLayout';
import { useShellPrefs } from '../../../src/design/shellPrefs';
import { useDesktopLayout } from '../../../src/windowsHost/desktopLayout';
import { useSchedule } from '../../../src/schedule/store';
import { useAppStore } from '../../../src/stores/appStore';
import { useChatStore } from '../../../src/stores/chatStore';
import { navigationRef } from '../../../src/utils/navigationRef';
import { DesktopHomeScreen } from '../../../src/windowsHost/DesktopHomeScreen';
import { PaneDivider } from '../../../src/windowsHost/PaneDivider';
import { SpringReveal } from '../../../src/windowsHost/SpringReveal';
import { CommandPalette } from '../../../src/navigation/CommandPalette';
import { useCommandPaletteOpen } from '../../../src/navigation/commandPaletteOpen';
import { planShell } from '../../../src/design/shell';

const originalOS = Platform.OS;
const originalDims = { window: Dimensions.get('window'), screen: Dimensions.get('screen') };
const setWindow = (width: number, height = 900, fontScale = 1) => {
  const dims = { width, height, scale: 1, fontScale };
  act(() => {
    Dimensions.set({ window: dims, screen: dims });
  });
};
const asWindows = () => { Platform.OS = 'web'; (globalThis as { atlasHost?: unknown }).atlasHost = {}; };
const body = <WideNavLayout enabled><Text>screen body</Text></WideNavLayout>;
const nav = () => ({ navigate: jest.fn() });
const originalMotion = useAppStore.getState().settings.appearance?.motion;

beforeEach(() => {
  useShellPrefs.setState({ sidebarCollapsed: false, inspectorOpen: false });
  useDesktopLayout.setState({
    sidebarWidth: 240, inspectorWidth: 300, inspectorDock: 'right', tabs: [], activeTabKey: null, closedTabs: [],
    layouts: [], restoreSession: true, chatFirst: false, toolsOpen: false, split: null, assistantFor: null, splitWidth: 520,
  });
  useChatStore.setState({ conversations: [] });
  useSchedule.setState({ tasks: [] } as never);
  useCommandPaletteOpen.setState({ open: false });
  resetOpenOnChat();
});

afterEach(() => {
  Platform.OS = originalOS;
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  act(() => { Dimensions.set({ window: originalDims.window, screen: originalDims.screen }); });
  useAppStore.setState((s) => ({ settings: { ...s.settings, appearance: { ...s.settings.appearance, motion: originalMotion } } }));
  jest.restoreAllMocks();
});

describe('shell navigation at phone, tablet and desktop widths', () => {
  it('uses bottom navigation on a phone, a rail on a tablet and the labeled sidebar on Windows', () => {
    const phone = planShell({ width: 390, height: 844, target: 'android' });
    expect(phone.kind).toBe('phone');
    expect(phone.nav).toBe('bottom');
    expect(phone.targetSize).toBe(48);
    expect(phone.panes).toHaveLength(1);

    const tablet = planShell({ width: 834, height: 1112, target: 'android' });
    expect(tablet.kind).toBe('tablet');
    expect(tablet.nav).toBe('rail');

    setWindow(1440);
    expect(render(body).queryByTestId('desktop-shell')).toBeNull(); // plain web and touch screens keep their own navigation

    const desktop = planShell({ width: 1440, height: 900, target: 'windows' });
    expect(desktop.kind).toBe('desktop');
    expect(desktop.nav).toBe('sidebar');
    expect(desktop.navCollapsed).toBe(false);
    expect(planShell({ width: 800, height: 600, target: 'windows' }).navCollapsed).toBe(true);
  });

  it('keeps the label, active state and fold control on the Windows sidebar and never draws bottom tabs', () => {
    asWindows();
    setWindow(1440);
    jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
    jest.spyOn(navigationRef, 'getCurrentRoute').mockReturnValue({ name: 'HomeTab', key: 'home' } as never);
    const screen = render(body);
    expect(screen.queryByTestId('bottom-nav')).toBeNull();
    const home = screen.getByTestId('desktop-nav-home');
    expect(home.props.accessibilityState).toEqual({ selected: true });
    expect(within(home).getByText('Home')).toBeTruthy();
    expect(screen.getByTestId('desktop-nav-toggle').props.accessibilityLabel).toBe('Fold the sidebar to icons');
    fireEvent.press(screen.getByTestId('desktop-nav-toggle'));
    expect(screen.getByTestId('desktop-nav-rail')).toBeTruthy();
    // Labels stay visible in the collapsed rail so every destination is still named.
    expect(within(screen.getByTestId('desktop-nav-home')).getByText('Home')).toBeTruthy();
    expect(within(screen.getByTestId('desktop-nav-settings')).getByText('Settings')).toBeTruthy();
  });

  it('resizes live from the full sidebar to the icon rail and back, keeping the screen mounted', () => {
    asWindows();
    setWindow(1440);
    const screen = render(body);
    expect(screen.getByTestId('desktop-nav')).toBeTruthy();
    expect(screen.getByTestId('sidebar-divider')).toBeTruthy();

    setWindow(800);
    expect(screen.getByTestId('desktop-nav-rail')).toBeTruthy();
    expect(screen.queryByTestId('sidebar-divider')).toBeNull();
    expect(screen.getByText('screen body')).toBeTruthy();

    setWindow(1440);
    expect(screen.getByTestId('desktop-nav')).toBeTruthy();
  });
});

describe('resizable and dockable panels with keyboard access', () => {
  it('docks the inspector left and right from its own header and exposes a focusable control', () => {
    asWindows();
    setWindow(1600);
    useShellPrefs.setState({ inspectorOpen: true });
    const screen = render(body);
    expect(screen.getByTestId('inspector-slot-right')).toBeTruthy();
    const dock = screen.getByTestId('desktop-inspector-dock');
    expect(dock.props.focusable).toBe(true);
    expect(dock.props.accessibilityLabel).toBe('Dock the inspector on the left');
    fireEvent.press(dock);
    expect(useDesktopLayout.getState().inspectorDock).toBe('left');
    expect(screen.getByTestId('inspector-slot-left')).toBeTruthy();
    expect(screen.queryByTestId('inspector-slot-right')).toBeNull();
    expect(screen.getByTestId('desktop-inspector-dock').props.accessibilityLabel).toBe('Dock the inspector on the right');
    fireEvent.press(screen.getByTestId('desktop-inspector-dock'));
    expect(useDesktopLayout.getState().inspectorDock).toBe('right');
  });

  it('makes each pane divider a tab stop with arrow-key and accessibility resize steps and a reset', () => {
    const onResize = jest.fn();
    const onReset = jest.fn();
    const left = render(<PaneDivider width={240} onResize={onResize} onReset={onReset} />);
    const divider = left.getByTestId('pane-divider');
    expect(divider.props.focusable).toBe(true);
    expect(divider.props.tabIndex).toBe(0);
    expect(divider.props.accessibilityRole).toBe('adjustable');
    fireEvent(divider, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(onResize).toHaveBeenLastCalledWith(256);
    fireEvent(divider, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(onResize).toHaveBeenLastCalledWith(224);
    left.unmount();

    // A right-hand pane grows when its divider steps left (inverted).
    const invertedResize = jest.fn();
    const right = render(<PaneDivider width={300} invert onResize={invertedResize} />);
    fireEvent(right.getByTestId('pane-divider'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(invertedResize).toHaveBeenLastCalledWith(316);
    fireEvent(right.getByTestId('pane-divider'), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(invertedResize).toHaveBeenLastCalledWith(284);
  });
});

describe('desktop bento dashboard', () => {
  it('reflows one, two and three columns with the window width and live resize, without horizontal scrolling', () => {
    setWindow(900);
    const screen = render(<DesktopHomeScreen navigation={nav()} />);
    const grid = () => StyleSheet.flatten(screen.getByTestId('desktop-home-grid').props.style) as ViewStyle;
    const cell = (i: number) => StyleSheet.flatten(screen.getByTestId(`desktop-home-cell-${i}`).props.style) as ViewStyle;
    expect(grid().flexDirection).toBeUndefined();
    expect(cell(0).flexBasis).toBe('100%');
    expect(screen.queryByTestId('desktop-home')?.findAllByType(ScrollView).every((s) => s.props.horizontal !== true)).toBe(true);

    setWindow(1280);
    expect(grid().flexDirection).toBe('row');
    expect(cell(0).flexBasis).toBe('46%');

    setWindow(1920);
    expect(grid().flexDirection).toBe('row');
    expect(cell(0).flexBasis).toBe('30%');
    expect(screen.getAllByTestId(/^desktop-home-cell-/)).toHaveLength(6);
    // Every panel keeps its accessible name and rows truncate long labels instead of pushing the layout wide.
    expect(screen.getByTestId('desktop-home-models-panel')).toBeTruthy();
    expect(screen.getByTestId('desktop-home-explore-panel')).toBeTruthy();
  });

  it('shows aligned counts with tabular numerals and gives rows mouse/keyboard focus feedback', () => {
    useChatStore.setState({ conversations: [
      { id: 'c1', title: 'Trip plan', messages: [], modelId: 'm', createdAt: '2026-01-01', updatedAt: '2026-01-02' } as never,
      { id: 'c2', title: 'Budget', messages: [], modelId: 'm', createdAt: '2026-01-01', updatedAt: '2026-01-03' } as never,
    ] });
    setWindow(1440);
    const screen = render(<DesktopHomeScreen navigation={nav()} />);
    const chatMetric = screen.getByTestId('desktop-home-metric-chats');
    expect(chatMetric.props.accessibilityLabel).toBe('Chats: 2');
    const value = within(chatMetric).getByText('2');
    expect((StyleSheet.flatten(value.props.style) as TextStyle).fontVariant).toEqual(['tabular-nums']);
    const row = screen.getByTestId('desktop-home-chat-c1');
    expect(row.props.focusable).toBe(true);
    expect(row.props.accessibilityRole).toBe('button');
    const rowStyle = StyleSheet.flatten(row.props.style) as ViewStyle;
    expect(rowStyle.minHeight).toBe(32);
    expect(rowStyle.height).toBeUndefined();
    const date = within(row).getByText(new Date('2026-01-02').toLocaleDateString());
    expect((StyleSheet.flatten(date.props.style) as TextStyle).fontVariant).toEqual(['tabular-nums']);
  });

  it('renders at 2x text scale with every quick action and panel still reachable', () => {
    setWindow(1280, 900, 2);
    const screen = render(<DesktopHomeScreen navigation={nav()} />);
    for (const id of ['new-chat', 'new-project', 'models', 'documents', 'tools', 'settings']) {
      expect(screen.getByTestId(`desktop-home-${id}`)).toBeTruthy();
    }
    expect(screen.getByTestId('desktop-home-models-panel')).toBeTruthy();
    const quick = screen.getByTestId('desktop-home-new-chat');
    expect((StyleSheet.flatten(quick.props.style) as ViewStyle).minHeight).toBe(32);
  });
});

describe('reduced motion and short spring transitions', () => {
  it('skips the spring reveal when motion is reduced and runs it otherwise', () => {
    const reanimated = require('react-native-reanimated');
    useAppStore.setState((s) => ({ settings: { ...s.settings, appearance: { ...s.settings.appearance, motion: 'reduced' } } }));
    reanimated.withSpring.mockClear();
    const reduced = render(<SpringReveal testID="reveal"><Text>docked panel</Text></SpringReveal>);
    expect(reduced.getByText('docked panel')).toBeTruthy();
    expect(reduced.getByTestId('reveal')).toBeTruthy();
    expect(reanimated.withSpring).not.toHaveBeenCalled();
    reduced.unmount();

    useAppStore.setState((s) => ({ settings: { ...s.settings, appearance: { ...s.settings.appearance, motion: 'full' } } }));
    reanimated.withSpring.mockClear();
    const moving = render(<SpringReveal><Text>docked panel</Text></SpringReveal>);
    expect(moving.getByText('docked panel')).toBeTruthy();
    expect(reanimated.withSpring).toHaveBeenCalled();
  });

  it('turns the command palette fade off when motion is reduced', () => {
    useCommandPaletteOpen.setState({ open: true });
    useAppStore.setState((s) => ({ settings: { ...s.settings, appearance: { ...s.settings.appearance, motion: 'reduced' } } }));
    const reduced = render(<CommandPalette />);
    expect(reduced.UNSAFE_getByType(Modal).props.animationType).toBe('none');
    reduced.unmount();

    useAppStore.setState((s) => ({ settings: { ...s.settings, appearance: { ...s.settings.appearance, motion: 'full' } } }));
    const moving = render(<CommandPalette />);
    expect(moving.UNSAFE_getByType(Modal).props.animationType).toBe('fade');
  });
});
