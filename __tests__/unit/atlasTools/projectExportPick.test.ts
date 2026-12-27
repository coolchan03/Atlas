/** Project file export save picker: a closed picker or empty reply is \"not saved\", and saving again works. */
jest.mock('@react-native-documents/picker', () => ({
  saveDocuments: jest.fn(),
  isErrorWithCode: (e: any) => !!e?.code,
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));
jest.mock('../../../src/atlasTools/backup', () => ({
  portableCrypto: () => ({ encryptPortableBackup: async (text: string) => text }),
  pickBackupText: jest.fn(),
}));

import { installNativeBoundary } from '../../harness/nativeBoundary';

const NOW = new Date('2026-12-25T12:00:00Z').getTime();

function setup() {
  installNativeBoundary({ fs: true });
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const picker = require('@react-native-documents/picker');
  const exp = require('../../../src/atlasTools/projectExport');
  useProjectStore.setState({
    projects: [{
      id: 'a', name: 'Project A', description: '', systemPrompt: '',
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }],
  });
  return { exportProject: exp.exportProject, saveDocuments: picker.saveDocuments as jest.Mock };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('project file export picker (F08)', () => {
  it('returns null for a closed picker, ignores an empty reply, and reports the name once saved again', async () => {
    const { exportProject, saveDocuments } = setup();
    saveDocuments
      .mockRejectedValueOnce({ code: 'OPERATION_CANCELED' })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ name: 'My saved project.atlasproject', uri: 'content://saved' }]);

    expect(await exportProject('a', 'a-long-enough-password')).toBeNull();
    expect(await exportProject('a', 'a-long-enough-password')).toBeNull();
    expect(await exportProject('a', 'a-long-enough-password')).toBe('My saved project.atlasproject');
    expect(saveDocuments).toHaveBeenCalledTimes(3);
    expect(saveDocuments.mock.calls[0][0]).toMatchObject({
      mimeType: 'application/octet-stream', fileName: 'Atlas-project-Project-A-2026-12-25.atlasproject', copy: true,
    });
  });

  it('keeps a real picker error visible to the caller', async () => {
    const { exportProject, saveDocuments } = setup();
    saveDocuments.mockRejectedValueOnce(new Error('provider unavailable'));
    await expect(exportProject('a', 'a-long-enough-password')).rejects.toThrow('provider unavailable');
  });
});
