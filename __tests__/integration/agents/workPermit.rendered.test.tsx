/** AG-021 rendered: work permit bar shows permissions, Stop, writable roots, dry-run preview and one-click undo. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

describe('work permit and document controls', () => {
  beforeEach(() => { installNativeBoundary({ fs: true }); delete (globalThis as { atlasHost?: unknown }).atlasHost; });
  afterEach(() => { delete (globalThis as { atlasHost?: unknown }).atlasHost; });

  function seed() {
    const { useChatStore } = require('../../../src/stores/chatStore');
    const { useToolApprovals } = require('../../../src/services/tools/toolApprovals');
    const { useToolApprovalRequests } = require('../../../src/services/tools/toolApprovalRequests');
    const { useToolKillSwitch } = require('../../../src/services/tools/killSwitch');
    const { useWritableRoots, scopeForProject } = require('../../../src/services/tools/writableRoots');
    const { useFileCheckpoints } = require('../../../src/services/checkpoints/fileCheckpoints');
    useChatStore.setState({
      conversations: [{ id: 'chat-1', title: 'Books', projectId: 'proj-books', messages: [] }],
      activeConversationId: 'chat-1',
    });
    useToolApprovals.setState({ allowedByChat: { 'chat-1': ['run_shell'] }, alwaysAllowed: ['write_file'], runGranted: {} });
    useToolApprovalRequests.setState({ pending: [{
      id: 'p1', tool: 'manage_document', risk: 'write', chatId: 'chat-1', inputSummary: 'save plan.txt', allowAlways: true,
      dryRun: 'Change preview for C:/Books/plan.txt:\n+ new line',
    }] });
    useToolKillSwitch.setState({ engaged: false });
    useWritableRoots.setState({ rootsByScope: { [scopeForProject('proj-books')]: ['C:/Projects/Books'] } });
    useFileCheckpoints.setState({ entries: [{ id: 'cp1', at: 1_000_000, path: 'C:/Projects/Books/notes.txt', note: 'Before replace', existed: false, chars: 0 }] });
  }

  it('shows the permit, dry-run preview, roots and undo, and Stop halts tool use', () => {
    seed();
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { ApprovalsPanel } = require('../../../src/workcenter/ApprovalsPanel');
    const { useToolKillSwitch } = require('../../../src/services/tools/killSwitch');
    const screen = render(React.createElement(ApprovalsPanel));

    expect(screen.getByTestId('work-permit-panel')).toHaveTextContent(/Work permit/);
    expect(screen.getByTestId('work-permit-panel')).toHaveTextContent(/Already allowed: run_shell, write_file/);
    expect(screen.getByTestId('work-permit-panel')).toHaveTextContent(/Writable roots for this project: C:\/Projects\/Books/);
    // The permit never mentions Windows elevated actions on Android.
    expect(screen.getByTestId('work-permit-panel')).not.toHaveTextContent(/Windows elevated actions/);
    expect(screen.getByTestId('pending-dryrun-p1')).toHaveTextContent(/Dry-run change preview/);
    expect(screen.getByTestId('pending-dryrun-p1')).toHaveTextContent(/\+ new line/);
    expect(screen.getByTestId('writable-root-0')).toHaveTextContent('C:/Projects/Books');
    expect(screen.getByTestId('document-undo-cp1')).toBeTruthy();

    fireEvent.press(screen.getByTestId('work-permit-stop'));
    expect(useToolKillSwitch.getState().engaged).toBe(true);
    expect(screen.getByTestId('work-permit-release')).toHaveTextContent('Release stop');
    fireEvent.press(screen.getByTestId('work-permit-release'));
    expect(useToolKillSwitch.getState().engaged).toBe(false);
  });

  it('lists Windows elevated actions only on the Windows build', () => {
    seed();
    (globalThis as { atlasHost?: unknown }).atlasHost = {};
    const { render } = requireRTL();
    const React = require('react');
    const { WorkPermitBar } = require('../../../src/workcenter/ApprovalsPanel');
    const screen = render(React.createElement(WorkPermitBar));
    expect(screen.getByTestId('work-permit-panel')).toHaveTextContent(/Windows elevated actions: not allowed/);
  });

  it('adds and removes project writable roots and runs one-click undo', async () => {
    seed();
    const { render, fireEvent, waitFor } = requireRTL();
    const React = require('react');
    const { ApprovalsPanel } = require('../../../src/workcenter/ApprovalsPanel');
    const { useWritableRoots, scopeForProject } = require('../../../src/services/tools/writableRoots');
    const screen = render(React.createElement(ApprovalsPanel));

    fireEvent.changeText(screen.getByTestId('writable-root-input'), 'D:\\Reports');
    fireEvent.press(screen.getByTestId('writable-root-add'));
    expect(useWritableRoots.getState().rootsByScope[scopeForProject('proj-books')]).toEqual(['C:/Projects/Books', 'D:/Reports']);
    fireEvent.press(screen.getByTestId('writable-root-remove-1'));
    expect(useWritableRoots.getState().rootsByScope[scopeForProject('proj-books')]).toEqual(['C:/Projects/Books']);

    fireEvent.press(screen.getByTestId('document-undo-cp1'));
    await waitFor(() => expect(screen.getByTestId('document-undo-note')).toHaveTextContent(/Removed C:\/Projects\/Books\/notes\.txt/));
  });
});
