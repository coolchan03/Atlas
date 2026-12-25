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
  expect(ext).toHaveBeenCalledWith('agentReach:status', {});
  view.unmount();
});
