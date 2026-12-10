/**
 * Search finds a passage in your documents, and never one from a locked project. Real SQLite (the harness); nothing else is faked.
 */
import { installRealSqlite } from '../../harness/sqliteFake';

it('finds the passage in an open project and leaves out a locked project with the same words', async () => {
  installRealSqlite();
  const { ragDatabase: db } = require('../../../src/services/rag/database');
  const { searchDocuments } = require('../../../src/search/documentSearch');
  await db.ensureReady();
  const open = db.insertDocument({ projectId: 'tax', name: 'return-notes.txt', path: '/notes', size: 1 });
  db.insertChunks(open, [{ content: 'The tax return is due on the fifteenth of April.', position: 0 }]);
  const locked = db.insertDocument({ projectId: 'vault', name: 'private.txt', path: '/private', size: 1 });
  db.insertChunks(locked, [{ content: 'The tax return password is hidden here.', position: 0 }]);

  const hits = searchDocuments('tax return', [
    { id: 'tax', name: 'Taxes', description: '' },
    { id: 'vault', name: 'Vault', description: '', pinVerifier: 'pin' },
  ]);

  expect(hits.map((h: { title: string }) => h.title)).toEqual(['return-notes.txt']);
  expect(hits[0].detail).toContain('tax return');
  expect(hits[0].detail).toContain('Taxes');
  expect(hits[0].route).toBe('KnowledgeBase');
});
