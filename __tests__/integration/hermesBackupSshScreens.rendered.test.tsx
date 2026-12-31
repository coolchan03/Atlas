/**
 * Backup servers and SSH hosts settings screens, mounted with the real stores. Only the native boundary (keychain,
 * Windows shell host) is faked. SSH commands are checked to keep passwords out of the command text and the host store.
 */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

const g = globalThis as unknown as { atlasHost?: unknown };

function fakeKeychain() {
  const Keychain = require('react-native-keychain');
  const store = new Map<string, string>();
  Keychain.setGenericPassword.mockImplementation(async (_user: string, password: string, opts: { service: string }) => {
    store.set(opts.service, password);
    return true;
  });
  Keychain.getGenericPassword.mockImplementation(async (opts: { service: string }) => {
    const password = store.get(opts.service);
    return password === undefined ? false : { username: 'u', password };
  });
  Keychain.resetGenericPassword.mockImplementation(async (opts: { service: string }) => {
    store.delete(opts.service);
    return true;
  });
  return { Keychain, store };
}

beforeEach(() => {
  installNativeBoundary({ fs: true });
  delete g.atlasHost;
});

describe('Backup servers screen', () => {
  it('adds, reorders, changes the model of and removes backups', async () => {
    const rtl = requireRTL();
    const React = require('react');
    fakeKeychain();
    const { BackupServersScreen } = require('../../src/settings/BackupServersScreen');
    const { useRemoteServerStore } = require('../../src/stores/remoteServerStore');
    const { useProviderFallbackStore } = require('../../src/services/providerFallback');
    useRemoteServerStore.setState({
      servers: [
        { id: 's1', name: 'Home', endpoint: 'http://127.0.0.1:11434', providerType: 'openai-compatible', createdAt: '2026-01-01' },
        { id: 's2', name: 'Office', endpoint: 'http://10.0.0.5:1234', providerType: 'openai-compatible', createdAt: '2026-01-02' },
      ],
      discoveredModels: { s2: [{ id: 'qwen3', name: 'Qwen 3', serverId: 's2' }] },
      activeServerId: 's1',
    });
    useProviderFallbackStore.setState({ enabled: true, targets: [] });
    const view = rtl.render(React.createElement(BackupServersScreen));
    expect(view.getByTestId('backup-empty')).toBeTruthy();
    expect(view.getByText(/Active server: Home/)).toBeTruthy();

    rtl.fireEvent(view.getByTestId('backup-enabled'), 'valueChange', false);
    expect(useProviderFallbackStore.getState().enabled).toBe(false);
    rtl.fireEvent(view.getByTestId('backup-enabled'), 'valueChange', true);
    expect(useProviderFallbackStore.getState().enabled).toBe(true);

    rtl.fireEvent.press(view.getByTestId('backup-add-button-s2'));
    expect(useProviderFallbackStore.getState().targets).toEqual([{ serverId: 's2' }]);
    expect(view.getByTestId('backup-target-0')).toBeTruthy();
    rtl.fireEvent.changeText(view.getByTestId('backup-model-0'), 'qwen3');
    rtl.fireEvent.press(view.getByTestId('backup-save-model-0'));
    expect(useProviderFallbackStore.getState().targets).toEqual([{ serverId: 's2', modelId: 'qwen3' }]);

    rtl.fireEvent.press(view.getByTestId('backup-add-button-s1'));
    expect(useProviderFallbackStore.getState().targets.map((t: { serverId: string }) => t.serverId)).toEqual(['s2', 's1']);
    rtl.fireEvent.press(view.getByTestId('backup-up-1'));
    expect(useProviderFallbackStore.getState().targets.map((t: { serverId: string }) => t.serverId)).toEqual(['s1', 's2']);
    rtl.fireEvent.press(view.getByTestId('backup-remove-0'));
    expect(useProviderFallbackStore.getState().targets).toEqual([{ serverId: 's2', modelId: 'qwen3' }]);
    expect(view.queryByTestId('backup-target-1')).toBeNull();
  });

  it('saves and clears API keys for a server in the keychain and resets cooldowns', async () => {
    const rtl = requireRTL();
    const React = require('react');
    const { Keychain, store } = fakeKeychain();
    const { BackupServersScreen } = require('../../src/settings/BackupServersScreen');
    const { useRemoteServerStore } = require('../../src/stores/remoteServerStore');
    const { useProviderFallbackStore } = require('../../src/services/providerFallback');
    const { useKeyPoolStore } = require('../../src/services/credentials/keyPool');
    useRemoteServerStore.setState({
      servers: [{ id: 's1', name: 'Home', endpoint: 'http://127.0.0.1:11434', providerType: 'openai-compatible', createdAt: '2026-01-01' }],
      discoveredModels: {},
      activeServerId: 's1',
    });
    useProviderFallbackStore.setState({ enabled: true, targets: [] });
    useKeyPoolStore.setState({ health: {}, keyCounts: {} });
    const view = rtl.render(React.createElement(BackupServersScreen));
    await rtl.waitFor(() => expect(view.getByTestId('key-pool-count-s1').props.children).toBe('0 keys saved in the secure store.'));

    rtl.fireEvent.changeText(view.getByTestId('key-pool-input-s1'), 'key-one, key-two');
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('key-pool-save-s1')); await Promise.resolve(); });
    await rtl.waitFor(() => expect(view.getByTestId('key-pool-count-s1').props.children).toBe('2 keys saved in the secure store.'));
    const saved = JSON.parse(store.get('ai.offgridmobile.providerkeys') || '{}');
    expect(saved.s1).toEqual(['key-one', 'key-two']);
    expect(view.getByTestId('key-pool-input-s1').props.value).toBe('');

    rtl.fireEvent.press(view.getByTestId('key-pool-reset-s1'));
    expect(view.getByTestId('key-pool-note-s1').props.children).toContain('Key health was reset');

    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('key-pool-clear-s1')); await Promise.resolve(); });
    await rtl.waitFor(() => expect(view.getByTestId('key-pool-count-s1').props.children).toBe('0 keys saved in the secure store.'));
    expect(Keychain.resetGenericPassword).toHaveBeenCalledWith({ service: 'ai.offgridmobile.providerkeys' });
  });
});

describe('SSH hosts screen', () => {
  it('is not offered outside Windows, and on Windows adds a key host that can be tested', async () => {
    const rtl = requireRTL();
    const React = require('react');
    fakeKeychain();
    const { SshHostsScreen } = require('../../src/settings/SshHostsScreen');
    const { useSshHosts } = require('../../src/remote/sshClient');
    useSshHosts.setState({ hosts: [] });
    const elsewhere = rtl.render(React.createElement(SshHostsScreen));
    await rtl.waitFor(() => expect(elsewhere.getByTestId('ssh-hosts-blocked')).toBeTruthy());
    expect(elsewhere.queryByTestId('ssh-add')).toBeNull();
    elsewhere.unmount();

    const run = jest.fn(async (_req: { command: string; env?: Record<string, string> }) => ({ code: 0, output: 'atlas-ssh-ok', timedOut: false }));
    g.atlasHost = { shell: { run, env: true } };
    const view = rtl.render(React.createElement(SshHostsScreen));
    expect(view.getByTestId('ssh-empty')).toBeTruthy();

    rtl.fireEvent.changeText(view.getByTestId('ssh-name'), 'Build box');
    rtl.fireEvent.changeText(view.getByTestId('ssh-address'), 'example.com');
    rtl.fireEvent.changeText(view.getByTestId('ssh-user'), 'builder');
    rtl.fireEvent.changeText(view.getByTestId('ssh-key-file'), 'C:\\Users\\me\\.ssh\\id_ed25519');
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('ssh-add')); await Promise.resolve(); });
    const host = useSshHosts.getState().hosts[0];
    expect(host).toMatchObject({ name: 'Build box', host: 'example.com', user: 'builder', port: 22, identityFile: 'C:\\Users\\me\\.ssh\\id_ed25519' });
    expect(view.getByTestId(`ssh-host-${host.id}`)).toBeTruthy();

    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId(`ssh-test-${host.id}`)); await Promise.resolve(); });
    await rtl.waitFor(() => expect(view.getByTestId(`ssh-host-note-${host.id}`).props.children).toContain('Connected to Build box'));
    const keyRequest = run.mock.calls[0]?.[0];
    expect(keyRequest?.command).toContain('BatchMode=yes');
    expect(keyRequest?.command).toContain('ssh');
    expect(keyRequest?.env).toBeUndefined();
  });

  it('saves a password host in the keychain, never in the host store or command, and removes it with the host', async () => {
    const rtl = requireRTL();
    const React = require('react');
    const { store } = fakeKeychain();
    const run = jest.fn(async (_req: { command: string; env?: Record<string, string> }) => ({ code: 0, output: 'atlas-ssh-ok', timedOut: false }));
    g.atlasHost = { shell: { run, env: true } };
    const { SshHostsScreen } = require('../../src/settings/SshHostsScreen');
    const { useSshHosts } = require('../../src/remote/sshClient');
    useSshHosts.setState({ hosts: [] });
    const view = rtl.render(React.createElement(SshHostsScreen));
    expect(view.queryByTestId('ssh-needs-windows')).toBeNull();
    expect(view.queryByTestId('ssh-password-needs-update')).toBeNull();

    rtl.fireEvent.changeText(view.getByTestId('ssh-name'), 'Password box');
    rtl.fireEvent.changeText(view.getByTestId('ssh-address'), 'pw.example.com');
    rtl.fireEvent.changeText(view.getByTestId('ssh-port'), '2222');
    rtl.fireEvent.changeText(view.getByTestId('ssh-user'), 'tester');
    rtl.fireEvent.press(view.getByTestId('ssh-auth-password'));
    rtl.fireEvent.changeText(view.getByTestId('ssh-password'), 'secret-Pa55!');
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('ssh-add')); await Promise.resolve(); });
    const host = useSshHosts.getState().hosts[0];
    expect(host).toMatchObject({ name: 'Password box', host: 'pw.example.com', port: 2222, user: 'tester', auth: 'password', identityFile: '' });
    expect(JSON.stringify(useSshHosts.getState().hosts)).not.toContain('secret-Pa55!');
    expect(store.get(`ai.offgridmobile.ssh.${host.id}`)).toBe('secret-Pa55!');
    await rtl.waitFor(() => expect(view.getByTestId(`ssh-password-state-${host.id}`).props.children).toContain('A password is saved'));

    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId(`ssh-test-${host.id}`)); await Promise.resolve(); });
    await rtl.waitFor(() => expect(view.getByTestId(`ssh-host-note-${host.id}`).props.children).toContain('Connected to Password box'));
    const request = run.mock.calls[0]?.[0];
    expect(request?.env).toEqual({ ATLAS_SSH_PASSWORD: 'secret-Pa55!' });
    expect(request?.command).not.toContain('secret-Pa55!');
    expect(request?.command).toContain('NumberOfPasswordPrompts=1');

    rtl.fireEvent.press(view.getByTestId(`ssh-remove-${host.id}`));
    expect(useSshHosts.getState().hosts).toEqual([]);
    await rtl.waitFor(() => expect(store.has(`ai.offgridmobile.ssh.${host.id}`)).toBe(false));
  });

  it('warns on an older desktop host without secret-channel support and rejects a password host with no password', async () => {
    const rtl = requireRTL();
    const React = require('react');
    fakeKeychain();
    g.atlasHost = { shell: { run: jest.fn(async (_req: { command: string }) => ({ code: 0, output: '', timedOut: false })) } };
    const { SshHostsScreen } = require('../../src/settings/SshHostsScreen');
    const { useSshHosts } = require('../../src/remote/sshClient');
    useSshHosts.setState({ hosts: [] });
    const view = rtl.render(React.createElement(SshHostsScreen));
    expect(view.getByTestId('ssh-password-needs-update')).toBeTruthy();
    rtl.fireEvent.press(view.getByTestId('ssh-auth-password'));
    rtl.fireEvent.changeText(view.getByTestId('ssh-name'), 'No password');
    rtl.fireEvent.changeText(view.getByTestId('ssh-address'), 'example.com');
    rtl.fireEvent.changeText(view.getByTestId('ssh-user'), 'me');
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('ssh-add')); await Promise.resolve(); });
    expect(view.getByTestId('ssh-note').props.children).toContain('Type a password');
    expect(useSshHosts.getState().hosts).toEqual([]);
  });
});
