import * as Keychain from 'react-native-keychain';
const AsyncStorage = require('@react-native-async-storage/async-storage') as { setItem: jest.Mock };
import { MCP_CATALOG, MCP_CATALOG_GROUPS, catalogEntryForUrl } from '../../../src/mcp/catalog';
import {
  ALL_PLATFORMS, INTEGRATION_AUTH_LABELS, credentialDescription, integrationFactLines, integrationIsAvailable, visibleDirectoryGroups,
} from '../../../src/integrations/directory';
import {
  clearIntegrationToken, credentialReuseAllowed, grantCredentialReuse, loadIntegrationToken, resolveCredentialToken,
  revokeCredentialReuse, saveIntegrationToken,
} from '../../../src/integrations/credentials';

describe('integration directory metadata (audit NBUG-14)', () => {
  it('gives every well-known server honest labels, terms, limits, speed, data note and platforms', () => {
    for (const entry of MCP_CATALOG) {
      expect(entry.authLabels.length).toBeGreaterThan(0);
      for (const label of entry.authLabels) expect(INTEGRATION_AUTH_LABELS).toContain(label);
      expect(entry.terms).toMatch(/^https:\/\//);
      expect(entry.quota.length).toBeGreaterThan(5);
      expect(entry.latency.length).toBeGreaterThan(5);
      expect(entry.dataSensitivity.length).toBeGreaterThan(5);
      expect(entry.availability).toBe('available');
      expect(entry.platforms.length).toBeGreaterThan(0);
      expect(INTEGRATION_AUTH_LABELS).toContain(entry.authLabels[0]);
      // Every server works in the phone and Windows apps. The web version lists only those a browser can call.
      expect(entry.platforms).toEqual(expect.arrayContaining(['android', 'windows']));
      expect(integrationFactLines(entry)).toHaveLength(5);
    }
    expect(new Set(MCP_CATALOG.map((entry) => entry.id)).size).toBe(MCP_CATALOG.length);
  });

  it('marks GitHub as OAuth and references the saved GitHub token from secure storage only', () => {
    const github = MCP_CATALOG.find((entry) => entry.id === 'github')!;
    expect(github.authLabels).toEqual(['OAuth']);
    expect(github.credential).toBe('github-token');
    expect(github.credentialNote).toMatch(/secure storage/);
    expect(github.credentialNote).toMatch(/only after you allow it/);
    expect(credentialDescription(github)).toMatch(/secure storage/);
    expect(catalogEntryForUrl('https://api.githubcopilot.com/mcp/')?.id).toBe('github');
    expect(MCP_CATALOG.some((entry) => entry.credential === 'none' && entry.authLabels.includes('No account needed'))).toBe(true);
    expect(MCP_CATALOG.some((entry) => entry.authLabels.includes('Free key'))).toBe(true);
    expect(MCP_CATALOG.some((entry) => entry.authLabels.includes('Paid key'))).toBe(true);
  });

  it('hides unavailable and wrong-platform entries instead of showing dead settings', () => {
    const groups = [{
      id: 'test', label: 'Test',
      entries: [
        { id: 'ok', availability: 'available' as const, platforms: ALL_PLATFORMS },
        { id: 'gone', availability: 'unavailable' as const, platforms: ALL_PLATFORMS },
        { id: 'win', availability: 'available' as const, platforms: ['windows' as const] },
      ],
    }];
    expect(visibleDirectoryGroups(groups, 'android').map((group) => group.entries.map((entry) => entry.id))).toEqual([['ok']]);
    expect(visibleDirectoryGroups(groups, 'web').map((group) => group.entries.map((entry) => entry.id))).toEqual([['ok']]);
    expect(visibleDirectoryGroups(groups, 'windows').map((group) => group.entries.map((entry) => entry.id))).toEqual([['ok', 'win']]);
    expect(integrationIsAvailable({ availability: 'unavailable', platforms: ALL_PLATFORMS }, 'android')).toBe(false);
    expect(visibleDirectoryGroups(MCP_CATALOG_GROUPS, 'android').flatMap((group) => group.entries)).toHaveLength(MCP_CATALOG.length);
  });
});

describe('secure integration credentials (audit NBUG-14)', () => {
  let keychain: Map<string, string>;
  const originalSet = (Keychain.setGenericPassword as jest.Mock).getMockImplementation();
  const originalGet = (Keychain.getGenericPassword as jest.Mock).getMockImplementation();
  const originalReset = (Keychain.resetGenericPassword as jest.Mock).getMockImplementation();

  beforeEach(async () => {
    keychain = new Map();
    (Keychain.setGenericPassword as jest.Mock).mockImplementation(async (_user: string, password: string, options: { service: string }) => {
      keychain.set(options.service, password);
      return true;
    });
    (Keychain.getGenericPassword as jest.Mock).mockImplementation(async (options: { service: string }) => {
      const password = keychain.get(options.service);
      return password ? { username: 'x', password } : false;
    });
    (Keychain.resetGenericPassword as jest.Mock).mockImplementation(async (options: { service: string }) => {
      keychain.delete(options.service);
      return true;
    });
    await revokeCredentialReuse('github-1');
    await clearIntegrationToken('server-1');
  });

  afterAll(() => {
    (Keychain.setGenericPassword as jest.Mock).mockImplementation(originalSet);
    (Keychain.getGenericPassword as jest.Mock).mockImplementation(originalGet);
    (Keychain.resetGenericPassword as jest.Mock).mockImplementation(originalReset);
  });

  it('stores server tokens in secure storage and clears them when empty', async () => {
    await saveIntegrationToken('server-1', '  secret-token  ');
    expect(keychain.get('ai.offgridmobile.mcp.server-1')).toBe('secret-token');
    await expect(loadIntegrationToken('server-1')).resolves.toBe('secret-token');
    await saveIntegrationToken('server-1', '   ');
    await expect(loadIntegrationToken('server-1')).resolves.toBeNull();
    await saveIntegrationToken('server-1', 'again');
    await clearIntegrationToken('server-1');
    await expect(loadIntegrationToken('server-1')).resolves.toBeNull();
  });

  it('reuses the saved GitHub token only after explicit consent and stops right away when revoked', async () => {
    keychain.set('ai.offgridmobile.github', 'gh-secret');
    await revokeCredentialReuse('github-1');
    await expect(resolveCredentialToken('github-1', 'github-token')).resolves.toBeNull();
    await expect(credentialReuseAllowed('github-1', 'github-token')).resolves.toBe(false);

    await grantCredentialReuse('github-1', 'github-token');
    await expect(resolveCredentialToken('github-1', 'github-token')).resolves.toBe('gh-secret');

    // The saved consent contains only the reference name, never the token.
    const writes = AsyncStorage.setItem.mock.calls.filter(([key]) => String(key).includes('credential'));
    const saved = writes.map(([, value]) => String(value)).join(' ');
    expect(saved).toContain('github-token');
    expect(saved).not.toContain('gh-secret');

    await revokeCredentialReuse('github-1');
    await expect(resolveCredentialToken('github-1', 'github-token')).resolves.toBeNull();
  });
});
