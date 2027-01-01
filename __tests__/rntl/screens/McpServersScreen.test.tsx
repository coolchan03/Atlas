/** The MCP servers screen: add a server, see its tools, import a JSON config, switch off and remove. */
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

describe('McpServersScreen', () => {
  let fetchMock: jest.Mock;
  beforeEach(() => {
    installNativeBoundary({ fs: true });
    fetchMock = jest.fn()
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 1, result: { serverInfo: { name: 'Notes' } } }))
      .mockResolvedValueOnce(reply('', 202))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'list_notes', description: 'List notes' }] } }));
    (global as any).fetch = fetchMock;
  });

  it('adds a server from its name and address, shows its tools, and imports a JSON config', async () => {
    const { render, fireEvent, waitFor } = requireRTL();
    const React = require('react');
    const { McpServersScreen } = require('../../../src/screens/McpServersScreen');
    const { useMcpStore } = require('../../../src/stores/mcpStore');
    useMcpStore.setState({ servers: [] });

    const screen = render(React.createElement(McpServersScreen));
    expect(screen.getByTestId('mcp-empty')).toBeTruthy();

    fireEvent.changeText(screen.getByTestId('mcp-add-name'), 'Home notes');
    fireEvent.changeText(screen.getByTestId('mcp-add-url'), 'https://notes.example.com/mcp');
    fireEvent.press(screen.getByTestId('mcp-add-button'));

    await waitFor(() => expect(useMcpStore.getState().servers).toHaveLength(1));
    const id = useMcpStore.getState().servers[0].id;
    expect(screen.getByTestId(`mcp-server-${id}`)).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/Connected · 1 tool/)).toBeTruthy());
    expect(screen.getByText(/Tools: list_notes/)).toBeTruthy();
    expect(screen.getByTestId('mcp-note').props.children).toContain('Added Home notes');

    fetchMock
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 3, result: { serverInfo: { name: 'Notes 2' } } }))
      .mockResolvedValueOnce(reply('', 202))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 4, result: { tools: [] } }));
    expect(screen.getByLabelText('Go back').props.accessibilityRole).toBe('button');
    expect(screen.getAllByText('MCP tool servers')[0].props.accessibilityRole).toBe('header');
    fireEvent.press(screen.getByTestId('mcp-json-toggle'));
    expect(screen.getByTestId('mcp-json-toggle').props.accessibilityState).toEqual({ expanded: true });
    expect(screen.getByTestId('mcp-json-input').props.accessibilityLabel).toBe('MCP server config JSON');
    fireEvent.changeText(screen.getByTestId('mcp-json-input'), JSON.stringify({ mcpServers: { second: { url: 'https://two.example.com/mcp' }, local: { command: 'npx' } } }));
    fireEvent.press(screen.getByTestId('mcp-json-import'));
    await waitFor(() => expect(useMcpStore.getState().servers).toHaveLength(2));
    expect(screen.getByTestId('mcp-note')).toBeTruthy();
    expect(screen.getByTestId('mcp-note').props.children).toContain('Added 1 server');
    expect(screen.getByTestId('mcp-note').props.children).toContain('Skipped 1');
    expect(useMcpStore.getState().servers).toHaveLength(2);
  });

  it('changes a server token and clears saved approvals for its tools', async () => {
    const { render, fireEvent, waitFor } = requireRTL();
    const React = require('react');
    const { McpServersScreen } = require('../../../src/screens/McpServersScreen');
    const { useMcpStore } = require('../../../src/stores/mcpStore');
    const { useToolApprovals } = require('../../../src/services/tools/toolApprovals');
    useMcpStore.setState({
      servers: [{ id: 's1', name: 'Home notes', url: 'https://notes.example.com/mcp', token: 'old', enabled: true, status: 'ok', tools: [{ name: 'list_notes' }] }],
    });
    useToolApprovals.setState({ allowedByChat: { 'chat-a': ['mcp__home_notes__list_notes'] }, alwaysAllowed: ['mcp__home_notes__list_notes'] });
    const screen = render(React.createElement(McpServersScreen));
    fireEvent.press(screen.getByTestId('mcp-token-toggle-s1'));
    fireEvent.changeText(screen.getByTestId('mcp-token-input-s1'), 'new-secret');
    fireEvent.press(screen.getByTestId('mcp-token-save-s1'));
    await waitFor(() => expect(useMcpStore.getState().servers[0].token).toBe('new-secret'));
    expect(useToolApprovals.getState().alwaysAllowed).toEqual([]);
    expect(useToolApprovals.getState().allowedByChat['chat-a']).toEqual([]);
  });

  it('adds a local command server from JSON in the Windows app and shows its resources', async () => {
    const { render, fireEvent, waitFor } = requireRTL();
    const React = require('react');
    const { McpServersScreen } = require('../../../src/screens/McpServersScreen');
    const { useMcpStore } = require('../../../src/stores/mcpStore');
    useMcpStore.setState({ servers: [] });
    (globalThis as any).atlasHost = { ext: jest.fn(async (_name: string, req: any) => {
      const method = req.payload.method;
      if (method === 'initialize') return { jsonrpc: '2.0', id: req.payload.id, result: { serverInfo: { name: 'Local' } } };
      if (method === 'notifications/initialized') return { result: null };
      if (method === 'tools/list') return { jsonrpc: '2.0', id: req.payload.id, result: { tools: [{ name: 'local_tool' }] } };
      if (method === 'resources/list') return { jsonrpc: '2.0', id: req.payload.id, result: { resources: [{ uri: 'file://notes.md', name: 'Notes' }] } };
      if (method === 'prompts/list') return { jsonrpc: '2.0', id: req.payload.id, result: { prompts: [{ name: 'weekly' }] } };
      return { jsonrpc: '2.0', id: req.payload.id, result: {} };
    }) };
    const screen = render(React.createElement(McpServersScreen));
    fireEvent.press(screen.getByTestId('mcp-json-toggle'));
    fireEvent.changeText(screen.getByTestId('mcp-json-input'), JSON.stringify({ mcpServers: { local: { command: 'node', args: ['server.js'] } } }));
    fireEvent.press(screen.getByTestId('mcp-json-import'));
    await waitFor(() => expect(useMcpStore.getState().servers).toHaveLength(1));
    const id = useMcpStore.getState().servers[0].id;
    expect(useMcpStore.getState().servers[0]).toMatchObject({ command: 'node', args: ['server.js'], status: 'ok' });
    await waitFor(() => expect(screen.getByText(/Connected · 1 tool · 1 resource · 1 prompt/)).toBeTruthy());
    expect(screen.getByTestId(`mcp-resources-${id}`).props.children.join('')).toContain('Notes');
    expect(screen.getByTestId(`mcp-prompts-${id}`).props.children.join('')).toContain('weekly');
    expect(screen.getByTestId('mcp-note').props.children).toContain('Added 1 server');
    delete (globalThis as any).atlasHost;
  });

  it('turns a single tool on and off and clears saved approvals when it is turned off', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { McpServersScreen } = require('../../../src/screens/McpServersScreen');
    const { useMcpStore } = require('../../../src/stores/mcpStore');
    const { useToolApprovals } = require('../../../src/services/tools/toolApprovals');
    useMcpStore.setState({
      servers: [{
        id: 's1', name: 'Home notes', url: 'https://notes.example.com/mcp', enabled: true, status: 'ok',
        tools: [{ name: 'list_notes', description: 'List notes' }, { name: 'add_note', description: 'Add a note' }],
      }],
    });
    useToolApprovals.setState({ allowedByChat: { chat: ['mcp__home_notes__list_notes'] }, alwaysAllowed: ['mcp__home_notes__list_notes'] });
    const screen = render(React.createElement(McpServersScreen));
    fireEvent.press(screen.getByTestId('mcp-tools-toggle-s1'));
    expect(screen.getByTestId('mcp-tools-s1')).toBeTruthy();
    fireEvent(screen.getByTestId('mcp-tool-toggle-s1-list_notes'), 'valueChange', false);
    expect(useMcpStore.getState().servers[0].disabledTools).toEqual(['list_notes']);
    expect(useToolApprovals.getState().alwaysAllowed).toEqual([]);
    expect(useToolApprovals.getState().allowedByChat.chat).toEqual([]);
    fireEvent(screen.getByTestId('mcp-tool-toggle-s1-list_notes'), 'valueChange', true);
    expect(useMcpStore.getState().servers[0].disabledTools).toEqual([]);
  });

  it('turns a well-known server on and off with its list switch, and adds it when first turned on', async () => {
    const { render, fireEvent, waitFor } = requireRTL();
    const React = require('react');
    const { McpServersScreen } = require('../../../src/screens/McpServersScreen');
    const { useMcpStore } = require('../../../src/stores/mcpStore');
    useMcpStore.setState({ servers: [] });
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (_url: string, init: any) => {
      const body = JSON.parse(init.body);
      if (body.method === 'initialize') return reply({ jsonrpc: '2.0', id: body.id, result: { serverInfo: { name: 'DeepWiki' } } });
      if (body.method === 'tools/list') return reply({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'ask_wiki_question', description: 'Ask about a repo' }] } });
      if (body.id === undefined) return reply('', 202);
      return reply({ jsonrpc: '2.0', id: body.id, result: {} });
    });

    const screen = render(React.createElement(McpServersScreen));
    expect(screen.getByTestId('mcp-catalog')).toBeTruthy();
    expect(screen.getByTestId('mcp-catalog-deepwiki')).toBeTruthy();
    expect(screen.getByTestId('mcp-catalog-notion')).toBeTruthy();

    fireEvent(screen.getByTestId('mcp-catalog-switch-deepwiki'), 'valueChange', true);
    await waitFor(() => expect(useMcpStore.getState().servers).toHaveLength(1));
    const added = useMcpStore.getState().servers[0];
    expect(added).toMatchObject({ name: 'DeepWiki', url: 'https://mcp.deepwiki.com/mcp', enabled: true, status: 'ok' });
    expect(added.tools.map((tool: { name: string }) => tool.name)).toEqual(['ask_wiki_question']);
    await waitFor(() => expect(screen.getByTestId('mcp-note').props.children).toBe('Turned on DeepWiki.'));

    fireEvent(screen.getByTestId('mcp-catalog-switch-deepwiki'), 'valueChange', false);
    await waitFor(() => expect(useMcpStore.getState().servers[0].enabled).toBe(false));
    await waitFor(() => expect(screen.getByTestId('mcp-note').props.children).toBe('Turned off DeepWiki.'));
    expect(useMcpStore.getState().servers).toHaveLength(1);

    fireEvent(screen.getByTestId('mcp-catalog-switch-deepwiki'), 'valueChange', true);
    await waitFor(() => expect(useMcpStore.getState().servers[0].enabled).toBe(true));
    expect(useMcpStore.getState().servers).toHaveLength(1);
  });

  it('keeps a sign-in server off until it has a credential, and adds it switched off', async () => {
    const { render, fireEvent, waitFor } = requireRTL();
    const React = require('react');
    const { McpServersScreen } = require('../../../src/screens/McpServersScreen');
    const { useMcpStore } = require('../../../src/stores/mcpStore');
    useMcpStore.setState({ servers: [] });
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(reply('', 401));

    const screen = render(React.createElement(McpServersScreen));
    expect(screen.getByTestId('mcp-catalog-key-needed-notion')).toBeTruthy();
    const notionSwitch = screen.getByTestId('mcp-catalog-switch-notion');
    expect(notionSwitch.props.disabled === true || notionSwitch.props.accessibilityState?.disabled === true).toBe(true);
    fireEvent(screen.getByTestId('mcp-catalog-switch-notion'), 'valueChange', true);
    expect(useMcpStore.getState().servers).toHaveLength(0);
    expect(screen.getByTestId('mcp-note').props.children).toMatch(/Notion stays off/);

    fireEvent.press(screen.getByTestId('mcp-catalog-add-notion'));
    await waitFor(() => expect(useMcpStore.getState().servers).toHaveLength(1));
    expect(useMcpStore.getState().servers[0]).toMatchObject({ name: 'Notion', url: 'https://mcp.notion.com/mcp', enabled: false });
    expect(screen.getByTestId('mcp-note').props.children).toMatch(/Added Notion switched off/);
  });

  it('shows the GitHub token link on the GitHub catalog entry and blocks turning it on without a token', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { Linking } = require('react-native');
    const { McpServersScreen } = require('../../../src/screens/McpServersScreen');
    const { useMcpStore } = require('../../../src/stores/mcpStore');
    useMcpStore.setState({ servers: [] });
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const screen = render(React.createElement(McpServersScreen));
    const githubSwitch = screen.getByTestId('mcp-catalog-switch-github');
    expect(githubSwitch.props.disabled === true || githubSwitch.props.accessibilityState?.disabled === true).toBe(true);
    fireEvent(screen.getByTestId('mcp-catalog-switch-github'), 'valueChange', true);
    expect(useMcpStore.getState().servers).toHaveLength(0);
    fireEvent.press(screen.getByTestId('mcp-catalog-key-link-github'));
    expect(openURL).toHaveBeenCalledWith('https://github.com/settings/tokens');
    openURL.mockRestore();
  });

  it('shows a clear error for a bad address and keeps the form usable', async () => {
    const { render, fireEvent, waitFor } = requireRTL();
    const React = require('react');
    const { McpServersScreen } = require('../../../src/screens/McpServersScreen');
    const { useMcpStore } = require('../../../src/stores/mcpStore');
    useMcpStore.setState({ servers: [] });
    const screen = render(React.createElement(McpServersScreen));
    fireEvent.changeText(screen.getByTestId('mcp-add-name'), 'Bad');
    fireEvent.changeText(screen.getByTestId('mcp-add-url'), 'not a url');
    fireEvent.press(screen.getByTestId('mcp-add-button'));
    await waitFor(() => expect(screen.getByTestId('mcp-error')).toBeTruthy());
    expect(screen.getByText(/https:\/\//)).toBeTruthy();
    expect(useMcpStore.getState().servers).toHaveLength(0);
  });
});
