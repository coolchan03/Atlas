/** Tools > Web search: Agent Reach card shows phone guidance and checks the Windows CLI status. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

beforeEach(() => {
  installNativeBoundary({ fs: true });
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
});

afterEach(() => {
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
});

it('shows the in-app channels and phone guidance without a status button off Windows', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { AgentReachCard } = require('../../../src/components/AgentReachCard');
  const view = rtl.render(React.createElement(AgentReachCard));
  expect(view.getByTestId('agent-reach-card')).toBeTruthy();
  expect(String(view.getByTestId('agent-reach-mode').props.children)).toContain('web, github, youtube, v2ex and bilibili');
  expect(String(view.getByTestId('agent-reach-mode').props.children)).toContain('agent-reach.ai/mcp/');
  expect(view.getByTestId('agent-reach-open-mcp')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('agent-reach-open-mcp'));
  expect(view.queryByTestId('agent-reach-check')).toBeNull();
  view.unmount();
});

it('checks the Agent-Reach CLI on Windows and shows the result', async () => {
  const ext = jest.fn().mockResolvedValue({ available: true, channels: ['reddit'], raw: 'reddit: ready' });
  (globalThis as { atlasHost?: unknown }).atlasHost = { ext };
  const rtl = requireRTL();
  const React = require('react');
  const { AgentReachCard } = require('../../../src/components/AgentReachCard');
  const view = rtl.render(React.createElement(AgentReachCard));
  rtl.fireEvent.press(view.getByTestId('agent-reach-check'));
  await rtl.waitFor(() => expect(String(view.getByTestId('agent-reach-status').props.children)).toMatch(/CLI is installed/));
  expect(view.queryByTestId('agent-reach-cli-wait')).toBeNull();
  expect(ext).toHaveBeenCalledWith('agentReach:status', {});
  view.unmount();
});

it('lists sign-in channel login states on Windows, hides unknown names and never shows a channel as ready early', async () => {
  const ext = jest.fn().mockResolvedValue({
    available: true, installed: true, channels: ['reddit', 'linkedin', 'twitter'], raw: 'reddit: token=leaksecret',
    channelStates: [
      { id: 'reddit', state: 'signed-in' },
      { id: 'linkedin', state: 'needs-login' },
      { id: 'twitter', state: 'unknown' },
      { id: 'web', state: 'signed-in' },
      { id: 'myspace', state: 'signed-in' },
    ],
  });
  (globalThis as { atlasHost?: unknown }).atlasHost = { ext };
  const rtl = requireRTL();
  const React = require('react');
  const { AgentReachCard } = require('../../../src/components/AgentReachCard');
  const view = rtl.render(React.createElement(AgentReachCard));
  expect(String(view.getByTestId('agent-reach-cli-wait').props.children)).toMatch(/not checked yet/i);
  expect(view.queryByTestId('agent-reach-channel-list')).toBeNull();
  rtl.fireEvent.press(view.getByTestId('agent-reach-check'));
  await rtl.waitFor(() => expect(view.getByTestId('agent-reach-channel-list')).toBeTruthy());
  expect(String(view.getByTestId('agent-reach-channel-reddit').props.children)).toBe('Reddit: signed in');
  expect(String(view.getByTestId('agent-reach-channel-linkedin').props.children)).toBe('LinkedIn: needs login');
  expect(String(view.getByTestId('agent-reach-channel-twitter').props.children)).toBe('X (Twitter): login state not reported (experimental)');
  expect(view.queryByTestId('agent-reach-channel-web')).toBeNull();
  expect(view.queryByTestId('agent-reach-channel-myspace')).toBeNull();
  expect(String(view.getByTestId('agent-reach-status').props.children)).toMatch(/CLI is installed/);
  expect(JSON.stringify(view.toJSON())).not.toContain('leaksecret');
  expect(String(view.getByTestId('agent-reach-in-app').props.children)).toMatch(/Ready on this device now/);
  view.unmount();
});

it('reports when the CLI is not installed or did not list channels, without claiming sign-in channels are ready', async () => {
  const ext = jest.fn().mockResolvedValue({ available: false, installed: false, message: 'Agent-Reach CLI is not installed on this PC. Run agent-reach setup.' });
  (globalThis as { atlasHost?: unknown }).atlasHost = { ext };
  const rtl = requireRTL();
  const React = require('react');
  const { AgentReachCard } = require('../../../src/components/AgentReachCard');
  const view = rtl.render(React.createElement(AgentReachCard));
  rtl.fireEvent.press(view.getByTestId('agent-reach-check'));
  await rtl.waitFor(() => expect(String(view.getByTestId('agent-reach-status').props.children)).toMatch(/not installed/));
  expect(view.queryByTestId('agent-reach-channel-list')).toBeNull();
  expect(view.queryByTestId('agent-reach-no-channel-list')).toBeNull();
  expect(String(view.getByTestId('agent-reach-in-app').props.children)).toContain('Web, GitHub, YouTube, V2EX, Bilibili');

  ext.mockResolvedValue({ available: false, installed: true, message: 'answered with code 2' });
  rtl.fireEvent.press(view.getByTestId('agent-reach-check'));
  await rtl.waitFor(() => expect(String(view.getByTestId('agent-reach-status').props.children)).toMatch(/did not report channel status/));
  expect(view.getByTestId('agent-reach-no-channel-list')).toBeTruthy();
  expect(String(view.getByTestId('agent-reach-no-channel-list').props.children)).toMatch(/agent-reach channels/);
  view.unmount();
});

it('shows a plain message when the desktop helper cannot answer', async () => {
  const ext = jest.fn().mockRejectedValue(new Error('helper offline'));
  (globalThis as { atlasHost?: unknown }).atlasHost = { ext };
  const rtl = requireRTL();
  const React = require('react');
  const { AgentReachCard } = require('../../../src/components/AgentReachCard');
  const view = rtl.render(React.createElement(AgentReachCard));
  rtl.fireEvent.press(view.getByTestId('agent-reach-check'));
  await rtl.waitFor(() => expect(String(view.getByTestId('agent-reach-status').props.children)).toBe('helper offline'));
  expect(view.queryByTestId('agent-reach-channel-list')).toBeNull();
  view.unmount();
});
