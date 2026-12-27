/**
 * S2-01 file readback: write_file reports what was really read back from disk after the save,
 * including a warning when another writer changed the file.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

type Tools = typeof import('../../../src/atlasTools/deviceTools');

const load = (): { tools: Tools; RNFS: any; Alert: any } => {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rn = require('react-native');
  const native: Record<string, jest.Mock> = {};
  for (const key of ['hasAllFilesAccess', 'requestAllFilesAccess', 'storageRoot', 'openFile']) native[key] = jest.fn();
  native.hasAllFilesAccess.mockResolvedValue(false);
  native.storageRoot.mockResolvedValue('/storage/emulated/0');
  rn.NativeModules.AtlasDevice = native;
  const RNFS = require('react-native-fs');
  RNFS.ExternalDirectoryPath = '/storage/emulated/0/Android/data/app/files';
  RNFS.DocumentDirectoryPath = RNFS.DocumentDirectoryPath || '/data/app/files';
  return { tools: require('../../../src/atlasTools/deviceTools'), RNFS, Alert: rn.Alert };
};

function approve(Alert: any, label: string): void {
  jest.spyOn(Alert, 'alert').mockImplementation(((_title: string, _message: string, buttons: any[]) => {
    buttons.find((b: any) => b.text === label)?.onPress?.();
  }) as never);
}

afterEach(() => { jest.restoreAllMocks(); });

describe('write_file disk readback', () => {
  it('saves a new file and confirms the text read back from disk', async () => {
    const { tools, RNFS, Alert } = load();
    approve(Alert, 'Create');
    const ws = await tools.workspaceDir();
    const path = `${ws}/readback-create.txt`;
    const result = await tools.writeFile(path, 'alpha', false);
    expect(result).toContain('Saved ');
    expect(result).toContain('Read back from disk: the saved text matches what was written.');
    expect(await RNFS.readFile(path, 'utf8')).toBe('alpha');
  });

  it('appends text and confirms the readback still ends with what was written', async () => {
    const { tools, RNFS, Alert } = load();
    const ws = await tools.workspaceDir();
    const path = `${ws}/readback-append.txt`;
    approve(Alert, 'Create');
    await tools.writeFile(path, 'first', false);
    jest.restoreAllMocks();
    approve(Alert, 'Add');
    const appended = await tools.writeFile(path, ' second', { append: true });
    expect(appended).toContain('Read back from disk: the saved text matches what was written.');
    expect(await RNFS.readFile(path, 'utf8')).toBe('first second');
  });

  it('warns when the file on disk does not match what was written', async () => {
    const { tools, RNFS, Alert } = load();
    approve(Alert, 'Create');
    const ws = await tools.workspaceDir();
    const path = `${ws}/readback-mismatch.txt`;
    const originalWrite = RNFS.writeFile;
    RNFS.writeFile = jest.fn(async (file: string, _content: string, encoding: string) => originalWrite(file, 'changed by another writer', encoding));
    try {
      const result = await tools.writeFile(path, 'expected', false);
      expect(result).toContain('Saved ');
      expect(result).toContain('Warning: the disk readback did not match what was written.');
      expect(await RNFS.readFile(path, 'utf8')).toBe('changed by another writer');
    } finally {
      RNFS.writeFile = originalWrite;
    }
  });
});
