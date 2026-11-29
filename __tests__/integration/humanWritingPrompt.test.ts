/**
 * "Write like a person" is in every agent's system prompt by default, as the app builds it for a chat, and the switch in Settings turns it off.
 * Real agent, chat and settings stores; only the phone's storage is the boundary.
 */
import { installNativeBoundary } from '../harness/nativeBoundary';

beforeEach(() => { jest.resetModules(); installNativeBoundary({ fs: true }); });

function prompt(agentId: string | null, aiStyle?: Record<string, unknown>): string {
  const { useAgentStore } = require('../../src/stores/agentStore');
  const { useAppStore } = require('../../src/stores/appStore');
  const { resolveAgentPrompt } = require('../../src/services/agentPrompt');
  useAgentStore.setState({ activeAgentId: agentId });
  useAppStore.getState().updateSettings({ aiStyle });
  return resolveAgentPrompt(undefined, 'Be helpful');
}
const MARK = 'Write like a person, not a template.';

it('is in the system prompt of every built-in agent and of a chat with no agent', () => {
  const { DEFAULT_AGENTS } = require('../../src/stores/agentStore');
  for (const a of DEFAULT_AGENTS) expect(prompt(a.id)).toContain(MARK);
  expect(prompt(null)).toContain(MARK);
  expect(DEFAULT_AGENTS.length).toBeGreaterThan(10);
});

it('goes away when the person turns it off, and the rule about facts stays', () => {
  const off = prompt('writer', { humanWriting: false });
  expect(off).not.toContain(MARK);
  expect(off).toContain('Never invent names, numbers, dates, quotes, links or sources.');
  expect(prompt('writer', { humanWriting: true })).toContain(MARK);
});
