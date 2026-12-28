/**
 * HOME-03 starter list on Home: one divided list with all checked actions (start opens an editable draft and never
 * sends, blocked rows explain the missing prerequisite and link to the fix, details show access) plus the See all
 * sheet with search, favorites and recents.
 */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('../../src/components/AppSheet', () => {
  const React = require('react');
  const { useEffect } = React;
  const { View, Text, TouchableOpacity } = require('react-native');
  return {
    AppSheet: ({ visible, onClose, onClosed, title, children }: any) => {
      useEffect(() => {
        if (visible) return;
        // Like the real sheet: onClosed fires after the close animation, not in the same tick.
        const timer = setTimeout(() => onClosed?.(), 0);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- test stand-in for the sheet's close animation
      }, [visible]);
      if (!visible) return null;
      return (
        <View testID="app-sheet">
          <Text testID="app-sheet-title">{title}</Text>
          {children}
          <TouchableOpacity testID="close-sheet" onPress={onClose}>
            <Text>Close</Text>
          </TouchableOpacity>
        </View>
      );
    },
  };
});

beforeEach(() => {
  installNativeBoundary({ fs: true });
  (globalThis as any).requestAnimationFrame = (cb: () => void) => setTimeout(cb, 0);
  const { useAppStore } = require('../../src/stores/appStore');
  const { useChatStore } = require('../../src/stores/chatStore');
  const { useProjectStore } = require('../../src/stores/projectStore');
  const { useRemoteServerStore } = require('../../src/stores/remoteServerStore');
  const { useAgentStore } = require('../../src/stores/agentStore');
  const { useHomeStarters } = require('../../src/screens/HomeScreen/homeStarterPrefs');
  useAppStore.setState({ downloadedModels: [], activeModelId: null });
  useRemoteServerStore.setState({ servers: [], discoveredModels: {}, activeRemoteTextModelId: null });
  useProjectStore.setState({ projects: [] });
  useAgentStore.setState({ agents: [] });
  useChatStore.setState({ conversations: [], activeConversationId: null });
  useHomeStarters.setState({ favorites: [], recents: [] });
});

const renderStarters = () => {
  const rtl = requireRTL();
  const React = require('react');
  const { HomeGuidedWorkflows } = require('../../src/screens/HomeScreen/HomeGuidedWorkflows');
  const { useAppStore } = require('../../src/stores/appStore');
  useAppStore.setState({ downloadedModels: [{ id: 'm1', name: 'Test model' }], activeModelId: 'm1' });
  const navigation = { navigate: jest.fn() };
  const view = rtl.render(React.createElement(HomeGuidedWorkflows, { navigation }));
  return { rtl, view, navigation };
};

const renderBlockedStarters = () => {
  const rtl = requireRTL();
  const React = require('react');
  const { HomeGuidedWorkflows } = require('../../src/screens/HomeScreen/HomeGuidedWorkflows');
  const navigation = { navigate: jest.fn() };
  const view = rtl.render(React.createElement(HomeGuidedWorkflows, { navigation }));
  return { rtl, view, navigation };
};

describe('Home starter list (HOME-03)', () => {
  it('shows one divided list of five rows, each with a large touch target, and no floating plus', () => {
    const { view } = renderStarters();
    const { StyleSheet } = require('react-native');
    expect(view.getByText('Guided workflows')).toBeTruthy();
    expect(view.getByTestId('home-starters-see-all')).toBeTruthy();
    expect(view.getByTestId('home-guided-workflows')).toBeTruthy();
    for (const id of ['research', 'coding', 'documents', 'agent-team', 'bank-statement']) {
      expect(view.getByTestId(`home-guided-workflows-${id}`)).toBeTruthy();
    }
    expect(view.queryByTestId('global-new-chat-fab')).toBeNull();
    expect(view.queryByTestId('new-chat-fab')).toBeNull();
    expect(view.queryByTestId('floating-add-button')).toBeNull();
    expect(view.queryByText('Ready to start')).toBeNull();

    const row = StyleSheet.flatten(view.getByTestId('home-guided-workflows-start-research').props.style);
    expect(row.minHeight).toBeGreaterThanOrEqual(64);
    expect(row.paddingHorizontal).toBe(12);
    const details = StyleSheet.flatten(view.getByTestId('home-guided-workflows-details-research').props.style);
    expect(details.width).toBeGreaterThanOrEqual(48);
    expect(details.height).toBeGreaterThanOrEqual(48);
  });

  it('explains a blocked row inline and opens the screen that fixes the missing prerequisite', () => {
    const { rtl, view, navigation } = renderBlockedStarters();
    expect(view.getByTestId('home-guided-workflows-missing-research')).toHaveTextContent('Needs: Download and select a model');
    rtl.fireEvent.press(view.getByTestId('home-guided-workflows-start-research'));
    expect(navigation.navigate).not.toHaveBeenCalled();
    rtl.fireEvent.press(view.getByTestId('home-guided-workflows-fix-research'));
    expect(navigation.navigate).toHaveBeenCalledWith('ModelsTab', { initialTab: 'text' });
  });

  it('opens an editable draft on tap, records the recent starter and sends nothing', () => {
    const { rtl, view, navigation } = renderStarters();
    const { useChatStore } = require('../../src/stores/chatStore');
    const { useHomeStarters } = require('../../src/screens/HomeScreen/homeStarterPrefs');
    const { workflowById } = require('../../src/design/guidedWorkflows');
    rtl.fireEvent.press(view.getByTestId('home-guided-workflows-start-research'));
    expect(navigation.navigate).toHaveBeenCalledTimes(1);
    expect(navigation.navigate).toHaveBeenCalledWith('Chat', {
      starter: workflowById('research').starter,
      scopedTools: ['web_search', 'read_url', 'deep_research'],
    });
    expect(useChatStore.getState().conversations).toHaveLength(0);
    expect(useHomeStarters.getState().recents[0]).toBe('research');
  });

  it('shows the expanded detail and required access only on request', () => {
    const { rtl, view } = renderStarters();
    expect(view.queryByTestId('home-guided-workflows-detail-coding')).toBeNull();
    rtl.fireEvent.press(view.getByTestId('home-guided-workflows-details-coding'));
    const detail = view.getByTestId('home-guided-workflows-detail-coding');
    expect(detail).toHaveTextContent(/project folder/);
    expect(detail).toHaveTextContent(/Can use: Modify, Execute/);
    rtl.fireEvent.press(view.getByTestId('home-guided-workflows-details-coding'));
    expect(view.queryByTestId('home-guided-workflows-detail-coding')).toBeNull();
  });
});

describe('Home starters See all sheet (HOME-03)', () => {
  it('searches templates and offers a Clear search action when nothing matches', () => {
    const { rtl, view } = renderStarters();
    rtl.fireEvent.press(view.getByTestId('home-starters-see-all'));
    expect(view.getByTestId('app-sheet-title')).toHaveTextContent('All starters');
    expect(view.getByTestId('home-starters-section-all')).toBeTruthy();
    expect(view.getByTestId('home-starters-all-research')).toBeTruthy();

    rtl.fireEvent.changeText(view.getByTestId('home-starters-search'), 'statement');
    expect(view.getByTestId('home-starters-section-results')).toBeTruthy();
    expect(view.getByTestId('home-starters-results-bank-statement')).toBeTruthy();
    expect(view.queryByTestId('home-starters-results-research')).toBeNull();

    rtl.fireEvent.changeText(view.getByTestId('home-starters-search'), 'no such starter');
    expect(view.getByTestId('home-starters-empty')).toBeTruthy();
    expect(view.queryByTestId('home-starters-section-results')).toBeNull();
    rtl.fireEvent.press(view.getByTestId('home-starters-empty-clear'));
    expect(view.getByTestId('home-starters-section-all')).toBeTruthy();
    expect(view.getByTestId('home-starters-search').props.value).toBe('');
  });

  it('keeps favorites and shows them in their own section', () => {
    const { rtl, view } = renderStarters();
    const { useHomeStarters } = require('../../src/screens/HomeScreen/homeStarterPrefs');
    rtl.fireEvent.press(view.getByTestId('home-starters-see-all'));
    expect(view.queryByTestId('home-starters-section-favorites')).toBeNull();
    rtl.fireEvent.press(view.getByTestId('home-starters-all-fav-coding'));
    expect(useHomeStarters.getState().favorites).toEqual(['coding']);
    expect(view.getByTestId('home-starters-section-favorites')).toBeTruthy();
    expect(view.getByTestId('home-starters-favorites-coding')).toBeTruthy();
    expect(view.getByTestId('home-starters-favorites-start-coding').props.accessibilityState).toMatchObject({ disabled: false });
    expect(view.getByTestId('home-starters-all-fav-coding').props.accessibilityState).toMatchObject({ selected: true });
    rtl.fireEvent.press(view.getByTestId('home-starters-all-fav-coding'));
    expect(view.queryByTestId('home-starters-section-favorites')).toBeNull();
  });

  it('starts a template from See all after the sheet closes, then shows it under Recent', async () => {
    const { rtl, view, navigation } = renderStarters();
    const { workflowById } = require('../../src/design/guidedWorkflows');
    rtl.fireEvent.press(view.getByTestId('home-starters-see-all'));
    rtl.fireEvent.press(view.getByTestId('home-starters-all-start-coding'));
    expect(view.queryByTestId('app-sheet')).toBeNull();
    await rtl.waitFor(() => expect(navigation.navigate).toHaveBeenCalledWith('Chat', {
      starter: workflowById('coding').starter,
      scopedTools: ['coding_task', 'run_code', 'run_checks'],
    }));

    rtl.fireEvent.press(view.getByTestId('home-starters-see-all'));
    expect(view.getByTestId('home-starters-section-recent')).toBeTruthy();
    expect(view.getByTestId('home-starters-recent-coding')).toBeTruthy();
  });

  it('queues a blocked fix from See all until the sheet is closed', async () => {
    const { rtl, view, navigation } = renderBlockedStarters();
    rtl.fireEvent.press(view.getByTestId('home-starters-see-all'));
    rtl.fireEvent.press(view.getByTestId('home-starters-all-fix-research'));
    expect(navigation.navigate).not.toHaveBeenCalled();
    expect(view.queryByTestId('app-sheet')).toBeNull();
    await rtl.waitFor(() => expect(navigation.navigate).toHaveBeenCalledWith('ModelsTab', { initialTab: 'text' }));
    expect(navigation.navigate).toHaveBeenCalledTimes(1);
  });
});
