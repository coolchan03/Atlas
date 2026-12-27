/** Agents screen cleanup card: removes duplicates, shows the result, and links differing sync conflicts to Storage. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const mockGo = jest.fn();
jest.mock('../../../src/shell/destinations', () => ({
  go: (...args: unknown[]) => mockGo(...args),
}));

const at = '2026-01-01T00:00:00.000Z';
const agent = (over: Record<string, unknown>) => ({
  id: 'acc-a', name: 'Accountant', description: 'Keeps books', systemPrompt: 'Keep the books exact.',
  createdAt: at, updatedAt: at, ...over,
});

beforeEach(() => {
  installNativeBoundary({ fs: true });
  mockGo.mockClear();
});

function setupStore(over: Record<string, unknown>) {
  const { useAgentStore } = require('../../../src/stores/agentStore');
  useAgentStore.setState({ activeAgentId: null, archivedAgents: {}, ...over });
  return useAgentStore;
}

it('shows duplicate copies, removes them and keeps the result sentence visible', () => {
  const rtl = requireRTL();
  const React = require('react');
  const store = setupStore({
    agents: [
      agent({ id: 'acc-a', createdAt: '2026-01-01T00:00:00.000Z' }),
      agent({ id: 'acc-b', createdAt: '2026-02-01T00:00:00.000Z' }),
    ],
  });
  const { AgentCleanupCard } = require('../../../src/shell/AgentCleanupCard');
  const view = rtl.render(React.createElement(AgentCleanupCard));
  expect(view.getByTestId('agent-cleanup-card')).toBeTruthy();
  expect(String(view.getByTestId('agent-cleanup-summary').props.children)).toContain('1 duplicate agent copy');
  rtl.fireEvent.press(view.getByTestId('agent-cleanup-run'));
  expect(store.getState().agents.map((item: any) => item.id)).toEqual(['acc-a']);
  expect(String(view.getByTestId('agent-cleanup-result').props.children)).toContain('Removed 1 duplicate agent');
  view.unmount();
});

it('links a differing sync conflict copy to Sync conflicts and hides the cleanup button', () => {
  const rtl = requireRTL();
  const React = require('react');
  setupStore({
    agents: [
      agent({ id: 'accountant' }),
      agent({ id: 'accountant-peer-ab12', name: 'Accountant (sync conflict)', systemPrompt: 'Different rules.' }),
    ],
  });
  const { AgentCleanupCard } = require('../../../src/shell/AgentCleanupCard');
  const view = rtl.render(React.createElement(AgentCleanupCard));
  expect(view.queryByTestId('agent-cleanup-run')).toBeNull();
  expect(String(view.getByTestId('agent-cleanup-conflicts-summary').props.children)).toContain('1 sync conflict copy differs');
  rtl.fireEvent.press(view.getByTestId('agent-cleanup-conflicts'));
  expect(mockGo).toHaveBeenCalledWith('StorageSettings', { section: 'conflicts' });
  view.unmount();
});

it('renders nothing when there are no duplicates or conflicts', () => {
  const rtl = requireRTL();
  const React = require('react');
  setupStore({ agents: [agent({ id: 'solo' })] });
  const { AgentCleanupCard } = require('../../../src/shell/AgentCleanupCard');
  const view = rtl.render(React.createElement(AgentCleanupCard));
  expect(view.queryByTestId('agent-cleanup-card')).toBeNull();
  view.unmount();
});
