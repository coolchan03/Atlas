/**
 * A textbook bigger than the all-in-one sync message goes across in pieces: text first, then the file in 4 MB pieces, checked,
 * then added to the project with its searchable text. The phone's file storage and SQLite are the device boundary.
 */
import { installRealSqlite } from '../harness/sqliteFake';

const files = new Map<string, Buffer>();
function fakeFs() {
  const fs = require('react-native-fs');
  fs.DocumentDirectoryPath = '/docs';
  fs.exists = async (p: string) => files.has(p);
  fs.mkdir = async () => undefined;
  fs.stat = async (p: string) => ({ size: files.get(p)!.length });
  fs.read = async (p: string, len: number, pos: number) => files.get(p)!.subarray(pos, pos + len).toString('base64');
  fs.writeFile = async (p: string, d: string) => { files.set(p, Buffer.from(d, 'base64')); };
  fs.appendFile = async (p: string, d: string) => { files.set(p, Buffer.concat([files.get(p)!, Buffer.from(d, 'base64')])); };
  fs.unlink = async (p: string) => { files.delete(p); };
  fs.moveFile = async (a: string, b: string) => { files.set(b, files.get(a)!); files.delete(a); };
}

async function setup() {
  files.clear();
  installRealSqlite();
  fakeFs();
  const { useProjectStore } = require('../../src/stores/projectStore');
  const { ragService } = require('../../src/services/rag');
  const docs = require('../../src/services/nearbySync/projectDocs');
  const project = useProjectStore.getState().createProject({ name: 'REG', description: '', systemPrompt: '', icon: '#1D4ED8' });
  return { ragService, docs, projectId: project.id as string };
}

async function addBook(ragService: any, projectId: string, size: number) {
  const book = Buffer.alloc(size, 5);
  files.set('/docs/book.pdf', book);
  await ragService.appendProjectDocuments([{ projectId, name: 'Textbook.pdf', path: '/docs/book.pdf', size, enabled: true, createdAt: '2026-01-01',
    chunks: Array.from({ length: 6000 }, (_, i) => ({ content: `Chapter text number ${i} about basis and gains`, position: i })) }]);
  return book;
}

it('sends a 9 MB textbook to a phone that lacks it, intact and searchable, and sends nothing to a phone that has it', async () => {
  const { ragService, docs, projectId } = await setup();
  const book = await addBook(ragService, projectId, 9 * 1024 * 1024 + 11);
  const pieces: any[] = []; const reports: any[] = [];
  expect(await docs.sendMissingDocs([projectId], [], { send: async (p: any) => { pieces.push(JSON.parse(JSON.stringify(p))); }, report: (p: any) => reports.push(p) })).toBe(1);
  expect(pieces.filter((p) => p.kind === 'docfile')).toHaveLength(3);
  expect(reports.map((r) => r.piece)).toEqual([1, 2, 3]);
  expect(reports[0]).toMatchObject({ name: 'Textbook.pdf', doc: 1, docs: 1, pieces: 3 });
  expect(pieces.filter((p) => p.kind === 'doctext').length).toBeGreaterThan(0);
  expect(await docs.sendMissingDocs([projectId], await docs.docsOnPhone([projectId]), { send: async () => { throw new Error('should not send'); } })).toBe(0);

  // The other phone: no copy of the book yet.
  for (const d of await ragService.getDocumentsByProject(projectId)) await ragService.deleteDocument(d.id);
  files.delete('/docs/book.pdf');
  expect(await ragService.getDocumentsByProject(projectId)).toHaveLength(0);
  let added = false;
  for (const p of pieces.filter((q: any) => q.kind !== 'docmanifest')) added = p.kind === 'doctext' ? (docs.receiveDocText(p), added) : (await docs.receiveDocFile(p)) || added;
  expect(added).toBe(true);
  const [doc] = await ragService.getDocumentsByProject(projectId);
  expect(doc).toMatchObject({ name: 'Textbook.pdf', size: book.length });
  expect(files.get(doc.path)!.equals(book)).toBe(true);
  expect((await ragService.getDocumentChunks(doc.id)).length).toBe(6000);
  // Receiving the same book again changes nothing.
  for (const p of pieces.filter((q: any) => q.kind !== 'docmanifest')) { if (p.kind === 'doctext') docs.receiveDocText(p); else await docs.receiveDocFile(p); }
  expect(await ragService.getDocumentsByProject(projectId)).toHaveLength(1);
});

it('refuses a damaged piece and leaves the project without the document', async () => {
  const { ragService, docs, projectId } = await setup();
  await addBook(ragService, projectId, 5 * 1024 * 1024);
  const pieces: any[] = []; const reports: any[] = [];
  await docs.sendMissingDocs([projectId], [], { send: async (p: any) => { pieces.push(JSON.parse(JSON.stringify(p))); }, report: (p: any) => reports.push(p) });
  for (const d of await ragService.getDocumentsByProject(projectId)) await ragService.deleteDocument(d.id);
  const bad = Buffer.from(pieces[pieces.length - 1].data, 'base64'); bad[0] ^= 1;
  pieces[pieces.length - 1].data = bad.toString('base64');
  let error = '';
  for (const p of pieces.filter((q: any) => q.kind !== 'docmanifest')) { try { if (p.kind === 'doctext') docs.receiveDocText(p); else await docs.receiveDocFile(p); } catch (e: any) { error = e.message; } }
  expect(error).toMatch(/checksum/i);
  expect(await ragService.getDocumentsByProject(projectId)).toHaveLength(0);
});

it('says how far along an arriving document is, and nothing once its last piece is in', () => {
  const { receivingProgress } = require('../../src/services/nearbySync/projectDocs');
  const piece = (index: number, total: number) => ({ kind: 'docfile', key: 'k', meta: { name: 'Book.pdf' }, index, total, data: '' });
  expect(receivingProgress(piece(0, 4))).toEqual({ label: 'Book.pdf', doc: 0, docs: 0, percent: 25, receiving: true });
  expect(receivingProgress(piece(2, 4))?.percent).toBe(75);
  expect(receivingProgress(piece(3, 4))).toBeUndefined();
});

it('removes the half-received file when sync stops partway through a document', async () => {
  const { ragService, docs, projectId } = await setup();
  await addBook(ragService, projectId, 9 * 1024 * 1024);
  const pieces: any[] = [];
  await docs.sendMissingDocs([projectId], [], { send: async (p: any) => { pieces.push(JSON.parse(JSON.stringify(p))); }, report: () => undefined });
  for (const d of await ragService.getDocumentsByProject(projectId)) await ragService.deleteDocument(d.id);
  const filePieces = pieces.filter((p) => p.kind === 'docfile');
  require('react-native-fs').readDir = async () => [...files.keys()].filter((k) => k.endsWith('.part')).map((path) => ({ path, name: path.split('/').pop() }));
  await docs.receiveDocFile(filePieces[0]);
  expect([...files.keys()].some((k) => k.endsWith('.part'))).toBe(true);
  await docs.clearStagedDocuments();
  expect([...files.keys()].some((k) => k.endsWith('.part'))).toBe(false);
  await expect(docs.receiveDocFile(filePieces[1])).rejects.toThrow(/start of this document is missing/); // nothing staged, so the sender is told to resend
});

it('says so when a later piece arrives after the phone lost the start of the document', async () => {
  const { ragService, docs, projectId } = await setup();
  await addBook(ragService, projectId, 9 * 1024 * 1024);
  const pieces: any[] = [];
  await docs.sendMissingDocs([projectId], [], { send: async (p: any) => { pieces.push(JSON.parse(JSON.stringify(p))); }, report: () => undefined });
  for (const d of await ragService.getDocumentsByProject(projectId)) await ragService.deleteDocument(d.id);
  const filePieces = pieces.filter((p) => p.kind === 'docfile');
  await expect(docs.receiveDocFile(filePieces[1])).rejects.toThrow(/start of this document is missing/);
});

it('announces the files first so the receiving phone can say what is coming', async () => {
  const { ragService, docs, projectId } = await setup();
  await addBook(ragService, projectId, 9 * 1024 * 1024);
  const pieces: any[] = [];
  await docs.sendMissingDocs([projectId], [], { send: async (p: any) => { pieces.push(JSON.parse(JSON.stringify(p))); }, report: () => undefined });
  expect(pieces[0]).toEqual({ kind: 'docmanifest', docs: [{ name: 'Textbook.pdf', size: 9 * 1024 * 1024 }] });
  docs.receiveDocInfo(pieces[0]);
  expect(docs.manifestSummary()).toBe('1 file: 1 PDF');
  const first = pieces.find((p) => p.kind === 'docfile');
  expect(docs.receivingProgress(first)).toMatchObject({ label: 'Textbook.pdf (1 file: 1 PDF)', doc: 1, docs: 1, receiving: true });
  expect(() => docs.receiveDocInfo({ kind: 'docmanifest', docs: 'nope' })).toThrow(/Damaged/);
});
