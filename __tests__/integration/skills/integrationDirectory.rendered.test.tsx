/**
 * Integration directory rendered checks (audit NBUG-14): honest labels and facts are shown, and GitHub token reuse
 * is off by default, uses the secure saved token only after the switch is turned on, and stops when turned off.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

const reply = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => 'application/json' },
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

const textOf = (node: any): string => Array.isArray(node.props.children) ? node.props.children.join('') : String(node.props.children);

it('shows sign-in labels, terms, limits, speed, data note and platforms for directory servers', () => {
  installNativeBoundary({ fs: true });
  const { render } = requireRTL();
  const React = require('react');
  const { McpServersScreen } = require('../../../src/screens/McpServersScreen');
  const { useMcpStore } = require('../../../src/stores/mcpStore');
  useMcpStore.setState({ servers: [] });
  const screen = render(React.createElement(McpServersScreen));

  expect(screen.getByTestId('mcp-catalog-labels-deepwiki').props.children).toBe('No account needed');
  expect(screen.getByTestId('mcp-catalog-labels-context7').props.children).toBe('No account needed · Free key');
  expect(screen.getByTestId('mcp-catalog-labels-github').props.children).toBe('OAuth');
  expect(screen.getByTestId('mcp-catalog-labels-stripe').props.children).toBe('OAuth · Paid key');
  const deepwikiFacts = textOf(screen.getByTestId('mcp-catalog-details-deepwiki'));
  expect(deepwikiFacts).toMatch(/Terms: deepwiki\.com/);
  expect(deepwikiFacts).toMatch(/Limits:/);
  expect(deepwikiFacts).toMatch(/Speed:/);
  expect(deepwikiFacts).toMatch(/Data sent:/);
  const githubCredential = textOf(screen.getByTestId('mcp-catalog-credential-github'));
  expect(githubCredential).toMatch(/secure storage/);
  expect(githubCredential).toMatch(/Works on: android, web, windows/);
});

it('uses the saved GitHub token only after explicit consent and stops as soon as it is turned off', async () => {
  installNativeBoundary({ fs: true });
  const { render, fireEvent, waitFor } = requireRTL();
  const React = require('react');
  const Keychain = require('react-native-keychain');
  const { McpServersScreen } = require('../../../src/screens/McpServersScreen');
  const { useMcpStore } = require('../../../src/stores/mcpStore');
  const { revokeCredentialReuse } = require('../../../src/integrations/credentials');
  (Keychain.getGenericPassword as jest.Mock).mockImplementation(async (options: { service: string }) => (
    options.service === 'ai.offgridmobile.github' ? { username: 'github', password: 'gh-secret' } : false
  ));
  await revokeCredentialReuse('gh1');
  const fetchMock = jest.fn(async (_url: string, init: any) => {
    const body = JSON.parse(init.body);
    if (body.method === 'initialize') return reply({ jsonrpc: '2.0', id: body.id, result: { serverInfo: { name: 'GitHub' } } });
    if (body.method === 'tools/list') return reply({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'list_issues' }] } });
    if (body.id === undefined) return reply('', 202);
    return reply({ jsonrpc: '2.0', id: body.id, result: {} });
  });
  (global as any).fetch = fetchMock;
  useMcpStore.setState({
    servers: [{
      id: 'gh1', name: 'GitHub', url: 'https://api.githubcopilot.com/mcp/', credentialRef: 'github-token', githubReuseAllowed: false,
      enabled: true, status: 'error', error: 'GitHub token reuse is off.', tools: [],
    }],
  });

  const screen = render(React.createElement(McpServersScreen));
  expect(screen.getByTestId('mcp-github-reuse-row-gh1')).toBeTruthy();
  expect(screen.getByTestId('mcp-github-reuse-gh1')).toBeTruthy();
  expect(useMcpStore.getState().servers[0].githubReuseAllowed).toBe(false);
  expect(fetchMock).not.toHaveBeenCalled();

  fireEvent(screen.getByTestId('mcp-github-reuse-gh1'), 'valueChange', true);
  await waitFor(() => expect(useMcpStore.getState().servers[0].githubReuseAllowed).toBe(true));
  await waitFor(() => expect(useMcpStore.getState().servers[0].status).toBe('ok'));
  expect(fetchMock.mock.calls[0][1].headers.authorization).toBe('Bearer gh-secret');
  expect(fetchMock.mock.calls[0][1].headers.authorization).not.toContain('?');
  expect(fetchMock.mock.calls.some(([, init]) => JSON.stringify(init).includes('gh-secret'))).toBe(true); // only the request header carries the token

  const { partialize } = useMcpStore.persist.getOptions();
  const saved = JSON.stringify(partialize!(useMcpStore.getState() as any));
  expect(saved).not.toContain('gh-secret');
  expect(saved).toContain('"credentialRef":"github-token"');

  fetchMock.mockClear();
  fireEvent(screen.getByTestId('mcp-github-reuse-gh1'), 'valueChange', false);
  await waitFor(() => expect(useMcpStore.getState().servers[0].githubReuseAllowed).toBe(false));
  expect(useMcpStore.getState().servers[0].token).toBeUndefined();
  await useMcpStore.getState().refreshServer('gh1');
  expect(fetchMock).not.toHaveBeenCalled();
  expect(useMcpStore.getState().servers[0].status).toBe('error');
  expect(useMcpStore.getState().servers[0].error).toMatch(/reuse is off/);
  delete (global as any).fetch;
});
