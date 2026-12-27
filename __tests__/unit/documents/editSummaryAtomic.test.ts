import RNFS from 'react-native-fs';
import { atomicCopyFile } from '../../../src/documents/atomicSave';
import { changeLines, hasRealChange, visibleEditDiff } from '../../../src/documents/editSummary';

const mocked = RNFS as unknown as { copyFile: jest.Mock; moveFile: jest.Mock; unlink: jest.Mock };

beforeEach(() => {
  jest.clearAllMocks();
  mocked.copyFile.mockResolvedValue(undefined);
  mocked.moveFile.mockResolvedValue(undefined);
  mocked.unlink.mockResolvedValue(undefined);
});

describe('atomic document copy save (C09, H16)', () => {
  it('copies to a part file and moves it into place in one step', async () => {
    await atomicCopyFile('/in.docx', '/out (edited).docx');
    expect(mocked.copyFile).toHaveBeenCalledTimes(1);
    const [from, part] = mocked.copyFile.mock.calls[0];
    expect(from).toBe('/in.docx');
    expect(part).toMatch(/^\/out \(edited\)\.docx\.part-/);
    expect(mocked.moveFile).toHaveBeenCalledWith(part, '/out (edited).docx');
    expect(mocked.unlink).not.toHaveBeenCalled();
  });

  it('removes the part file and rethrows when the copy fails, so no broken copy is left behind', async () => {
    mocked.copyFile.mockRejectedValueOnce(new Error('disk full'));
    await expect(atomicCopyFile('/in.docx', '/out.docx')).rejects.toThrow('disk full');
    const part = mocked.copyFile.mock.calls[0][1];
    expect(mocked.unlink).toHaveBeenCalledWith(part);
    expect(mocked.moveFile).not.toHaveBeenCalled();
  });

  it('cleans up the part file when the final move fails', async () => {
    mocked.moveFile.mockRejectedValueOnce(new Error('rename failed'));
    await expect(atomicCopyFile('/in.docx', '/out.docx')).rejects.toThrow('rename failed');
    const part = mocked.copyFile.mock.calls[0][1];
    expect(mocked.unlink).toHaveBeenCalledWith(part);
  });
});

describe('visible edit diff (C09)', () => {
  it('shows removed and added text, cells, additions and caps a long list', () => {
    expect(changeLines([{ oldText: 'Pets: no', newText: 'Pets: cats only' }, { added: 'New paragraph' }, { cell: 'B1', value: 12 }]))
      .toEqual(['- Pets: no', '+ Pets: cats only', '+ New paragraph', '~ B1 = 12']);
    expect(visibleEditDiff([{ oldText: 'a', newText: 'b' }])).toBe('Changes:\n- a\n+ b');
    const many = Array.from({ length: 15 }, (_, i) => ({ added: `line ${i}` }));
    const shown = visibleEditDiff(many, 12);
    expect(shown).toContain('…and 3 more change(s).');
    expect(shown.split('\n')).toHaveLength(14);
    expect(visibleEditDiff([])).toBe('');
    expect(hasRealChange([{ oldText: 'same', newText: 'same' }])).toBe(false);
    expect(hasRealChange([{ cell: 'A1', value: 'x' }])).toBe(true);
  });
});
