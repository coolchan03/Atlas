/** Agents and Atlas workspace polish: search clear, busy/disabled state and live status. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

const mockNavigate = jest.fn();
const mockGo = jest.fn();
const mockInstallStarter = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => false, getParent: () => ({ navigate: mockNavigate }) }),
}));
jest.mock('../../src/shell/destinations', () => ({
  ...jest.requireActual('../../src/shell/destinations'),
  go: (...args: unknown[]) => mockGo(...args),
  goTab: (...args: unknown[]) => mockGo(...args),
}));
jest.mock('../../src/learning/starter', () => ({
  installAtlasStarter: (...args: unknown[]) => mockInstallStarter(...args),
}));

beforeEach(() => {
  jest.clearAllMocks();
  installNativeBoundary({ fs: true });
});

it('clears the agent search with a labelled 48 dp button', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { AgentsScreen } = require('../../src/shell/AgentsScreen');
  const view = rtl.render(React.createElement(AgentsScreen));
  expect(view.queryByTestId('agent-search-clear')).toBeNull();
  rtl.fireEvent.changeText(view.getByTestId('agent-search'), 'qqzzx');
  const clear = view.getByTestId('agent-search-clear');
  expect(clear.props.accessibilityLabel).toBe('Clear agent search');
  expect(clear.props.accessibilityRole).toBe('button');
  rtl.fireEvent.press(clear);
  expect(view.getByTestId('agent-search').props.value).toBe('');
  expect(view.queryByTestId('agent-search-clear')).toBeNull();
  expect(view.getByTestId('agent-search').props.returnKeyType).toBe('search');
});

it('exposes busy state while Atlas adds cards and announces the result', async () => {
  const rtl = requireRTL();
  const React = require('react');
  let finish!: (value: { added: number; skipped: number }) => void;
  mockInstallStarter.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const { AtlasWorkspaceScreen } = require('../../src/agents/AtlasWorkspaceScreen');
  const view = rtl.render(React.createElement(AtlasWorkspaceScreen));
  expect(view.getByTestId('atlas-back').props.accessibilityLabel).toBe('Go back');

  rtl.fireEvent.press(view.getByTestId('atlas-add-cards'));
  await rtl.waitFor(() => expect(view.getByTestId('atlas-add-cards').props.accessibilityState).toMatchObject({ disabled: true, busy: true }));
  expect(view.getByTestId('atlas-add-cards').props.accessibilityLabel).toBe('Adding…');

  await rtl.act(async () => { finish({ added: 2, skipped: 1 }); });
  await rtl.waitFor(() => expect(view.getByTestId('atlas-add-cards').props.accessibilityHint).toContain('Done: 2 documents added, 1 already there.'));
  expect(view.getByTestId('atlas-add-cards').props.accessibilityState).toMatchObject({ disabled: false, busy: false });
});
