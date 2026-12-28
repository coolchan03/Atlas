/**
 * Guided workflows host on Home (audit H29): the card is mounted with the real stores, lists the real missing
 * prerequisites, sends the person to the screen that fixes them, and starts a ready workflow in a new chat with
 * its starter text in the message box. Nothing is sent by itself.
 */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

beforeEach(() => {
  installNativeBoundary({ fs: true });
  (globalThis as any).requestAnimationFrame = (cb: () => void) => setTimeout(cb, 0);
  const { useHomeStarters } = require('../../src/screens/HomeScreen/homeStarterPrefs');
  useHomeStarters.setState({ favorites: [], recents: [] });
});

describe('Home guided workflows host', () => {
  it('shows what is missing when there is no text model and opens Models to fix it', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { HomeGuidedWorkflows } = require('../../src/screens/HomeScreen/HomeGuidedWorkflows');
    const { useAppStore } = require('../../src/stores/appStore');
    const { useRemoteServerStore } = require('../../src/stores/remoteServerStore');
    useAppStore.setState({ downloadedModels: [], activeModelId: null });
    useRemoteServerStore.setState({ servers: [], discoveredModels: {}, activeRemoteTextModelId: null });
    const navigation = { navigate: jest.fn() };

    const view = rtl.render(React.createElement(HomeGuidedWorkflows, { navigation }));

    expect(view.getByTestId('home-guided-workflows')).toBeTruthy();
    expect(view.getByText('Guided workflows')).toBeTruthy();
    expect(view.getByTestId('home-guided-workflows-missing-research')).toBeTruthy();
    expect(view.getAllByText('Needs: Download and select a model').length).toBeGreaterThan(0);
    expect(view.getByTestId('home-guided-workflows-start-research').props.accessibilityState).toMatchObject({ disabled: true });
    rtl.fireEvent.press(view.getByTestId('home-guided-workflows-start-research'));
    expect(navigation.navigate).not.toHaveBeenCalled();

    rtl.fireEvent.press(view.getByTestId('home-guided-workflows-fix-research'));
    expect(navigation.navigate).toHaveBeenCalledWith('ModelsTab', { initialTab: 'text' });
  });

  it('starts a ready workflow in a new chat with the starter text to edit', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { HomeGuidedWorkflows } = require('../../src/screens/HomeScreen/HomeGuidedWorkflows');
    const { workflowById } = require('../../src/design/guidedWorkflows');
    const { useAppStore } = require('../../src/stores/appStore');
    useAppStore.setState({ downloadedModels: [{ id: 'm1', name: 'Test model' }], activeModelId: 'm1' });
    const navigation = { navigate: jest.fn() };

    const view = rtl.render(React.createElement(HomeGuidedWorkflows, { navigation }));
    const start = view.getByTestId('home-guided-workflows-start-research');
    expect(start.props.accessibilityState).toMatchObject({ disabled: false });
    expect(view.getByTestId('home-guided-workflows-research')).toBeTruthy();

    rtl.fireEvent.press(start);
    expect(navigation.navigate).toHaveBeenCalledTimes(1);
    expect(navigation.navigate).toHaveBeenCalledWith('Chat', {
      starter: workflowById('research').starter,
      scopedTools: ['web_search', 'read_url', 'deep_research'],
    });
  });

  it('opens Projects when a project is the first missing prerequisite', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { HomeGuidedWorkflows } = require('../../src/screens/HomeScreen/HomeGuidedWorkflows');
    const { useAppStore } = require('../../src/stores/appStore');
    const { useProjectStore } = require('../../src/stores/projectStore');
    useAppStore.setState({ downloadedModels: [{ id: 'm1', name: 'Test model' }], activeModelId: 'm1' });
    useProjectStore.setState({ projects: [] });
    const navigation = { navigate: jest.fn() };

    const view = rtl.render(React.createElement(HomeGuidedWorkflows, { navigation }));
    expect(view.getByTestId('home-guided-workflows-missing-documents')).toBeTruthy();
    rtl.fireEvent.press(view.getByTestId('home-guided-workflows-fix-documents'));
    expect(navigation.navigate).toHaveBeenCalledWith('ProjectsTab');
  });

  it('picks the fix screen from the first missing prerequisite, in order', () => {
    const { guidedWorkflowFixDestination, guidedWorkflowHostState } = require('../../src/screens/HomeScreen/HomeGuidedWorkflows');
    const { workflowById } = require('../../src/design/guidedWorkflows');
    const state = { tools: [], hasModel: true, hasProject: true, agents: 1 };
    expect(guidedWorkflowFixDestination(workflowById('research'), { ...state, hasModel: false })).toBe('ModelsTab');
    // A switched-off tool is not a prerequisite any more, so this workflow needs no trip to Tools.
    expect(guidedWorkflowFixDestination(workflowById('research'), { ...state, tools: [] })).toBeNull();
    expect(guidedWorkflowFixDestination(workflowById('documents'), { ...state, hasProject: false })).toBe('ProjectsTab');
    expect(guidedWorkflowFixDestination(workflowById('agent-team'), state)).toBe('AgentsTab');
    expect(guidedWorkflowFixDestination(workflowById('bank-statement'), state)).toBeNull();

    const fromRemote = guidedWorkflowHostState({
      tools: [], localModelCount: 0, remoteModelCount: 0, activeTextModelId: null, activeRemoteTextModelId: 'remote-1',
      projects: [{ githubRepo: 'owner/repo' }], agents: [{ id: 'a', kind: 'agent' }, { id: 'b', kind: 'pal' }],
    });
    expect(fromRemote).toEqual({ tools: [], hasModel: true, hasProject: true, hasGithubProject: true, agents: 1 });
  });

  it('is mounted on the Home screen with the assistant card', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { HomeScreen } = require('../../src/screens/HomeScreen');
    const navigation = { navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) };

    const view = rtl.render(React.createElement(HomeScreen, { navigation }));

    expect(view.getByTestId('home-guided-workflows-section')).toBeTruthy();
    expect(view.getByTestId('home-guided-workflows')).toBeTruthy();
    expect(view.getByTestId('home-assistant-card')).toBeTruthy();
    // Home has no floating plus: creating a chat stays inside the assistant card.
    expect(view.queryByTestId('global-new-chat-fab')).toBeNull();
    expect(view.queryByTestId('new-chat-fab')).toBeNull();
    for (const id of ['research', 'coding', 'documents', 'agent-team', 'bank-statement']) {
      expect(view.getByTestId(`home-guided-workflows-${id}`)).toBeTruthy();
    }
    view.unmount();
  });
});
