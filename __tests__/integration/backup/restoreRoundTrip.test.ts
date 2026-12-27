/**
 * Backup round trip (Stage 1 S1-03): export an encrypted backup, verify its integrity, restore it into a clean
 * fixture, and compare chats, projects, agents, project documents and metadata with the source. Device-bound
 * settings (tool approvals, writable roots, shell policy, MCP servers, search keys) never travel.
 */
import crypto from 'crypto';

type BackupApi = typeof import('../../../src/atlasTools/backup');
let api: BackupApi;

const mockStore = new Map<string, string>();
const mockChatStore = new Map<string, string>();
let mockArchive = '';
const mockRestored: Array<{ files: any[]; projectIds: string[] }> = [];
let mockSourceFiles: any[] = [];
let mockPicked: unknown[] = [{ uri: 'file:///cache/backup.atlasbackup', name: 'backup.atlasbackup' }];

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: {
  getAllKeys: jest.fn(async () => [...mockStore.keys()]),
  multiGet: jest.fn(async (keys: string[]) => keys.map((k) => [k, mockStore.get(k) ?? null])),
  multiSet: jest.fn(async (items: [string, string][]) => { for (const [k, v] of items) mockStore.set(k, v); }),
  multiRemove: jest.fn(async (keys: string[]) => { for (const k of keys) mockStore.delete(k); }),
  getItem: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItem: jest.fn(async (k: string, v: string) => { mockStore.set(k, v); }),
  removeItem: jest.fn(async (k: string) => { mockStore.delete(k); }),
}}));
jest.mock('react-native-fs', () => ({ __esModule: true, default: {
  CachesDirectoryPath: '/cache',
  stat: jest.fn(async () => ({ size: Buffer.byteLength(mockArchive) })),
  readFile: jest.fn(async () => mockArchive),
  writeFile: jest.fn(async (_p: string, v: string) => { mockArchive = v; }),
  appendFile: jest.fn(async (_p: string, v: string) => { mockArchive += v; }),
  unlink: jest.fn(async () => undefined),
}}));
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(async () => mockPicked),
  saveDocuments: jest.fn(async () => [{ name: 'OffGridAtlas-backup-test.atlasbackup' }]),
  types: { json: 'json', plainText: 'text', allFiles: '*/*' },
}));
jest.mock('../../../src/utils/resolvePickedFileUri', () => ({
  resolvePickedFileUri: jest.fn(async () => '/cache/backup.atlasbackup'),
}));
jest.mock('../../../src/atlasTools/projectBackupFiles', () => ({
  collectProjectFiles: jest.fn(async () => mockSourceFiles),
  restoreProjectFiles: jest.fn(async (files: any[], projectIds: string[]) => { mockRestored.push({ files, projectIds }); return files.length; }),
  validateProjectFiles: (...args: any[]) => (jest.requireActual('../../../src/atlasTools/projectBackupFiles') as any).validateProjectFiles(...args),
}));
jest.mock('../../../src/stores/encryptedChatStorage', () => ({
  encryptedChatStorage: {
    getItem: jest.fn(async (key: string) => mockChatStore.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { mockChatStore.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { mockChatStore.delete(key); }),
  },
  openLockedChatsForBackup: jest.fn(async () => []),
  isLockedChatBlob: jest.fn(() => false),
}));
jest.mock('../../../src/stores/protectedProjectStorage', () => ({
  openProtectedProjectsForBackup: jest.fn(async () => []),
  isPortableProjectBlob: jest.fn(() => false),
}));

const PASSWORD = 'very-long-backup-password';
const CHAT = { id: 'c1', title: 'Tax 2026', messages: [{ id: 'm1', role: 'user', content: 'hi' }], updatedAt: '2026-12-20T10:00:00.000Z' };
const store = (state: object) => JSON.stringify({ state, version: 0 });
const sha256Hex = (base64: string) => crypto.createHash('sha256').update(Buffer.from(base64, 'base64')).digest('hex');

function sourceStores() {
  return {
    'local-llm-project-storage': store({ projects: [{ id: 'p1', name: 'Business', systemPrompt: 'Accurate books' }] }),
    'atlas-agent-storage': store({ agents: [
      { id: 'accountant', name: 'Accountant', systemPrompt: 'Bookkeeping', portraitUri: 'file:///old-phone/portraits/accountant.jpg' },
      { id: 'coder', name: 'Coder', systemPrompt: 'Code carefully' },
    ] }),
    'atlas-about-me': store({ about: { name: 'Sam' }, memories: ['Prefers simple English'] }),
    'local-llm-app-storage': store({ settings: { userName: 'Sam', theme: 'dark', apiKey: 'sk-secret-value', maxTokens: 2048, fontScale: 1.1 } }),
    'atlas-tool-approvals': store({ allowedByChat: { c1: ['run_shell'] }, alwaysAllowed: ['write_file'], runGranted: { c1: true } }),
    'atlas-writable-roots': store({ rootsByScope: { default: ['C:/Users/Sam/Projects'] } }),
    'atlas-shell-policy': store({ mode: 'allow', allowed: ['npm test'] }),
    'atlas-mcp-servers': store({ servers: [{ url: 'https://notes.example.com/mcp', token: 'secret-token' }] }),
    'atlas-search-settings': store({ keys: { brave: 'search-secret' } }),
  };
}

/** A stand-in for the native authenticated encryption: any change to the stored text fails the tag check. */
function installNativeCrypto(): void {
  const rn = require('react-native');
  rn.Platform.OS = 'android';
  rn.NativeModules.AtlasDevice = {
    encryptPortableBackup: jest.fn(async (raw: string, password: string) => {
      const digest = crypto.createHash('sha256').update(`${password}\u0000${raw}`).digest('hex');
      return `atlasbackup:v1:${Buffer.from(JSON.stringify({ raw, digest })).toString('base64')}`;
    }),
    decryptPortableBackup: jest.fn(async (sealed: string, password: string) => {
      const payload = JSON.parse(Buffer.from(sealed.slice('atlasbackup:v1:'.length), 'base64').toString());
      const digest = crypto.createHash('sha256').update(`${password}\u0000${payload.raw}`).digest('hex');
      if (payload.digest !== digest) throw new Error('Damaged backup: integrity check failed.');
      return payload.raw;
    }),
  };
}

function openArchive(sealed: string): { raw: string; data: any } {
  const payload = JSON.parse(Buffer.from(sealed.slice('atlasbackup:v1:'.length), 'base64').toString());
  return { raw: payload.raw, data: JSON.parse(payload.raw) };
}

beforeEach(() => {
  mockStore.clear();
  mockChatStore.clear();
  mockRestored.length = 0;
  mockArchive = '';
  mockPicked = [{ uri: 'file:///cache/backup.atlasbackup', name: 'backup.atlasbackup' }];
  mockSourceFiles = [{ projectId: 'p1', name: 'bank-statement.pdf', size: 3, enabled: true, createdAt: '2026-01-01T00:00:00.000Z', base64: 'YWJj', chunks: [{ content: 'Bank statement text', position: 0 }] }];
  jest.resetModules();
  installNativeCrypto();
  for (const [key, value] of Object.entries(sourceStores())) mockStore.set(key, value);
  mockChatStore.set('local-llm-chat-storage', store({ conversations: [CHAT] }));
  api = require('../../../src/atlasTools/backup') as BackupApi;
});

it('exports, verifies and restores chats, projects, agents, project files and metadata without device permissions', async () => {
  const savedName = await api.exportBackup(PASSWORD);
  expect(savedName).toBe('OffGridAtlas-backup-test.atlasbackup');
  expect(mockArchive.startsWith('atlasbackup:v1:')).toBe(true);
  const goodArchive = mockArchive;

  const { raw, data } = openArchive(goodArchive);
  expect(data.version).toBe(2);
  expect(data.items['local-llm-chat-storage']).toContain('Tax 2026');
  expect(data.items['local-llm-project-storage']).toContain('Business');
  expect(data.items['atlas-agent-storage']).toContain('Accountant');
  expect(data.items['atlas-about-me']).toContain('Prefers simple English');
  // Sandboxed, device-bound stores and credentials never leave the device.
  for (const key of ['atlas-tool-approvals', 'atlas-writable-roots', 'atlas-shell-policy', 'atlas-mcp-servers', 'atlas-search-settings']) {
    expect(data.items[key]).toBeUndefined();
  }
  const exportedApp = JSON.parse(data.items['local-llm-app-storage']).state.settings;
  expect(exportedApp).toEqual({ userName: 'Sam', theme: 'dark', maxTokens: 2048, fontScale: 1.1 });
  expect(raw).not.toContain('sk-secret-value');
  // Project documents travel with their bytes and searchable text; the digest is stable for the restore check.
  expect(data.projectFiles).toEqual(mockSourceFiles);
  expect(sha256Hex(data.projectFiles[0].base64)).toBe(sha256Hex('YWJj'));
  const { testRestore } = require('../../../src/atlasTools/backupRestoreTest');
  expect(testRestore(data).ok).toBe(true);

  // A changed archive fails the integrity check and leaves the fresh device untouched.
  const tampered = JSON.parse(Buffer.from(goodArchive.slice('atlasbackup:v1:'.length), 'base64').toString());
  tampered.raw = tampered.raw.replace('Tax 2026', 'Tax 2027');
  mockStore.clear(); mockChatStore.clear();
  mockArchive = `atlasbackup:v1:${Buffer.from(JSON.stringify(tampered)).toString('base64')}`;
  await expect(api.importBackup(PASSWORD)).rejects.toThrow('integrity check failed');
  expect(mockStore.size).toBe(0);
  expect(mockRestored).toHaveLength(0);

  // Restore the good archive into a clean fixture.
  mockArchive = goodArchive;
  const restoredCount = await api.importBackup(PASSWORD);
  expect(restoredCount).toBeGreaterThanOrEqual(5);

  expect(JSON.parse(mockChatStore.get('local-llm-chat-storage')!)).toEqual({ state: { conversations: [CHAT] }, version: 0 });
  expect(JSON.parse(mockStore.get('local-llm-project-storage')!)).toEqual(JSON.parse(sourceStores()['local-llm-project-storage']));
  expect(JSON.parse(mockStore.get('atlas-about-me')!)).toEqual(JSON.parse(sourceStores()['atlas-about-me']));
  const restoredAgents = JSON.parse(mockStore.get('atlas-agent-storage')!).state.agents;
  expect(restoredAgents).toEqual(JSON.parse(sourceStores()['atlas-agent-storage']).state.agents);
  const restoredSettings = JSON.parse(mockStore.get('local-llm-app-storage')!).state.settings;
  expect(restoredSettings).toEqual({ userName: 'Sam', theme: 'dark', maxTokens: 2048, fontScale: 1.1 });
  for (const key of ['atlas-tool-approvals', 'atlas-writable-roots', 'atlas-shell-policy', 'atlas-mcp-servers', 'atlas-search-settings']) {
    expect(mockStore.has(key)).toBe(false);
  }
  expect(mockRestored).toHaveLength(1);
  expect(mockRestored[0].projectIds).toEqual(['p1']);
  expect(mockRestored[0].files).toEqual(mockSourceFiles);
});

it('ignores device-bound keys even when a crafted backup contains them', async () => {
  const items = {
    'local-llm-project-storage': sourceStores()['local-llm-project-storage'],
    'atlas-writable-roots': sourceStores()['atlas-writable-roots'],
    'atlas-tool-approvals': sourceStores()['atlas-tool-approvals'],
    'atlas-shell-policy': sourceStores()['atlas-shell-policy'],
  };
  mockArchive = JSON.stringify({ format: 'OffGridAtlasBackup', version: 1, items });
  mockStore.clear(); mockChatStore.clear();
  await expect(api.importBackup()).resolves.toBeGreaterThanOrEqual(1);
  expect(mockStore.has('local-llm-project-storage')).toBe(true);
  expect(mockStore.has('atlas-writable-roots')).toBe(false);
  expect(mockStore.has('atlas-tool-approvals')).toBe(false);
  expect(mockStore.has('atlas-shell-policy')).toBe(false);

  const { describeBackup } = require('../../../src/atlasTools/backupSummary');
  const { testRestore } = require('../../../src/atlasTools/backupRestoreTest');
  const report = describeBackup({ version: 1, items });
  expect(report.skipped).toEqual(expect.arrayContaining(['atlas-writable-roots', 'atlas-tool-approvals', 'atlas-shell-policy']));
  expect(testRestore({ version: 1, items }).opened).toEqual(['local-llm-project-storage']);

  // A backup that holds only device-bound keys restores nothing and says so.
  mockArchive = JSON.stringify({ format: 'OffGridAtlasBackup', version: 1, items: { 'atlas-writable-roots': sourceStores()['atlas-writable-roots'] } });
  await expect(api.importBackup()).rejects.toThrow('No supported backup settings');
  expect(mockStore.has('atlas-writable-roots')).toBe(false);
});

it('keeps bundled agent art available when a restored custom portrait file is missing', () => {
  const { resolveAgentPortrait } = require('../../../src/agents/agentArt');
  const { BUILTIN_AGENT_PORTRAIT_ART } = require('../../../src/agents/builtinPortraitArt');
  const agents = JSON.parse(sourceStores()['atlas-agent-storage']).state.agents;
  const withMissingCustom = resolveAgentPortrait(agents[0]);
  // The old device's portrait path stays as data, but a bundled fallback is already resolved for when it fails to load.
  expect(withMissingCustom.custom).toBe(true);
  expect(withMissingCustom.bundledSource).toBeDefined();
  expect(BUILTIN_AGENT_PORTRAIT_ART.accountant).toBeDefined();
  const builtIn = resolveAgentPortrait(agents[1]);
  expect(builtIn.custom).toBe(false);
  expect(builtIn.bundledSource).toBe(BUILTIN_AGENT_PORTRAIT_ART.coder);
  expect(BUILTIN_AGENT_PORTRAIT_ART.coder).toBeDefined();
});
