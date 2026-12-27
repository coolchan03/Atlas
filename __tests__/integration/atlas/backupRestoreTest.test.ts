import { checkBackup } from '../../../src/atlasTools/backup';

// Device boundary only: the file system, the document picker and the key-value store.
let mockArchive = '';
jest.mock('react-native-fs', () => ({ __esModule: true, default: {
  CachesDirectoryPath: '/cache',
  stat: jest.fn(async () => ({ size: Buffer.byteLength(mockArchive) })),
  readFile: jest.fn(async () => mockArchive),
  read: jest.fn(async () => ''),
}}));
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(async () => [{ uri: 'file:///cache/backup.json', name: 'backup.json' }]),
  saveDocuments: jest.fn(async () => []),
  types: { json: 'json', plainText: 'text', allFiles: '*/*' },
}));
jest.mock('../../../src/utils/resolvePickedFileUri', () => ({
  resolvePickedFileUri: jest.fn(async () => '/cache/backup.json'),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: {
  getAllKeys: jest.fn(async () => []),
  multiGet: jest.fn(async (keys: string[]) => keys.map(k => [k, null])),
  multiSet: jest.fn(async () => undefined),
  multiRemove: jest.fn(async () => undefined),
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
}}));

const projects = JSON.stringify({ state: { projects: [{ id: 'therapy', name: 'Therapy' }] }, version: 0 });
const backup = (items: Record<string, string>) => JSON.stringify({ format: 'OffGridAtlasBackup', version: 1, items });

describe('backup restore test (Check backup)', () => {
  beforeEach(() => {
    mockArchive = '';
    const { useAutomaticBackup } = require('../../../src/atlasTools/automaticBackup');
    useAutomaticBackup.setState({ lastSuccess: 0, lastVerifiedRestore: 0, lastError: '', lastName: '' });
    jest.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
  });
  afterEach(() => { jest.restoreAllMocks(); });

  it('passes a good backup and says the parts open in a scratch copy', async () => {
    mockArchive = backup({ 'local-llm-project-storage': projects, 'atlas-topics': JSON.stringify({ state: { courses: [{}] } }) });
    const report = await checkBackup();
    expect(report).toContain('Restore test passed: all 2 parts open in a scratch copy.');
    expect(report).toContain('Nothing was changed on this phone.');
  });

  it('fails a backup with a damaged part and names the part', async () => {
    mockArchive = backup({ 'local-llm-project-storage': projects, 'atlas-topics': '{not json' });
    const report = await checkBackup();
    expect(report).toContain('Restore test failed');
    expect(report).toContain('atlas-topics could not be opened: it is damaged (not valid JSON).');
  });

  it('says clearly when the whole file is not a readable backup', async () => {
    mockArchive = '{"format": "OffGridAtlasBackup", "version": 1, "items": {';
    await expect(checkBackup()).rejects.toThrow('This file is damaged: it is not a readable Atlantis backup.');
  });

  it('records a passing restore test separately, and a failed check does not move either timestamp', async () => {
    const { useAutomaticBackup } = require('../../../src/atlasTools/automaticBackup');
    useAutomaticBackup.setState({ lastSuccess: 1_700_000_000_000, lastVerifiedRestore: 0, lastError: '' });
    mockArchive = backup({ 'local-llm-project-storage': projects });
    await checkBackup();
    expect(useAutomaticBackup.getState().lastVerifiedRestore).toBe(1_800_000_000_000);
    expect(useAutomaticBackup.getState().lastSuccess).toBe(1_700_000_000_000);

    mockArchive = backup({ 'local-llm-project-storage': '{not json' });
    await checkBackup();
    expect(useAutomaticBackup.getState().lastVerifiedRestore).toBe(1_800_000_000_000);
    expect(useAutomaticBackup.getState().lastSuccess).toBe(1_700_000_000_000);
  });
});
