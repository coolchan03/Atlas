/**
 * Hermes settings screens: hooks, memory provider, code sandbox backend and the Windows local API. Each screen is
 * mounted with the real stores and only the native boundary (keychain, shell host, clipboard) is faked.
 */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

const g = globalThis as unknown as { atlasHost?: unknown };

beforeEach(() => {
  installNativeBoundary({ fs: true });
  delete g.atlasHost;
});

describe('Hooks screen', () => {
  it('shows the needs-Windows note, adds a hook, switches it off and removes it', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { HooksScreen } = require('../../src/settings/HooksScreen');
    const { useHookStore } = require('../../src/extensions/hookStore');
    useHookStore.setState({ hooks: [] });
    const view = rtl.render(React.createElement(HooksScreen));
    expect(view.getByTestId('hooks-needs-windows')).toBeTruthy();
    expect(view.getByTestId('hooks-empty')).toBeTruthy();

    rtl.fireEvent.changeText(view.getByTestId('hook-name'), 'Check commands');
    rtl.fireEvent.press(view.getByTestId('hook-event-post_tool_call'));
    rtl.fireEvent.changeText(view.getByTestId('hook-matcher'), 'run_*');
    rtl.fireEvent.changeText(view.getByTestId('hook-command'), 'Write-Output done');
    rtl.fireEvent.changeText(view.getByTestId('hook-timeout'), '20');
    rtl.fireEvent.press(view.getByTestId('hook-add'));
    const hook = useHookStore.getState().hooks[0];
    expect(hook).toMatchObject({ name: 'Check commands', event: 'post_tool_call', matcher: 'run_*', command: 'Write-Output done', timeoutMs: 20000, enabled: true });
    expect(view.getByTestId(`hook-row-${hook.id}`)).toBeTruthy();
    expect(view.getByTestId('hook-note').props.children).toContain('Hook added');

    rtl.fireEvent(view.getByTestId(`hook-enabled-${hook.id}`), 'valueChange', false);
    expect(useHookStore.getState().hooks[0].enabled).toBe(false);
    rtl.fireEvent.press(view.getByTestId(`hook-remove-${hook.id}`));
    expect(useHookStore.getState().hooks).toEqual([]);
    expect(view.getByTestId('hooks-empty')).toBeTruthy();

    rtl.fireEvent.changeText(view.getByTestId('hook-command'), '   ');
    rtl.fireEvent.press(view.getByTestId('hook-add'));
    expect(view.getByTestId('hook-note').props.children).toContain('Give the hook a command');
    expect(useHookStore.getState().hooks).toEqual([]);
  });

  it('shows a saved hook with its event label and timeout', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { HooksScreen } = require('../../src/settings/HooksScreen');
    const { useHookStore } = require('../../src/extensions/hookStore');
    useHookStore.setState({ hooks: [{ id: 'h1', name: 'Session log', event: 'session_start', matcher: '', command: 'echo hi', enabled: true, timeoutMs: 15000, createdAt: 1 }] });
    const view = rtl.render(React.createElement(HooksScreen));
    expect(view.getByTestId('hook-row-h1')).toBeTruthy();
    expect(view.getAllByText(/A chat starts/).length).toBeGreaterThan(0);
    expect(view.getByText(/Every tool \| 15 s/)).toBeTruthy();
  });
});

describe('Memory provider screen', () => {
  it('saves a Mem0 key in the keychain, keeps it out of plain state, validates a custom URL and removes a key', async () => {
    const rtl = requireRTL();
    const React = require('react');
    const Keychain = require('react-native-keychain');
    const secrets = new Map<string, string>();
    Keychain.setGenericPassword.mockImplementation(async (user: string, password: string, opts: { service: string }) => {
      secrets.set(opts.service, password);
      return true;
    });
    Keychain.getGenericPassword.mockImplementation(async (opts: { service: string }) => {
      const password = secrets.get(opts.service);
      return password === undefined ? false : { username: 'u', password };
    });
    Keychain.resetGenericPassword.mockImplementation(async (opts: { service: string }) => {
      secrets.delete(opts.service);
      return true;
    });
    const { MemoryProviderScreen } = require('../../src/settings/MemoryProviderScreen');
    const { useMemoryProviderSettings } = require('../../src/memory/memoryProviders');
    useMemoryProviderSettings.setState({ provider: 'local', userId: 'atlas-user', customUrl: '', keys: {} });
    const view = rtl.render(React.createElement(MemoryProviderScreen));
    await rtl.act(async () => { await Promise.resolve(); });

    rtl.fireEvent.press(view.getByTestId('memory-provider-mem0'));
    expect(useMemoryProviderSettings.getState().provider).toBe('local');
    expect(view.getByTestId('memory-key-required')).toBeTruthy();
    expect(view.getByTestId('memory-key-link-mem0')).toBeTruthy();
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('memory-save')); await Promise.resolve(); });
    expect(useMemoryProviderSettings.getState().provider).toBe('local');
    expect(view.getByTestId('memory-note').props.children).toContain('Add a Mem0 API key');
    rtl.fireEvent.changeText(view.getByTestId('memory-user-id'), 'alice');
    rtl.fireEvent.changeText(view.getByTestId('memory-key'), 'mem0-secret');
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('memory-save')); await Promise.resolve(); });
    expect(useMemoryProviderSettings.getState().provider).toBe('mem0');
    expect(secrets.get('ai.offgridmobile.memory.mem0')).toBe('mem0-secret');
    expect(useMemoryProviderSettings.getState().keys.mem0).toBe('mem0-secret');
    expect(useMemoryProviderSettings.getState().userId).toBe('alice');
    expect(view.getByTestId('memory-key-state').props.children).toContain('A key is saved');
    const persisted = JSON.stringify({ provider: useMemoryProviderSettings.getState().provider, userId: useMemoryProviderSettings.getState().userId, customUrl: useMemoryProviderSettings.getState().customUrl });
    expect(persisted).not.toContain('mem0-secret');

    rtl.fireEvent.press(view.getByTestId('memory-provider-custom'));
    rtl.fireEvent.changeText(view.getByTestId('memory-custom-url'), 'ftp://not-http');
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('memory-save')); await Promise.resolve(); });
    expect(view.getByTestId('memory-note').props.children).toContain('starting with http:// or https://');
    expect(useMemoryProviderSettings.getState().provider).toBe('mem0');
    rtl.fireEvent.changeText(view.getByTestId('memory-custom-url'), 'http://127.0.0.1:8080/memory/');
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('memory-save')); await Promise.resolve(); });
    expect(useMemoryProviderSettings.getState().customUrl).toBe('http://127.0.0.1:8080/memory');
    expect(useMemoryProviderSettings.getState().provider).toBe('custom');

    rtl.fireEvent.press(view.getByTestId('memory-provider-mem0'));
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('memory-remove-key')); await Promise.resolve(); });
    expect(secrets.has('ai.offgridmobile.memory.mem0')).toBe(false);
    expect(useMemoryProviderSettings.getState().keys.mem0).toBe('');
    expect(useMemoryProviderSettings.getState().provider).toBe('custom');
  });

  it('shows a keychain failure instead of claiming the key was saved', async () => {
    const rtl = requireRTL();
    const React = require('react');
    const Keychain = require('react-native-keychain');
    Keychain.setGenericPassword.mockRejectedValueOnce(new Error('Keychain is locked.'));
    Keychain.getGenericPassword.mockResolvedValue(false);
    const { MemoryProviderScreen } = require('../../src/settings/MemoryProviderScreen');
    const { useMemoryProviderSettings } = require('../../src/memory/memoryProviders');
    useMemoryProviderSettings.setState({ provider: 'supermemory', userId: 'atlas-user', customUrl: '', keys: {} });
    const view = rtl.render(React.createElement(MemoryProviderScreen));
    rtl.fireEvent.changeText(view.getByTestId('memory-key'), 'sk-test');
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('memory-save')); await Promise.resolve(); });
    expect(view.getByTestId('memory-note').props.children).toContain('Keychain is locked.');
    expect(useMemoryProviderSettings.getState().keys.supermemory).toBeUndefined();
  });
});

describe('Sandbox backend screen', () => {
  it('blocks Windows-only backends on other builds and chooses them when the Windows shell exists', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { SandboxBackendScreen } = require('../../src/settings/SandboxBackendScreen');
    const { useSandboxBackends, DOCKER_NEEDS_WINDOWS } = require('../../src/services/sandbox/sandboxBackends');
    const { useSshHosts } = require('../../src/remote/sshClient');
    useSandboxBackends.setState({ backend: 'local', sshHost: '' });
    useSshHosts.setState({ hosts: [] });
    const view = rtl.render(React.createElement(SandboxBackendScreen));
    expect(view.queryByTestId('sandbox-windows-note')).toBeNull();
    // Choices this build cannot run are not offered.
    expect(view.queryByTestId('sandbox-backend-docker')).toBeNull();
    expect(view.queryByTestId('sandbox-backend-ssh')).toBeNull();

    // A backend saved on another build is called out, with a one-tap switch back to the working sandbox.
    useSandboxBackends.setState({ backend: 'docker' });
    const blocked = rtl.render(React.createElement(SandboxBackendScreen));
    expect(blocked.getByTestId('sandbox-note').props.children).toBe(DOCKER_NEEDS_WINDOWS);
    expect(blocked.getByTestId('sandbox-windows-note')).toBeTruthy();
    rtl.fireEvent.press(blocked.getByTestId('sandbox-use-local'));
    expect(useSandboxBackends.getState().backend).toBe('local');

    g.atlasHost = { shell: { run: jest.fn(async () => ({ code: 0, output: '', timedOut: false })) } };
    const onPc = rtl.render(React.createElement(SandboxBackendScreen));
    rtl.fireEvent.press(onPc.getByTestId('sandbox-backend-docker'));
    expect(useSandboxBackends.getState().backend).toBe('docker');
    expect(onPc.getByTestId('sandbox-docker-note')).toBeTruthy();

    rtl.fireEvent.press(onPc.getByTestId('sandbox-backend-ssh'));
    expect(onPc.getByTestId('sandbox-no-hosts')).toBeTruthy();

    useSshHosts.setState({ hosts: [{ id: 'ssh-1', name: 'Box', host: 'example.com', port: 22, user: 'me', identityFile: '', auth: 'key' }] });
    const second = rtl.render(React.createElement(SandboxBackendScreen));
    rtl.fireEvent.press(second.getByTestId('sandbox-ssh-host-ssh-1'));
    expect(useSandboxBackends.getState().sshHost).toBe('ssh-1');

    useSandboxBackends.setState({ sshHost: 'gone-host' });
    const third = rtl.render(React.createElement(SandboxBackendScreen));
    expect(third.getByTestId('sandbox-missing-host')).toBeTruthy();
  });
});

describe('Local API screen', () => {
  it('shows a clear needs-Windows message on other builds', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { LocalApiScreen } = require('../../src/settings/LocalApiScreen');
    const view = rtl.render(React.createElement(LocalApiScreen));
    expect(view.getByTestId('local-api-needs-windows').props.children).toContain('needs the Windows desktop app');
  });

  it('starts and stops the server, reveals and copies the token, and reports errors', async () => {
    const rtl = requireRTL();
    const React = require('react');
    const RN = require('react-native');
    const clipboard = jest.spyOn(RN.Clipboard, 'setString').mockImplementation(() => undefined);
    const status = { running: false, host: '127.0.0.1', port: 8712, url: 'http://127.0.0.1:8712/v1', token: 'tok-abc' };
    const api = {
      status: jest.fn(async () => status),
      start: jest.fn(async () => ({ ok: true, ...status, running: true })),
      stop: jest.fn(async () => ({ ok: false, running: true, error: 'The port is busy.' })),
    };
    g.atlasHost = { api };
    const { LocalApiScreen } = require('../../src/settings/LocalApiScreen');
    const view = rtl.render(React.createElement(LocalApiScreen));
    await rtl.waitFor(() => expect(view.getByTestId('local-api-status').props.children).toEqual(['Server: ', 'Off']));
    expect(view.getByTestId('local-api-url').props.children).toBe('http://127.0.0.1:8712/v1');
    expect(view.getByTestId('local-api-token').props.children).toBe('Hidden. Tap Show token to see it.');
    rtl.fireEvent.press(view.getByTestId('local-api-show-token'));
    expect(view.getByTestId('local-api-token').props.children).toBe('tok-abc');
    rtl.fireEvent.press(view.getByTestId('local-api-copy-token'));
    expect(clipboard).toHaveBeenCalledWith('tok-abc');
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('local-api-toggle')); await Promise.resolve(); });
    expect(api.start).toHaveBeenCalledTimes(1);
    await rtl.waitFor(() => expect(view.getByTestId('local-api-status').props.children).toEqual(['Server: ', 'On']));
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('local-api-toggle')); await Promise.resolve(); });
    expect(api.stop).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('local-api-note').props.children).toBe('The port is busy.');
    expect(view.getByTestId('local-api-status').props.children).toEqual(['Server: ', 'On']);
    clipboard.mockRestore();
  });
});

describe('Hermes settings are reachable', () => {
  it('lists the new pages in settings categories, search destinations and the tools library, with model backup in the Models hub', () => {
    const { SETTINGS_CATEGORIES, searchSettings, settingsPageTitle } = require('../../src/settings/settingsCategories');
    const { listDestinations } = require('../../src/search/searchIndex');
    const { APP_UTILITIES } = require('../../src/toolsLibrary/appUtilities');
    // Hooks exist only in the Windows app, so the lists are checked as that build.
    (globalThis as { atlasHost?: unknown }).atlasHost = {};
    const routes = ['Hooks', 'MemoryProvider', 'BackupServers', 'SandboxBackend', 'SshHosts', 'LocalApi'];
    const pages = SETTINGS_CATEGORIES.flatMap((c: { items: Array<{ screen: string }> }) => c.items.map((i) => i.screen));
    const destinations = listDestinations().map((d: { route: string }) => d.route);
    const library = APP_UTILITIES.map((u: { route: string }) => u.route);
    for (const route of routes) {
      // Backup servers moved into the Models hub; Settings, search and the Tools library point at that one entry.
      const expected = route === 'BackupServers' ? 'ModelHub' : route;
      expect(pages).toContain(expected);
      expect(destinations).toContain(expected);
      expect(library).toContain(expected);
    }
    const backupFromSettings = searchSettings('backup servers', [], settingsPageTitle);
    expect(backupFromSettings.pages.some((p: { screen: string; params?: { tab?: string } }) => p.screen === 'ModelHub' && p.params?.tab === 'backup')).toBe(true);
    const search = require('../../src/search/searchIndex').searchEverything('backup servers', { conversations: [], projects: [], models: [] }, 20);
    expect(search.some((h: { route: string; params?: { tab?: string } }) => h.route === 'ModelHub' && h.params?.tab === 'backup')).toBe(true);
    delete (globalThis as { atlasHost?: unknown }).atlasHost;
  });
});
