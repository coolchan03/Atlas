/**
 * Visual Novel material import keeps only the lesson text: extraction uses a temporary cache copy, no document copy
 * is saved, and the temporary file is removed after success, unreadable files and picker cancellation.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockFiles = new Map<string, string>();
let mockCopyCalls = 0;
const mockKeepLocalCopy = jest.fn();
const mockPick = jest.fn();

jest.mock('@react-native-documents/picker', () => ({
  pick: (...args: unknown[]) => mockPick(...args),
  keepLocalCopy: (...args: unknown[]) => mockKeepLocalCopy(...args),
  types: { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', plainText: 'text/plain' },
  isErrorWithCode: (error: any) => !!error?.code,
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));

jest.mock('react-native-fs', () => ({
  __esModule: true,
  default: {
    DocumentDirectoryPath: '/docs',
    CachesDirectoryPath: '/cache',
    exists: jest.fn(async (path: string) => mockFiles.has(path) || path === '/docs/attachments'),
    mkdir: jest.fn(async () => undefined),
    unlink: jest.fn(async (path: string) => { mockFiles.delete(path); }),
    readFile: jest.fn(async (path: string) => {
      const value = mockFiles.get(path);
      if (value === undefined) throw new Error(`ENOENT: ${path}`);
      return value;
    }),
    read: jest.fn(async (path: string) => mockFiles.get(path) ?? ''),
    stat: jest.fn(async (path: string) => ({ size: (mockFiles.get(path) ?? '').length, isFile: () => true })),
    copyFile: jest.fn(async (from: string, to: string) => {
      mockCopyCalls += 1;
      mockFiles.set(to, mockFiles.get(from) ?? '');
    }),
    writeFile: jest.fn(async (path: string, content: string) => { mockFiles.set(path, content); }),
  },
}));

jest.mock('../../../src/services/pdfExtractor', () => ({
  pdfExtractor: { isAvailable: jest.fn(() => false), extractText: jest.fn() },
  pdfPageCount: jest.fn(), pdfExtractPages: jest.fn(), pdfRenderPage: jest.fn(),
}));
jest.mock('../../../src/services/textReader', () => ({ readPictureText: jest.fn() }));

import RNFS from 'react-native-fs';
import { VisualNovelScreen } from '../../../src/visualNovel/VisualNovelScreen';
import { initialVisualNovelData, useVisualNovelStore } from '../../../src/visualNovel/store';

const LESSON_TEXT = [
  'Photosynthesis happens in the chloroplasts of plant cells.',
  'Chlorophyll absorbs light energy from sunlight.',
  'Carbon dioxide and water are used to make glucose.',
  'Oxygen is released as a waste product.',
].join(' ');

const originalPlatform = Platform.OS;
const pickFile = (name: string, tempPath: string) => {
  mockPick.mockResolvedValueOnce([{ uri: `content://docs/${name}`, name, size: 10 }]);
  mockKeepLocalCopy.mockResolvedValueOnce([{ status: 'success', localUri: `file://${tempPath}` }]);
};

beforeEach(async () => {
  await AsyncStorage.clear();
  useVisualNovelStore.setState(initialVisualNovelData());
  mockFiles.clear();
  mockCopyCalls = 0;
  mockPick.mockReset();
  mockKeepLocalCopy.mockReset();
  (RNFS.mkdir as jest.Mock).mockClear();
  (RNFS.copyFile as jest.Mock).mockClear();
  (RNFS.writeFile as jest.Mock).mockClear();
  (RNFS.unlink as jest.Mock).mockClear();
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
});

afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  Object.defineProperty(Platform, 'OS', { value: originalPlatform, configurable: true });
});

describe('Visual Novel material storage', () => {
  it('uses a temporary cache copy, keeps no document copy, and leaves no files after removal', async () => {
    mockFiles.set('/cache/lesson.txt', LESSON_TEXT);
    pickFile('lesson.txt', '/cache/lesson.txt');
    const view = render(<VisualNovelScreen embedded />);
    fireEvent.press(view.getByTestId('vn-material-attach'));
    await waitFor(() => expect(useVisualNovelStore.getState().materials).toHaveLength(1));

    const material = useVisualNovelStore.getState().materials[0];
    expect(material.text).toBe(LESSON_TEXT);
    expect(mockKeepLocalCopy).toHaveBeenCalledWith({
      files: [{ uri: 'content://docs/lesson.txt', fileName: 'lesson.txt' }], destination: 'cachesDirectory',
    });
    // Only lesson text is kept: the temporary cache copy is removed and no attachment copy is made.
    expect(mockFiles.size).toBe(0);
    expect(mockCopyCalls).toBe(0);
    expect(RNFS.copyFile).not.toHaveBeenCalled();
    expect(RNFS.mkdir).not.toHaveBeenCalled();
    expect(RNFS.writeFile).not.toHaveBeenCalled();
    expect(RNFS.unlink).toHaveBeenCalledWith('/cache/lesson.txt');
    expect(view.queryByTestId('vn-material-error')).toBeNull();

    fireEvent.press(view.getByTestId(`vn-material-remove-${material.id}`));
    expect(useVisualNovelStore.getState().materials).toHaveLength(0);
    expect(useVisualNovelStore.getState().customLessons).toHaveLength(0);
    expect(mockFiles.size).toBe(0);
  });

  it('removes the temporary copy when the file has no readable text or extraction fails', async () => {
    const view = render(<VisualNovelScreen embedded />);
    mockFiles.set('/cache/blank.txt', '   \n  ');
    pickFile('blank.txt', '/cache/blank.txt');
    fireEvent.press(view.getByTestId('vn-material-attach'));
    await waitFor(() => expect(view.getByTestId('vn-material-error').props.children).toContain('No readable words'));
    expect(useVisualNovelStore.getState().materials).toHaveLength(0);
    expect(mockFiles.size).toBe(0);
    expect(RNFS.unlink).toHaveBeenCalledWith('/cache/blank.txt');

    pickFile('missing.txt', '/cache/missing.txt');
    fireEvent.press(view.getByTestId('vn-material-attach'));
    await waitFor(() => expect(view.getByTestId('vn-material-error').props.children).toContain('could not be added'));
    expect(useVisualNovelStore.getState().materials).toHaveLength(0);
    expect(mockFiles.size).toBe(0);
    expect(mockCopyCalls).toBe(0);
  });

  it('handles picker cancellation without files, and pasted notes without any file operation', async () => {
    const view = render(<VisualNovelScreen embedded />);
    mockPick.mockRejectedValueOnce(Object.assign(new Error('cancelled'), { code: 'OPERATION_CANCELED' }));
    fireEvent.press(view.getByTestId('vn-material-attach'));
    await waitFor(() => expect(mockPick).toHaveBeenCalled());
    expect(view.queryByTestId('vn-material-error')).toBeNull();
    expect(useVisualNovelStore.getState().materials).toHaveLength(0);
    expect(mockKeepLocalCopy).not.toHaveBeenCalled();
    expect(mockFiles.size).toBe(0);

    fireEvent.changeText(view.getByTestId('vn-material-notes-text'), LESSON_TEXT);
    fireEvent.press(view.getByTestId('vn-material-add-notes'));
    expect(useVisualNovelStore.getState().materials).toHaveLength(1);
    expect(mockFiles.size).toBe(0);
    expect(RNFS.copyFile).not.toHaveBeenCalled();
    expect(RNFS.writeFile).not.toHaveBeenCalled();
  });
});
