/**
 * Blueprint C03: the Home assistant card names the active assistant, shows only real status, and starts work in one tap.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

describe('HomeAssistantCard', () => {
  beforeEach(() => {
    installNativeBoundary({ fs: true });
  });

  afterEach(() => {
    const { useAgentStore } = require('../../../src/stores/agentStore');
    useAgentStore.setState({ activeAgentId: null });
  });

  it('shows Shelly ready with launch actions and a continue button when recent work exists', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { HomeAssistantCard } = require('../../../src/assistant/HomeAssistantCard');
    const onChat = jest.fn();
    const onAgent = jest.fn();
    const onCode = jest.fn();
    const onContinue = jest.fn();
    const screen = render(React.createElement(HomeAssistantCard, {
      onChat, onAgent, onCode, onContinue, continueLabel: 'Fix the build',
    }));

    expect(screen.getByTestId('home-assistant-card')).toBeTruthy();
    expect(screen.getByTestId('home-assistant-art')).toBeTruthy();
    expect(screen.getByText('Shelly')).toBeTruthy();
    expect(screen.getByText('Your assistant')).toBeTruthy();
    expect(screen.getByTestId('home-assistant-status-label')).toHaveTextContent('Ready');
    expect(screen.getByText('Continue: Fix the build')).toBeTruthy();

    fireEvent.press(screen.getByTestId('home-assistant-chat'));
    fireEvent.press(screen.getByTestId('home-assistant-agent'));
    fireEvent.press(screen.getByTestId('home-assistant-code'));
    fireEvent.press(screen.getByTestId('home-assistant-continue'));
    expect(onChat).toHaveBeenCalledTimes(1);
    expect(onAgent).toHaveBeenCalledTimes(1);
    expect(onCode).toHaveBeenCalledTimes(1);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('shows working only while a real tool call is active, with its summary', () => {
    const { render } = requireRTL();
    const React = require('react');
    const { HomeAssistantCard } = require('../../../src/assistant/HomeAssistantCard');
    const { agentActivity } = require('../../../src/services/agentActivity');
    const id = agentActivity.begin({ area: 'code', tool: 'run_code', summary: 'Running the test suite' });
    try {
      const screen = render(React.createElement(HomeAssistantCard, {
        onChat: jest.fn(), onAgent: jest.fn(), onCode: jest.fn(),
      }));
      expect(screen.getByTestId('home-assistant-status-label')).toHaveTextContent('Working');
      expect(screen.getByText('Running the test suite')).toBeTruthy();
    } finally {
      agentActivity.end(id);
    }
  });

  it('names the active agent when one is chosen', () => {
    const { useAgentStore } = require('../../../src/stores/agentStore');
    useAgentStore.setState({ activeAgentId: 'coder' });
    const { render } = requireRTL();
    const React = require('react');
    const { HomeAssistantCard } = require('../../../src/assistant/HomeAssistantCard');
    const screen = render(React.createElement(HomeAssistantCard, {
      onChat: jest.fn(), onAgent: jest.fn(), onCode: jest.fn(),
    }));
    expect(screen.getByText('Coder')).toBeTruthy();
    expect(screen.getByText('Active agent')).toBeTruthy();
    expect(screen.getAllByTestId('home-assistant-art').length).toBeGreaterThan(0);
  });
});
