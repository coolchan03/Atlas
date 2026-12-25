/**
 * Blueprint C04: working, paused and failure surfaces show Shelly beside the plain status text.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { ChatHeader } from '../../../src/screens/ChatScreen/ChatScreenComponents';
import { LiveProgressPanel, RunSummaryCard } from '../../../src/components/LiveProgressPanel';
import { AgentStatusBanner } from '../../../src/components/AgentStatusBanner';
import { ComposerReplyControl } from '../../../src/screens/ChatScreen/ChatMessageArea';
import { getTheme } from '../../../src/theme';

function renderHeader(activeConversation: any) {
  const theme = getTheme('light');
  return render(
    <ChatHeader
      styles={{} as any}
      colors={theme.colors as any}
      activeConversation={activeConversation}
      activeProject={null}
      navigation={{ goBack: jest.fn() } as any}
      onOpenModels={jest.fn()}
      setShowSettingsPanel={jest.fn()}
      setShowProjectSelector={jest.fn()}
    />
  );
}

describe('Shelly on chat surfaces', () => {
  it('uses Shelly art in the Agent mode and Coding mode banners', () => {
    const coding = renderHeader({ title: 'Fix it', kind: 'coding' });
    expect(coding.getByTestId('coding-mode-shelly-art')).toBeTruthy();
    expect(coding.getByTestId('coding-mode-banner')).toBeTruthy();
    coding.unmount();

    const agent = renderHeader({ title: 'Do it', agentMode: true });
    expect(agent.getByTestId('agent-mode-shelly-art')).toBeTruthy();
    expect(agent.getByTestId('agent-mode-banner')).toBeTruthy();
  });

  it('shows a status badge with plain text and active-step detail on live runs', () => {
    const live = require('../../../src/services/progress/liveProgress');
    live.beginRun('chat-status');
    const stepId = live.startStep('chat-status', 'Writing src/report.ts');
    live.setStepDetail('chat-status', stepId, 'Writing src/report.ts · 42 characters');
    const view = render(<LiveProgressPanel runKey="chat-status" />);
    expect(view.getByTestId('live-progress-status-label')).toHaveTextContent('Writing');
    expect(view.getByTestId('live-progress-status-detail')).toHaveTextContent('Writing src/report.ts · 42 characters');
    live.endStep('chat-status', stepId, { ok: false, why: 'file is locked' });
    live.endRun('chat-status');

    const summary = render(<RunSummaryCard runKey="chat-status" />);
    expect(summary.getByTestId('shelly-alert-art')).toBeTruthy();
    expect(summary.queryByTestId('shelly-celebrate-art')).toBeNull();
  });

  it('shows one small pause or resume action in the composer, without a second status card', () => {
    const { pauseReply, resumeReply } = require('../../../src/workcenter/replyControl');
    resumeReply('chat-paused');
    pauseReply('chat-paused');
    const paused = render(<ComposerReplyControl chatId="chat-paused" generating={false} />);
    expect(paused.getByTestId('reply-control')).toBeTruthy();
    expect(paused.getByTestId('reply-resume')).toBeTruthy();
    expect(paused.queryByTestId('composer-reply-status')).toBeNull();
    resumeReply('chat-paused');
    paused.unmount();

    const working = render(<ComposerReplyControl chatId="chat-working" generating />);
    expect(working.getByTestId('reply-control')).toBeTruthy();
    expect(working.getByTestId('reply-pause')).toBeTruthy();
    expect(working.queryByTestId('composer-reply-status-label')).toBeNull();
  });

  it('shows Shelly art in the agent status banner while work is active and after stop', () => {
    const { agentActivity } = require('../../../src/services/agentActivity');
    const banner = render(<AgentStatusBanner />);
    expect(banner.queryByTestId('agent-status')).toBeNull();
    const id = agentActivity.begin({ area: 'code', tool: 'run_code', summary: 'Run tests' });
    banner.rerender(<AgentStatusBanner />);
    expect(banner.getByTestId('agent-status-art')).toBeTruthy();
    expect(banner.getByText(/Atlantis is working: Run tests/)).toBeTruthy();
    fireEvent.press(banner.getByTestId('agent-stop'));
    expect(banner.getByText(/will not browse or run code for two minutes/)).toBeTruthy();
    agentActivity.end(id);
    // Clean up the two-minute cooldown for later tests by ending the active record only.
  });
});
