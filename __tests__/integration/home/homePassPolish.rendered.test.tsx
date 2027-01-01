/**
 * Home pass polish: edit controls do not sit inside another press target, search can be cleared,
 * reminder and resume actions ignore a second press while busy and announce results, recent chats
 * have a labelled More button and right-click menu outside the row target, and the customize
 * arrows expose disabled states.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('../../../src/workcenter/actions', () => ({
  runWorkItemAction: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
}));

const NOW = 2_000_000;

function resetHomeStores() {
  const { useAppStore } = require('../../../src/stores/appStore');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { useExecutionLedger } = require('../../../src/execution');
  const { useTopics } = require('../../../src/topics/store');
  const { useHomeLayout } = require('../../../src/screens/HomeScreen/homeSections');
  const { useHomeHidden } = require('../../../src/screens/HomeScreen/homeHidden');
  const { useNudges } = require('../../../src/atlasTools/nudges');
  const { useHomeShortcuts } = require('../../../src/screens/HomeScreen/homeShortcutStore');
  useAppStore.getState().updateSettings({ homeTiles: undefined });
  useChatStore.setState({ conversations: [], activeConversationId: null });
  useProjectStore.setState({ projects: [] });
  useExecutionLedger.setState({ jobs: [], approvals: {}, ready: true });
  useTopics.setState({ courses: [] });
  useHomeLayout.setState({ layout: {}, previous: null });
  useHomeHidden.setState({ hidden: [], previous: null });
  useNudges.setState({ homeStudy: true });
  useHomeShortcuts.setState({ shortcuts: [] });
}

beforeEach(() => {
  installNativeBoundary({ fs: true });
  resetHomeStores();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Home screen pass polish', () => {
  it('does not nest edit controls inside a tile press target and disables arrows at the ends', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { StyleSheet } = require('react-native');
    const { QuickHomeScreen } = require('../../../src/screens/HomeScreen/QuickHome');
    const navigation = { navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) };
    const view = rtl.render(React.createElement(QuickHomeScreen, { navigation, mode: 'simple' }));
    const before = view.getByTestId('quick-home-chat');
    expect(before.props.accessibilityRole).toBe('button');
    expect(before.props.accessibilityState).toMatchObject({ disabled: false });

    rtl.fireEvent.press(view.getByTestId('home-customize'));
    const tile = view.getByTestId('quick-home-chat');
    expect(tile.props.accessibilityState).toMatchObject({ disabled: true });
    expect(tile.findAll((node: any) => node.props?.testID === 'tile-up-chat')).toHaveLength(0);
    expect(view.getByTestId('tile-up-chat').parent).not.toBe(tile);

    const up = view.getByTestId('tile-up-chat');
    const style = StyleSheet.flatten(up.props.style);
    expect(style.width).toBeGreaterThanOrEqual(48);
    expect(style.height).toBeGreaterThanOrEqual(48);
    expect(up.props.accessibilityState).toMatchObject({ disabled: true });
    expect(view.getByTestId('tile-down-chat').props.accessibilityState).toMatchObject({ disabled: false });

    rtl.fireEvent.press(view.getByTestId('home-customize'));
    expect(view.getByTestId('quick-home-chat').props.accessibilityRole).toBe('button');
  });

  it('adds a 48 dp clear button to Home search and clears the query', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { StyleSheet } = require('react-native');
    const { HomeSearch } = require('../../../src/screens/HomeScreen/HomeStudyCard');
    const navigation = { getParent: () => ({ navigate: jest.fn() }) };
    const view = rtl.render(React.createElement(HomeSearch, {
      navigation,
      tiles: [{ key: 'chat', label: 'Chat', hint: 'Talk with your local AI' }, { key: 'maps', label: 'Maps', hint: 'Offline maps' }],
      onTile: jest.fn(),
    }));
    rtl.fireEvent.changeText(view.getByTestId('home-search'), 'maps');
    expect(view.getByTestId('home-hit-screen-maps')).toBeTruthy();
    const clear = view.getByTestId('home-search-clear');
    const clearStyle = StyleSheet.flatten(clear.props.style);
    expect(clearStyle.minWidth).toBeGreaterThanOrEqual(48);
    expect(clearStyle.minHeight).toBeGreaterThanOrEqual(48);
    const hitStyle = StyleSheet.flatten(view.getByTestId('home-hit-screen-maps').props.style);
    expect(hitStyle.minHeight).toBeGreaterThanOrEqual(48);
    rtl.fireEvent.press(clear);
    expect(view.getByTestId('home-search').props.value).toBe('');
    expect(view.queryByTestId('home-search-clear')).toBeNull();
  });

  it('ignores a second press on the study reminder while the calendar is opening', async () => {
    const rtl = requireRTL();
    const React = require('react');
    const deviceTools = require('../../../src/atlasTools/deviceTools');
    const { Alert } = require('react-native');
    const { useTopics } = require('../../../src/topics/store');
    const { HomeStudyCard } = require('../../../src/screens/HomeScreen/HomeStudyCard');
    useTopics.setState({ courses: [{
      id: 'c1', topic: 'Accounting', title: 'Accounting', summary: '', style: '', theme: '', request: {}, createdAt: 1, lastPlayedAt: 5, sources: [], content: {}, progress: { s1: { stars: 3 } },
      squares: [{ key: 's1', format: 'lesson', title: 'Cash', focus: '', unit: 'U' }, { key: 's2', format: 'quiz', title: 'Cash quiz', focus: '', unit: 'U' }],
    }] });
    let finish: (value: string) => void = (value) => { void value; };
    const reminder = jest.spyOn(deviceTools, 'addDailyReminder').mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = rtl.render(React.createElement(HomeStudyCard, { navigation: { getParent: () => ({ navigate: jest.fn() }) } }));

    rtl.fireEvent.press(view.getByTestId('home-remind'));
    rtl.fireEvent.press(view.getByTestId('home-remind'));
    expect(reminder).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('home-remind').props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    expect(view.getByTestId('home-remind')).toHaveTextContent('Opening your calendar…');

    await rtl.act(async () => { finish('Opened the calendar.'); });
    expect(alert).toHaveBeenCalledWith('Reminder', 'Opened the calendar.');
    expect(view.getByTestId('home-remind').props.accessibilityState).toMatchObject({ disabled: false, busy: false });
  });

  it('puts the recent chat More button outside the row press target and opens the chat options', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { StyleSheet } = require('react-native');
    const { RecentConversations } = require('../../../src/screens/HomeScreen/components/RecentConversations');
    const { useChatStore } = require('../../../src/stores/chatStore');
    const chat = {
      id: 'c1', title: 'Trip notes', createdAt: '', updatedAt: new Date().toISOString(), modelId: 'm',
      messages: [{ id: 'm1', role: 'user', content: 'Plan Madrid', timestamp: 1 }],
    };
    useChatStore.setState({ conversations: [chat] as any });
    const view = rtl.render(React.createElement(RecentConversations, {
      conversations: [chat], totalCount: 1, focusTrigger: 0, onContinueChat: jest.fn(), onSeeAll: jest.fn(),
    }));
    const row = view.getByTestId('conversation-item-0');
    const more = view.getByTestId('recent-more-0');
    expect(view.getByText('Recent').props.accessibilityRole).toBe('header');
    expect(row.findAll((node: any) => node.props?.testID === 'recent-more-0')).toHaveLength(0);
    expect(view.getByTestId('recent-context-menu-0')).toBeTruthy();
    expect(more.props.accessibilityLabel).toBe('More options for Trip notes');
    const style = StyleSheet.flatten(more.props.style);
    expect(style.minWidth).toBeGreaterThanOrEqual(48);
    expect(style.minHeight).toBeGreaterThanOrEqual(48);
    rtl.fireEvent.press(more);
    expect(view.getByText('Chat options')).toBeTruthy();
    expect(view.getByTestId('chat-option-rename')).toBeTruthy();
  });

  it('exposes disabled states on the customize reorder controls and labels the widget name input', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { HomeCustomizePanel } = require('../../../src/screens/HomeScreen/HomeSections');
    const { HOME_SECTIONS } = require('../../../src/screens/HomeScreen/homeSections');
    const { QuickHomeScreen } = require('../../../src/screens/HomeScreen/QuickHome');
    const panel = rtl.render(React.createElement(HomeCustomizePanel, { onDone: jest.fn() }));
    expect(panel.getByTestId('home-top-models').props.accessibilityState).toMatchObject({ disabled: true });
    expect(panel.getByTestId('home-up-models').props.accessibilityState).toMatchObject({ disabled: true });
    expect(panel.getByTestId('home-down-models').props.accessibilityState).toMatchObject({ disabled: false });
    const last = HOME_SECTIONS[HOME_SECTIONS.length - 1].id;
    expect(panel.getByTestId(`home-bottom-${last}`).props.accessibilityState).toMatchObject({ disabled: true });
    expect(panel.getByTestId(`home-up-${last}`).props.accessibilityState).toMatchObject({ disabled: false });
    panel.unmount();

    const home = rtl.render(React.createElement(QuickHomeScreen, { navigation: { navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }, mode: 'simple' }));
    rtl.fireEvent.press(home.getByTestId('home-customize'));
    rtl.fireEvent.press(home.getByTestId('home-add-shortcut'));
    expect(home.getByLabelText('Widget name')).toBeTruthy();
  });

  it('gives a live widget a clear label and a 48 dp target', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { StyleSheet } = require('react-native');
    const { LiveWidget } = require('../../../src/screens/HomeScreen/LiveWidgets');
    const { useOfflineFeedStore } = require('../../../src/offlineFeed/feedStore');
    useOfflineFeedStore.setState({ feeds: [{ id: 'f', topic: 'Space news', createdAt: 1, posts: [{ channel: 'r/space', title: 'Moon base' }] }] as never });
    const view = rtl.render(React.createElement(LiveWidget, { kind: 'feed', open: jest.fn() }));
    const widget = view.getByTestId('home-live-feed');
    expect(widget.props.accessibilityLabel).toBe('Space news. Open the feed');
    const style = StyleSheet.flatten(widget.props.style);
    expect(style.minHeight).toBeGreaterThanOrEqual(48);
  });

  it('marks the loading overlay as a modal with a header and a progress bar', async () => {
    const rtl = requireRTL();
    const React = require('react');
    const { Modal } = require('react-native');
    const { LoadingOverlay } = require('../../../src/screens/HomeScreen/components/LoadingOverlay');
    const view = rtl.render(React.createElement(LoadingOverlay, {
      loadingState: { isLoading: true, type: 'text', modelName: 'Test model' },
    }));
    await rtl.waitFor(() => expect(view.getByTestId('loading-overlay')).toBeTruthy());
    expect(view.getByTestId('loading-overlay-title').props.accessibilityRole).toBe('header');
    expect(view.getByTestId('loading-overlay-progress').props.accessibilityRole).toBe('progressbar');
    expect(view.getByTestId('loading-overlay-progress').props.accessibilityValue).toMatchObject({ text: 'Loading Text Model' });
    expect(typeof view.UNSAFE_getByType(Modal).props.onRequestClose).toBe('function');
    view.unmount();
  });

  it('runs a resume action once when pressed twice while it is still running and announces its note', async () => {
    const rtl = requireRTL();
    const React = require('react');
    const { makeJob } = require('../../../src/execution/ledgerCore');
    const { useExecutionLedger } = require('../../../src/execution');
    const { runWorkItemAction } = require('../../../src/workcenter/actions');
    const { ResumeCard } = require('../../../src/screens/HomeScreen/components/ResumeCard');
    const failed = {
      ...makeJob({ id: 'failed1', kind: 'goal', title: 'Send invoice' }, NOW - 50),
      status: 'failed', updatedAt: NOW - 1,
    };
    useExecutionLedger.setState({ jobs: [failed], approvals: {}, ready: true });
    let finish: (value: { note: string }) => void = (value) => { void value; };
    (runWorkItemAction as jest.Mock).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const view = rtl.render(React.createElement(ResumeCard, { navigation: { navigate: jest.fn() } }));
    const action = view.getByTestId('home-resume-action-work-job-failed1');

    rtl.fireEvent.press(action);
    rtl.fireEvent.press(action);
    expect(runWorkItemAction).toHaveBeenCalledTimes(1);
    expect(action.props.accessibilityState).toMatchObject({ disabled: true, busy: true });

    await rtl.act(async () => { finish({ note: 'Retried from the last step.' }); });
    await rtl.waitFor(() => expect(view.getByTestId('home-resume-note')).toHaveTextContent('Retried from the last step.'));
    expect(view.getByTestId('home-resume-note').props.accessibilityLiveRegion).toBe('polite');
    expect(runWorkItemAction).toHaveBeenCalledTimes(1);
  });
});
