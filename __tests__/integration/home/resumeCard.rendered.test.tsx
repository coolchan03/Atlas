/**
 * "Resume where you left off" card on Home: hidden when nothing needs attention, shows real paused/failed
 * work and in-progress applications, runs Work center resume/retry controls only on tap, opens the owning
 * screen otherwise, and never shows a private chat title.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('../../../src/workcenter/actions', () => ({
  runWorkItemAction: jest.fn(async () => ({ note: 'Resumed from the last checkpoint.' })),
}));

const NOW = 2_000_000;

function resetStores() {
  const { useExecutionLedger } = require('../../../src/execution');
  const { useTeamStore } = require('../../../src/teams/store');
  const { useRoleRunState } = require('../../../src/roles/roleStore');
  const { useTasks } = require('../../../src/tasks/taskRegistry');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { useDownloadStore } = require('../../../src/stores/downloadStore');
  const { useJobAssistant } = require('../../../src/jobs/assistant/assistantStore');
  const { useOvernight } = require('../../../src/overnight/overnight');
  const { useSchedule } = require('../../../src/schedule/store');
  const { useOfflineSendQueue } = require('../../../src/services/chat/offlineSendQueue');
  useExecutionLedger.setState({ jobs: [], approvals: {}, ready: true });
  useTeamStore.setState({ teams: [], runs: {} });
  useRoleRunState.setState({ state: null });
  useTasks.setState({ tasks: [] });
  useChatStore.setState({ conversations: [], activeConversationId: null });
  useProjectStore.setState({ projects: [] });
  useDownloadStore.setState({ downloads: {}, downloadIdIndex: {} });
  useJobAssistant.setState({ packets: {} });
  useOvernight.setState({ status: 'idle', plan: [], steps: [] });
  useSchedule.setState({ tasks: [] });
  useOfflineSendQueue.setState({ items: [] });
}

function seedWork() {
  const { makeJob } = require('../../../src/execution/ledgerCore');
  const { useExecutionLedger } = require('../../../src/execution');
  const paused = { ...makeJob({ id: 'paused1', kind: 'longrun', title: 'Summarise lease' }, NOW - 50), status: 'paused', updatedAt: NOW - 1 };
  const failed = { ...makeJob({ id: 'failed1', kind: 'goal', title: 'Send invoice' }, NOW - 50), status: 'failed', error: 'Mailbox is not connected', updatedAt: NOW - 2 };
  const done = { ...makeJob({ id: 'done1', kind: 'longrun', title: 'Old result' }, NOW - 50), status: 'done', updatedAt: NOW - 3 };
  useExecutionLedger.setState({ jobs: [paused, failed, done], approvals: {}, ready: true });
}

function seedPacket(patch: Record<string, unknown> = {}) {
  const { useJobAssistant } = require('../../../src/jobs/assistant/assistantStore');
  const packet = {
    jobId: 'j1', jobTitle: 'Cashier', company: 'Corner Shop', status: 'needs_answers',
    questions: [], pageQuestions: [], filledFields: [], createdAt: NOW, updatedAt: NOW - 10, ...patch,
  };
  useJobAssistant.setState((state: any) => ({ packets: { ...state.packets, [packet.jobId]: packet } }));
}

function renderCard(navigation = { navigate: jest.fn() }) {
  const { render } = requireRTL();
  const React = require('react');
  const { ResumeCard } = require('../../../src/screens/HomeScreen/components/ResumeCard');
  return { view: render(React.createElement(ResumeCard, { navigation, focused: true })), navigation };
}

beforeEach(async () => {
  installNativeBoundary({ fs: true });
  resetStores();
  const { resetGenerationCheckpointForTests } = require('../../../src/services/generationCheckpoint');
  await resetGenerationCheckpointForTests();
});

afterEach(async () => {
  const { resetGenerationCheckpointForTests } = require('../../../src/services/generationCheckpoint');
  await resetGenerationCheckpointForTests();
});

describe('ResumeCard', () => {
  it('is hidden when there is nothing to resume', () => {
    const { view } = renderCard();
    expect(view.queryByTestId('home-resume')).toBeNull();
  });

  it('shows paused and failed work plus an unfinished application, and opens the owning screen', () => {
    seedWork();
    seedPacket();
    const { view, navigation } = renderCard();
    expect(view.getByTestId('home-resume')).toBeTruthy();
    expect(view.getByTestId('home-resume-title-work-job-paused1')).toHaveTextContent('Summarise lease');
    expect(view.getByTestId('home-resume-action-work-job-paused1')).toHaveTextContent('Resume');
    expect(view.getByTestId('home-resume-title-work-job-failed1')).toHaveTextContent('Send invoice');
    expect(view.getByTestId('home-resume-action-work-job-failed1')).toHaveTextContent('Retry');
    expect(view.getByTestId('home-resume-title-job-j1')).toHaveTextContent('Application: Cashier at Corner Shop');
    expect(view.getByTestId('home-resume-action-job-j1')).toHaveTextContent('Continue');
    // Work details and error text are not copied into the Home preview.
    expect(JSON.stringify(view.toJSON())).not.toContain('Mailbox is not connected');

    const { fireEvent } = requireRTL();
    fireEvent.press(view.getByTestId('home-resume-action-job-j1'));
    expect(navigation.navigate).toHaveBeenCalledWith('Jobs', undefined);
    fireEvent.press(view.getByTestId('home-resume-work-center'));
    expect(navigation.navigate).toHaveBeenCalledWith('WorkCenter');
  });

  it('runs the existing Work center control on Resume or Retry and shows its note', async () => {
    seedWork();
    const { view } = renderCard();
    const { fireEvent, waitFor } = requireRTL();
    const { runWorkItemAction } = require('../../../src/workcenter/actions');

    fireEvent.press(view.getByTestId('home-resume-action-work-job-paused1'));
    await waitFor(() => expect(runWorkItemAction).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-paused1' }), 'resume'));
    await waitFor(() => expect(view.getByTestId('home-resume-note')).toHaveTextContent('Resumed from the last checkpoint.'));

    fireEvent.press(view.getByTestId('home-resume-action-work-job-failed1'));
    await waitFor(() => expect(runWorkItemAction).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-failed1' }), 'retry'));
  });

  it('shows one row for a chat with several unfinished turns, and tapping it opens the chat', () => {
    const { makeJob } = require('../../../src/execution/ledgerCore');
    const { useExecutionLedger } = require('../../../src/execution');
    const { useChatStore } = require('../../../src/stores/chatStore');
    const turn = (id: string, at: number) => ({ ...makeJob({ id, kind: 'chat', title: 'Chat: build a test site', owner: { chatId: 'c1' } }, at), status: 'paused', updatedAt: at });
    useChatStore.setState({ conversations: [{ id: 'c1', title: 'Build a test site', messages: [] }] });
    useExecutionLedger.setState({ jobs: [turn('chat:c1:a', NOW - 30), turn('chat:c1:b', NOW - 20)], approvals: {}, ready: true });
    const { view, navigation } = renderCard();
    expect(view.getAllByText('Build a test site')).toHaveLength(1);
    expect(view.getByText('Chat · Paused')).toBeTruthy();
    const { fireEvent } = requireRTL();
    fireEvent.press(view.getByTestId('home-resume-open-chat-c1'));
    expect(navigation.navigate).toHaveBeenCalledWith('Chat', { conversationId: 'c1' });
  });

  it('shows the first three items and expands the rest on Show all', () => {
    for (let i = 1; i <= 4; i += 1) seedPacket({ jobId: `j${i}`, jobTitle: `Role ${i}`, updatedAt: NOW - i });
    const { view } = renderCard();
    const { fireEvent } = requireRTL();
    expect(view.queryByTestId('home-resume-item-job-j4')).toBeNull();
    expect(view.getByTestId('home-resume-toggle')).toHaveTextContent('Show all 4');
    fireEvent.press(view.getByTestId('home-resume-toggle'));
    expect(view.getByTestId('home-resume-item-job-j4')).toBeTruthy();
    expect(view.getByTestId('home-resume-toggle')).toHaveTextContent('Show fewer');
  });

  it('hides the chat title for a private chat with an unfinished reply', async () => {
    const { useChatStore } = require('../../../src/stores/chatStore');
    const { saveGenerationCheckpoint } = require('../../../src/services/generationCheckpoint');
    useChatStore.setState({
      conversations: [{ id: 'c-secret', title: 'Secret divorce notes', isPrivate: true, messages: [] }],
    });
    await saveGenerationCheckpoint({ chatId: 'c-secret', promptChars: 12 });
    const { view } = renderCard();
    const { waitFor } = requireRTL();
    await waitFor(() => expect(view.getByTestId('home-resume-item-chat-c-secret')).toBeTruthy());
    expect(view.getByTestId('home-resume-title-chat-c-secret')).toHaveTextContent('Unfinished reply');
    expect(JSON.stringify(view.toJSON())).not.toContain('Secret divorce notes');
  });
});
