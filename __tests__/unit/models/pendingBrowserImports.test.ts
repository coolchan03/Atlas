/**
 * MODEL-05 pending browser imports: a browser launch is remembered across restarts and
 * is removed only after a validated import.
 */
import {
  forgetPendingBrowserImport,
  rememberPendingBrowserImport,
  sanitizePendingImports,
  usePendingBrowserImports,
  PENDING_BROWSER_IMPORTS_KEY,
} from '../../../src/models/pendingBrowserImports';
import { buildSourceInfo } from '../../../src/models/browserDownload';

const source = (fileName: string) => buildSourceInfo({
  modelId: 'org/model', fileName, sizeBytes: 1000, revision: 'v1',
  downloadUrl: `https://huggingface.co/org/model/resolve/v1/${fileName}`,
  gated: 'auto',
});

describe('pending browser imports', () => {
  beforeEach(() => {
    usePendingBrowserImports.setState({ items: [] });
  });

  it('sanitizes persisted rows: drops bad entries, removes duplicates and keeps the newest first', () => {
    expect(sanitizePendingImports(null)).toEqual([]);
    expect(sanitizePendingImports([{ key: '', fileName: 'a' }, { key: 'k', fileName: '' }, 'bad'])).toEqual([]);
    const clean = sanitizePendingImports([
      { key: 'a', fileName: 'a.gguf', modelType: 'odd', role: 'nope', sizeBytes: '42', revision: '' },
      { key: 'a', fileName: 'copy.gguf' },
      { key: 'b', fileName: 'b.zip', modelType: 'image', role: 'vision', createdAt: 5, gated: true },
    ]);
    expect(clean).toHaveLength(2);
    expect(clean[0]).toMatchObject({
      key: 'a', fileName: 'a.gguf', modelType: 'text', role: 'main', sizeBytes: 42, revision: 'main', gated: false,
    });
    expect(clean[1]).toMatchObject({ key: 'b', modelType: 'image', role: 'vision', createdAt: 5, gated: true });
  });

  it('caps the list at 12 rows', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ key: `k${i}`, fileName: `f${i}.gguf` }));
    expect(sanitizePendingImports(many)).toHaveLength(12);
  });

  it('remembers one row per file, removes it on success and stores under a stable key', () => {
    expect(PENDING_BROWSER_IMPORTS_KEY).toBe('atlas-pending-browser-imports');
    const first = source('model.gguf');
    rememberPendingBrowserImport(first, 100);
    rememberPendingBrowserImport(source('other.gguf'), 101);
    rememberPendingBrowserImport(first, 102);
    const items = usePendingBrowserImports.getState().items;
    expect(items.map((item) => item.fileName)).toEqual(['model.gguf', 'other.gguf']);
    expect(items[0]).toMatchObject({ createdAt: 102, revision: 'v1', gated: true });
    forgetPendingBrowserImport(first.key);
    expect(usePendingBrowserImports.getState().items.map((item) => item.fileName)).toEqual(['other.gguf']);
    usePendingBrowserImports.getState().clear();
    expect(usePendingBrowserImports.getState().items).toEqual([]);
  });

  it('caps remembered rows at 12 and keeps the newest', () => {
    for (let i = 0; i < 15; i++) rememberPendingBrowserImport(source(`f${i}.gguf`), i);
    const items = usePendingBrowserImports.getState().items;
    expect(items).toHaveLength(12);
    expect(items[0].fileName).toBe('f14.gguf');
    expect(items.find((item) => item.fileName === 'f0.gguf')).toBeUndefined();
  });
});
