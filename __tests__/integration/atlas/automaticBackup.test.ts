/**
 * Automatic encrypted backups (Stage 1 S1-03): the folder must validate as writable before configuring and before
 * every write, a false result or error is reported with an actionable persistent message, the last successful
 * backup is never replaced by a failed attempt, and the last verified restore test is tracked separately.
 */
type Auto = typeof import('../../../src/atlasTools/automaticBackup');
let auto: Auto;
let RN: typeof import('react-native');
let auth: typeof import('../../../src/stores/authStore');

const mockValidate = jest.fn();
const mockWriteEncrypted = jest.fn();
const mockPickDirectory = jest.fn();
const mockExportBackup = jest.fn();
let mockSetPassword: jest.Mock;
let mockGetPassword: jest.Mock;

jest.mock('@react-native-documents/picker', () => ({
  pickDirectory: (...args: unknown[]) => mockPickDirectory(...args),
}));
jest.mock('../../../src/atlasTools/backup', () => ({
  exportBackup: (...args: unknown[]) => mockExportBackup(...args),
}));

const FOLDER = { uri: 'content://provider/tree/backup', bookmarkStatus: 'success' };
const OLD_SUCCESS = 1_700_000_000_000;
const OLD_RESTORE_TEST = 1_700_000_111_000;
const NAME = 'OffGridAtlas-backup-2026-12-26.atlasbackup';

function state(extra: Record<string, unknown> = {}) {
  return {
    enabled: true, uri: FOLDER.uri, intervalDays: 7 as const, configuredAt: OLD_SUCCESS - 10 * 86400000,
    lastSuccess: OLD_SUCCESS, lastAttempt: 0, lastError: '', lastName: 'OffGridAtlas-backup-old.atlasbackup',
    lastVerifiedRestore: OLD_RESTORE_TEST, ...extra,
  };
}

beforeEach(async () => {
  jest.clearAllMocks();
  RN = require('react-native');
  auth = require('../../../src/stores/authStore');
  const keychain = require('react-native-keychain');
  mockSetPassword = keychain.setGenericPassword;
  mockGetPassword = keychain.getGenericPassword;
  keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY = 'WhenUnlockedThisDeviceOnly';
  (RN.Platform as { OS: string }).OS = 'android';
  if (RN.AppState.currentState !== 'active') (RN.AppState as { currentState: string }).currentState = 'active';
  auto = require('../../../src/atlasTools/automaticBackup');
  RN.NativeModules.AtlasBackupDestination = { validate: mockValidate, writeEncrypted: mockWriteEncrypted };
  RN.NativeModules.AtlasBackgroundScheduler = { configure: jest.fn(async () => true) };
  mockValidate.mockResolvedValue(true);
  mockWriteEncrypted.mockResolvedValue(NAME);
  mockPickDirectory.mockResolvedValue(FOLDER);
  mockSetPassword.mockResolvedValue({ service: 'atlas.automatic.backup.password' });
  mockGetPassword.mockResolvedValue({ username: 'backup', password: 'a-long-backup-password' });
  mockExportBackup.mockImplementation(async (_password: string, _scope: unknown, destination: (path: string, name: string) => Promise<string>) =>
    destination('/cache/backup.atlasbackup', NAME));
  await auto.useAutomaticBackup.persist.rehydrate();
  await auth.useAuthStore.persist.rehydrate();
  auto.useAutomaticBackup.setState(state());
});

it('runs a due backup after the destination validates, and stores the new success without moving the restore test time', async () => {
  const before = Date.now();
  const name = await auto.runAutomaticBackup();
  expect(name).toBe(NAME);
  expect(mockValidate).toHaveBeenCalledWith(FOLDER.uri);
  expect(mockWriteEncrypted).toHaveBeenCalledWith(FOLDER.uri, '/cache/backup.atlasbackup', NAME);
  const saved = auto.useAutomaticBackup.getState();
  expect(saved.lastSuccess).toBeGreaterThanOrEqual(before);
  expect(saved.lastName).toBe(NAME);
  expect(saved.lastError).toBe('');
  expect(saved.lastVerifiedRestore).toBe(OLD_RESTORE_TEST);
});

it('fails an explicit backup when validate resolves false, keeps the last success, and stores an actionable message', async () => {
  mockValidate.mockResolvedValue(false);
  await expect(auto.runAutomaticBackup(true)).rejects.toThrow(auto.DESTINATION_UNWRITABLE_MESSAGE);
  expect(mockExportBackup).not.toHaveBeenCalled();
  expect(mockWriteEncrypted).not.toHaveBeenCalled();
  const saved = auto.useAutomaticBackup.getState();
  expect(saved.lastSuccess).toBe(OLD_SUCCESS);
  expect(saved.lastName).toBe('OffGridAtlas-backup-old.atlasbackup');
  expect(saved.lastError).toContain('not writable');
  expect(saved.lastError).toContain('retry');
});

it('reports the native permission error when validate rejects, both for explicit and due automatic runs', async () => {
  mockValidate.mockRejectedValue(new Error('The backup folder is read-only or its write permission was revoked. Choose a writable folder again.'));
  await expect(auto.runAutomaticBackup(true)).rejects.toThrow(/read-only or its write permission was revoked/);
  expect(auto.useAutomaticBackup.getState().lastSuccess).toBe(OLD_SUCCESS);
  expect(auto.useAutomaticBackup.getState().lastError).toBe(auto.DESTINATION_UNWRITABLE_MESSAGE);

  // A due automatic run returns null and leaves the persistent message instead of claiming a backup.
  auto.useAutomaticBackup.setState({ lastError: '', lastAttempt: OLD_SUCCESS });
  expect(await auto.runAutomaticBackup()).toBeNull();
  expect(mockExportBackup).not.toHaveBeenCalled();
  const saved = auto.useAutomaticBackup.getState();
  expect(saved.lastSuccess).toBe(OLD_SUCCESS);
  expect(saved.lastError).toBe(auto.DESTINATION_UNWRITABLE_MESSAGE);
});

it('treats a write failure or an unconfirmed file as a failure and does not mark a new backup', async () => {
  mockWriteEncrypted.mockRejectedValueOnce(new Error('Cannot write to this folder.'));
  await expect(auto.runAutomaticBackup(true)).rejects.toThrow('Cannot write to this folder.');
  expect(auto.useAutomaticBackup.getState().lastSuccess).toBe(OLD_SUCCESS);
  expect(auto.useAutomaticBackup.getState().lastError).toBe(auto.DESTINATION_UNWRITABLE_MESSAGE);

  mockWriteEncrypted.mockResolvedValueOnce('');
  await expect(auto.runAutomaticBackup(true)).rejects.toThrow(auto.BACKUP_NOT_CONFIRMED_MESSAGE);
  expect(auto.useAutomaticBackup.getState().lastSuccess).toBe(OLD_SUCCESS);
  expect(auto.useAutomaticBackup.getState().lastError).toBe(auto.BACKUP_NOT_CONFIRMED_MESSAGE);
});

it('checks validate() in configure and saves nothing when the folder is not writable', async () => {
  mockValidate.mockResolvedValue(false);
  await expect(auto.configureAutomaticBackup('a-long-backup-password', 3)).rejects.toThrow(auto.DESTINATION_UNWRITABLE_MESSAGE);
  expect(mockSetPassword).not.toHaveBeenCalled();
  expect(auto.useAutomaticBackup.getState().uri).toBe(FOLDER.uri);
  expect(auto.useAutomaticBackup.getState().enabled).toBe(true);

  mockValidate.mockResolvedValueOnce(true);
  mockPickDirectory.mockResolvedValueOnce(FOLDER);
  await expect(auto.configureAutomaticBackup('a-long-backup-password', 3)).resolves.toBe(true);
  const saved = auto.useAutomaticBackup.getState();
  expect(saved.enabled).toBe(true);
  expect(saved.intervalDays).toBe(3);
  expect(saved.lastSuccess).toBe(0);
  expect(saved.lastVerifiedRestore).toBe(OLD_RESTORE_TEST);
});

it('tracks a verified restore test separately in persisted state and keeps old saved schedules compatible', () => {
  auto.useAutomaticBackup.setState({ lastVerifiedRestore: 0 });
  auto.markRestoreVerified(1_800_000_000_000);
  const saved = auto.useAutomaticBackup.getState();
  expect(saved.lastVerifiedRestore).toBe(1_800_000_000_000);
  expect(saved.lastSuccess).toBe(OLD_SUCCESS);

  // A schedule saved before lastVerifiedRestore existed hydrates with a numeric default and keeps its values.
  const persisted = { state: { enabled: true, uri: FOLDER.uri, intervalDays: 1, configuredAt: 5, lastSuccess: 6, lastAttempt: 7, lastError: '', lastName: 'old' }, version: 0 };
  const merged = auto.useAutomaticBackup.persist.getOptions().merge?.(persisted.state, auto.useAutomaticBackup.getInitialState());
  expect(merged).toMatchObject({ enabled: true, intervalDays: 1, lastSuccess: 6, lastName: 'old', lastVerifiedRestore: 0 });
});
