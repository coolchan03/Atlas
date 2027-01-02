/** AG-01: compact agent intro rows, independently scrollable sheets, and the urgent approval bar. */
import { installNativeBoundary, requireRTL } from '../../../harness/nativeBoundary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

function seedChat() {
  const { useChatStore } = require('../../../../src/stores/chatStore');
  const { useWritableRoots, scopeForProject } = require('../../../../src/services/tools/writableRoots');
  const { useToolApprovalRequests } = require('../../../../src/services/tools/toolApprovalRequests');
  const { useLongRuns } = require('../../../../src/longrun/store');
  const { useBookRuns } = require('../../../../src/book/bookRun');
  useChatStore.setState({
    conversations: [{ id: 'chat-agent', title: 'Plan a trip', projectId: 'proj-books', messages: [], agentMode: true }],
    activeConversationId: 'chat-agent',
  });
  useWritableRoots.setState({ rootsByScope: {} });
  useToolApprovalRequests.setState({ pending: [] });
  useLongRuns.setState({ jobs: [] });
  useBookRuns.setState({ runs: [] });
  return { scopeForProject };
}

describe('AgentChatIntro (AG-01)', () => {
  beforeEach(() => { installNativeBoundary({ fs: true }); delete (globalThis as { atlasHost?: unknown }).atlasHost; seedChat(); });
  afterEach(() => { jest.clearAllMocks(); });

  it('shows the project folder once, one expandable help link, and one line each for permissions and saved runs', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { AgentChatIntro } = require('../../../../src/screens/ChatScreen/AgentChatIntro');
    const onChangeProject = jest.fn();
    const view = render(React.createElement(AgentChatIntro, {
      mode: 'agent', starter: 'Find three invoices', projectName: 'Books', onChangeProject,
    }));
    expect(view.getByTestId('agent-chat-intro')).toBeTruthy();
    expect(view.getByTestId('agent-project-folder')).toHaveTextContent('Project: Books');
    expect(view.queryAllByText('Permissions · Ask before changes')).toHaveLength(1);
    expect(view.queryAllByText('Resume saved run')).toHaveLength(1);
    expect(view.getByTestId('agent-what-can-it-do')).toHaveTextContent('What can this agent do?');
    // The old stacked cards are gone: nothing is rendered inline until a sheet is opened.
    expect(view.queryByTestId('work-permit-panel')).toBeNull();
    expect(view.queryByTestId('agent-computer-card')).toBeNull();
    expect(view.queryByTestId('longrun-entry-card')).toBeNull();
    expect(view.queryByTestId('long-tasks-panel')).toBeNull();
    fireEvent.press(view.getByTestId('agent-project-folder'));
    expect(onChangeProject).toHaveBeenCalledTimes(1);
  });

  it('opens one scrollable help sheet with the single explanation and required access', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { AgentChatIntro } = require('../../../../src/screens/ChatScreen/AgentChatIntro');
    const view = render(React.createElement(AgentChatIntro, { mode: 'agent', starter: 'Send this to WhatsApp: hello', projectName: 'Books' }));
    expect(view.queryByTestId('agent-help-scroll')).toBeNull();
    fireEvent.press(view.getByTestId('agent-what-can-it-do'));
    const scroll = view.getByTestId('agent-help-scroll');
    expect(scroll).toBeTruthy();
    expect(view.getByTestId('agent-required-access')).toBeTruthy();
    // One explanation only: the Android scope text appears once, inside the sheet.
    expect(view.queryAllByText(/Android cannot control other installed apps|Agent mode on Android/i).length).toBe(1);
    expect(view.getByTestId('agent-android-scope')).toBeTruthy();
  });

  it('opens the permissions sheet with a scrollable work permit and 30 writable folders', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { AgentChatIntro } = require('../../../../src/screens/ChatScreen/AgentChatIntro');
    const { useWritableRoots, scopeForProject } = require('../../../../src/services/tools/writableRoots');
    const roots = Array.from({ length: 30 }, (_, i) => `C:/Projects/Books/folder-${i + 1}`);
    useWritableRoots.setState({ rootsByScope: { [scopeForProject('proj-books')]: roots } });
    const view = render(React.createElement(AgentChatIntro, { mode: 'agent', projectName: 'Books' }));
    fireEvent.press(view.getByTestId('agent-permissions-row'));
    const scroll = view.getByTestId('agent-permissions-scroll');
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(view.getByTestId('work-permit-panel')).toHaveTextContent(/Writable roots for this project: C:\/Projects\/Books\/folder-1/);
    expect(view.getByTestId('writable-root-0')).toHaveTextContent('C:/Projects/Books/folder-1');
    expect(view.getByTestId('writable-root-29')).toHaveTextContent('C:/Projects/Books/folder-30');
    expect(view.getByTestId('work-permit-panel')).not.toHaveTextContent(/Windows elevated actions/);
    expect(view.getByTestId('work-permit-stop')).toBeTruthy();
  });

  it('opens the saved-run sheet with the long-run card and long-task settings in their own scroll view', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { AgentChatIntro } = require('../../../../src/screens/ChatScreen/AgentChatIntro');
    const view = render(React.createElement(AgentChatIntro, { mode: 'agent', starter: 'Summarize every file', projectName: 'Books' }));
    fireEvent.press(view.getByTestId('agent-saved-run-row'));
    const scroll = view.getByTestId('agent-saved-run-scroll');
    expect(scroll).toBeTruthy();
    expect(view.getByTestId('longrun-entry-card')).toBeTruthy();
    expect(view.getByTestId('long-tasks-panel')).toBeTruthy();
    expect(view.getByTestId('longrun-entry-active')).toHaveTextContent(/No long runs yet/);
  });

  it('shows a saved long run with its resume action in the saved-run sheet', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { AgentChatIntro } = require('../../../../src/screens/ChatScreen/AgentChatIntro');
    const { useLongRuns } = require('../../../../src/longrun/store');
    useLongRuns.setState({
      jobs: [{
        id: 'l1', instruction: 'Summarize every invoice', units: [{ id: 'u1', name: 'a.pdf', path: 'p', chars: 1 }], results: {},
        posted: [], status: 'paused', conversationId: 'chat-agent', progressMessageId: 'm', startedAt: 1,
      }] as never,
    });
    const view = render(React.createElement(AgentChatIntro, { mode: 'agent', starter: 'Summarize every invoice', projectName: 'Books' }));
    fireEvent.press(view.getByTestId('agent-saved-run-row'));
    expect(view.getByTestId('agent-saved-run-scroll')).toBeTruthy();
    expect(view.getByTestId('longrun-entry-active')).toHaveTextContent(/1 paused/);
    expect(view.getByTestId('long-task-longrun-resume-l1')).toBeTruthy();
  });
});

describe('ApprovalAlertBar (AG-01)', () => {
  beforeEach(() => { installNativeBoundary({ fs: true }); seedChat(); });

  it('stays visible while an approval is waiting and opens the approvals sheet with Stop reachable', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { useToolApprovalRequests } = require('../../../../src/services/tools/toolApprovalRequests');
    const { ApprovalAlertBar } = require('../../../../src/screens/ChatScreen/ApprovalAlertBar');
    const empty = render(React.createElement(ApprovalAlertBar));
    expect(empty.queryByTestId('chat-urgent-approval')).toBeNull();
    empty.unmount();

    useToolApprovalRequests.setState({ pending: [{
      id: 'p1', tool: 'manage_document', risk: 'write', chatId: 'chat-agent', inputSummary: 'save plan.txt', allowAlways: true,
      dryRun: 'Change preview for C:/Books/plan.txt:\n+ new line',
    }] });
    const view = render(React.createElement(ApprovalAlertBar));
    expect(view.getByTestId('chat-urgent-approval')).toHaveTextContent(/Approval needed · 1 waiting/);
    expect(view.getByText('Approval needed · 1 waiting').props.accessibilityLiveRegion).toBe('polite');
    fireEvent.press(view.getByTestId('chat-urgent-approval'));
    expect(view.getByTestId('chat-approvals-scroll')).toBeTruthy();
    expect(view.getByTestId('pending-approval-p1')).toHaveTextContent(/manage_document/);
    expect(view.getByTestId('pending-dryrun-p1')).toHaveTextContent(/\+ new line/);
    expect(view.getByTestId('work-permit-stop')).toBeTruthy();
  });
});
