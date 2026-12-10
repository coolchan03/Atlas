/**
 * Duplicate detection on import: importing the same file twice into a project keeps one copy.
 * Only the SQLite boundary and the text extractor are faked; the indexing code is the real code.
 */

type Row = Record<string, unknown>;
const tables: { rag_documents: Row[]; rag_chunks: Row[] } = { rag_documents: [], rag_chunks: [] };
let nextId = 1;

function fakeExecuteSync(sql: string, params: unknown[] = []): { rows: Row[]; insertId?: number; rowsAffected: number } {
  if (sql.startsWith('INSERT INTO rag_documents')) {
    const [project_id, name, path, size, created_at, content_hash] = params;
    const id = nextId++;
    tables.rag_documents.push({ id, project_id, name, path, size, created_at, content_hash, enabled: 1 });
    return { rows: [], insertId: id, rowsAffected: 1 };
  }
  if (sql.startsWith('INSERT INTO rag_chunks')) {
    const [content, doc_id, position] = params;
    const id = nextId++;
    tables.rag_chunks.push({ id, content, doc_id, position });
    return { rows: [], insertId: id, rowsAffected: 1 };
  }
  if (sql.includes('FROM rag_documents WHERE project_id = ? AND content_hash')) {
    const [project_id, hash] = params;
    return { rows: tables.rag_documents.filter((d) => d.project_id === project_id && d.content_hash === hash).slice(0, 1), rowsAffected: 0 };
  }
  if (sql.includes('FROM rag_documents WHERE project_id = ?')) {
    const [project_id] = params;
    return { rows: tables.rag_documents.filter((d) => d.project_id === project_id), rowsAffected: 0 };
  }
  return { rows: [], insertId: 0, rowsAffected: 0 };
}

const mockDb = {
  executeSync: jest.fn(fakeExecuteSync),
  execute: jest.fn(() => Promise.resolve({ rows: [], insertId: 0, rowsAffected: 0 })),
  close: jest.fn(),
};

jest.mock('@op-engineering/op-sqlite', () => ({ open: jest.fn(() => mockDb) }));

jest.mock('../../../src/utils/logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../../src/services/documentService', () => ({
  documentService: { processDocumentFromPath: jest.fn() },
}));

jest.mock('../../../src/services/rag/embedding', () => ({
  embeddingService: {
    load: jest.fn(() => Promise.resolve()),
    embed: jest.fn((text: string) => Promise.resolve(new Array(384).fill(0).map((_, i) => Math.sin(i + text.length)))),
    embedBatch: jest.fn((texts: string[]) => Promise.resolve(texts.map((t) => new Array(384).fill(0).map((_, i) => Math.sin(i + t.length))))),
    isLoaded: jest.fn(() => true),
    unload: jest.fn(() => Promise.resolve()),
    getDimension: jest.fn(() => 384),
  },
}));

import { ragService } from '../../../src/services/rag';
import { ragDatabase } from '../../../src/services/rag/database';
import { documentService } from '../../../src/services/documentService';

const mockExtract = documentService.processDocumentFromPath as jest.Mock;

describe('importing the same file twice', () => {
  beforeEach(() => {
    tables.rag_documents = [];
    tables.rag_chunks = [];
    nextId = 1;
    mockDb.executeSync.mockClear();
    (ragDatabase as any).ready = false;
    (ragDatabase as any).db = null;
    mockExtract.mockResolvedValue({
      id: 'a1', type: 'document', uri: '/docs/notes.txt', fileName: 'notes.txt',
      textContent: 'The lease starts on March first and renews each year unless either side gives notice.', fileSize: 80,
    });
  });

  it('keeps one copy of the document, with its chunks indexed once', async () => {
    await ragService.indexDocument({ projectId: 'p1', filePath: '/docs/notes.txt', fileName: 'notes.txt', fileSize: 80 });
    const secondImport = ragService.indexDocument({ projectId: 'p1', filePath: '/docs/notes.txt', fileName: 'notes.txt', fileSize: 80 });

    await expect(secondImport).rejects.toThrow('already in the knowledge base');
    expect(tables.rag_documents).toHaveLength(1);
    const chunkCount = tables.rag_chunks.length;
    expect(chunkCount).toBeGreaterThan(0);
    expect(tables.rag_chunks.every((c) => c.doc_id === tables.rag_documents[0].id)).toBe(true);
  });
});
