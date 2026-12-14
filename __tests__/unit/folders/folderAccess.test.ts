const mockFiles = new Map<string, string>();
jest.mock('react-native-fs', () => ({
  __esModule: true,
  default: {
    exists: async (p: string) => mockFiles.has(p),
    mkdir: async () => undefined,
    moveFile: async (from: string, to: string) => {
      if (!mockFiles.has(from)) throw new Error('not found');
      mockFiles.set(to, mockFiles.get(from)!); mockFiles.delete(from);
    },
    readDir: async () => [],
  },
}));
import { applyMoves, undoLastMoves, canUndo } from '../../../src/folders/folderAccess';

describe('moving files in a tidy-up', () => {
  beforeEach(() => {
    mockFiles.clear();
    mockFiles.set('/d/a.pdf', 'new');
    mockFiles.set('/d/Documents/a.pdf', 'old');
  });

  it('never overwrites a file, and undo puts it back', async () => {
    const r = await applyMoves('/d/', [{ from: 'a.pdf', to: 'Documents/a.pdf', reason: 'documents' }]);
    expect(r).toEqual({ moved: 1, failed: [] });
    expect(mockFiles.get('/d/Documents/a.pdf')).toBe('old');
    expect(mockFiles.get('/d/Documents/a (2).pdf')).toBe('new');
    expect(canUndo()).toBe(true);
    expect(await undoLastMoves()).toBe(1);
    expect(mockFiles.get('/d/a.pdf')).toBe('new');
  });

  it('reports a file that is not there instead of stopping', async () => {
    const r = await applyMoves('/d', [{ from: 'missing.pdf', to: 'Documents/missing.pdf', reason: 'documents' }, { from: 'a.pdf', to: 'Docs/a.pdf', reason: 'x' }]);
    expect(r).toEqual({ moved: 1, failed: ['missing.pdf'] });
  });
});
