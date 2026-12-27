jest.mock('@react-native-documents/picker', () => ({
  saveDocuments: jest.fn(),
  isErrorWithCode: (e: any) => !!e?.code,
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));
import RNFS from 'react-native-fs';
import { saveDocuments } from '@react-native-documents/picker';
import { safeFileName, saveExistingFile, saveMarkdown, saveToPhone, studyMarkdown } from '../../../src/study/exportFiles';
import type { StudyResult } from '../../../src/study/engine';

const result: StudyResult = {
  kind: 'formulas', createdAt: 1, topic: 'motion', title: 'Formula sheet: motion',
  text: '## Speed\n`v = d / t` [2]\n\n## Force\n`F = m * a` [1]',
  sources: [{ n: 1, doc: 'physics.pdf', part: 3, text: 'x' }, { n: 2, doc: 'notes.txt', part: 1, text: 'y' }, { n: 3, doc: 'unused.txt', part: 1, text: 'z' }],
};

describe('study file export', () => {
  it('writes the text with only the sources it cites', () => {
    const md = studyMarkdown(result, 'Formula sheet: motion');
    expect(md.startsWith('# Formula sheet: motion')).toBe(true);
    expect(md).toContain('`F = m * a`');
    expect(md).toContain('- [1] physics.pdf, part 3');
    expect(md).toContain('- [2] notes.txt, part 1');
    expect(md).not.toContain('unused.txt');
  });

  it('makes a safe file name', () => {
    expect(safeFileName('Formula sheet: motion/forces?', 'md')).toBe('Formula sheet motion forces.md');
    expect(safeFileName('???', 'pptx')).toBe('Atlantis study.pptx');
    expect(safeFileName('Résumé — 履歴書', 'pdf')).toBe('Résumé — 履歴書.pdf');
    expect(safeFileName('Report: Q4 <final>', 'md')).toBe('Report Q4 final.md');
    expect(safeFileName('...', 'txt')).toBe('Atlantis study.txt');
  });

  it('saves through the picker and removes its cache copy', async () => {
    (saveDocuments as jest.Mock).mockResolvedValueOnce([{ name: 'Sheet.md' }]);
    expect(await saveMarkdown('Résumé.md', 'hello')).toBe('Sheet.md');
    expect(RNFS.writeFile).toHaveBeenCalledWith(expect.stringContaining('Résumé.md'), 'hello', 'utf8');
    expect(RNFS.unlink).toHaveBeenCalled();
  });

  it('returns null when the picker is closed and still removes the cache copy', async () => {
    (saveDocuments as jest.Mock).mockRejectedValueOnce({ code: 'OPERATION_CANCELED' });
    expect(await saveMarkdown('Sheet.md', 'hello')).toBeNull();
    expect(RNFS.unlink).toHaveBeenCalled();
  });

  it('does not treat an empty picker reply as a saved file, and lets the person save again after a cancel', async () => {
    (saveDocuments as jest.Mock)
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce({ code: 'OPERATION_CANCELED' })
      .mockResolvedValueOnce([{ name: null }]);
    expect(await saveMarkdown('Sheet.md', 'hello')).toBeNull();
    expect(await saveMarkdown('Sheet.md', 'hello')).toBeNull();
    expect(await saveMarkdown('Sheet.md', 'hello')).toBe('Sheet.md');
    expect(saveDocuments).toHaveBeenCalledTimes(3);
    expect(RNFS.unlink).toHaveBeenCalledTimes(3);
  });

  it('keeps a non-cancel error from the picker and cleans up the cache copy', async () => {
    (saveDocuments as jest.Mock).mockRejectedValueOnce(new Error('storage full'));
    await expect(saveMarkdown('Sheet.md', 'hello')).rejects.toThrow('storage full');
    expect(RNFS.unlink).toHaveBeenCalled();
  });

  it('handles saved, cancelled, empty and cancelled-then-saved replies for an existing file', async () => {
    (saveDocuments as jest.Mock)
      .mockResolvedValueOnce([{ name: 'Audio.wav' }])
      .mockRejectedValueOnce({ code: 'OPERATION_CANCELED' })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ name: 'Audio.wav' }]);
    expect(await saveExistingFile('/cache/Audio.wav', 'Audio.wav', 'audio/wav')).toBe('Audio.wav');
    expect(await saveExistingFile('/cache/Audio.wav', 'Audio.wav', 'audio/wav')).toBeNull();
    expect(await saveExistingFile('/cache/Audio.wav', 'Audio.wav', 'audio/wav')).toBeNull();
    expect(await saveExistingFile('/cache/Audio.wav', 'Audio.wav', 'audio/wav')).toBe('Audio.wav');
  });

  it('does not write the cache file when the writer fails', async () => {
    const write = jest.fn(async () => { throw new Error('disk full'); });
    await expect(saveToPhone('x.txt', 'text/plain', write)).rejects.toThrow('disk full');
    expect(saveDocuments).not.toHaveBeenCalled();
    expect(RNFS.unlink).toHaveBeenCalled();
  });
});
