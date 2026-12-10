/**
 * Save a project's documents as a named snapshot, change the project, then roll back: the saved document comes back
 * with its bytes, and the document added since is gone. The phone's file storage and SQLite are the device boundary.
 */
import { installRealSqlite } from '../../harness/sqliteFake';

const files = new Map<string, Buffer>();
const dirs = new Set<string>();

function fakeFs() {
  const fs = require('react-native-fs');
  fs.DocumentDirectoryPath = '/docs';
  fs.exists = async (p: string) => files.has(p) || dirs.has(p);
  fs.mkdir = async (p: string) => { dirs.add(p); };
  fs.stat = async (p: string) => { if (!files.has(p)) throw new Error('Missing file'); return { size: files.get(p)!.length }; };
  fs.readFile = async (p: string, enc: string) => {
    if (!files.has(p)) throw new Error('Missing file');
    return files.get(p)!.toString(enc === 'base64' ? 'base64' : 'utf8');
  };
  fs.writeFile = async (p: string, d: string, enc: string) => { files.set(p, Buffer.from(d, enc === 'base64' ? 'base64' : 'utf8')); };
  fs.unlink = async (p: string) => { files.delete(p); };
  fs.readDir = async (dir: string) => Array.from(files.keys())
    .filter((k) => k.startsWith(`${dir}/`))
    .map((k) => ({ name: k.slice(dir.length + 1), path: k, isFile: () => true }));
}

async function setup() {
  files.clear(); dirs.clear();
  installRealSqlite();
  fakeFs();
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { ragService } = require('../../../src/services/rag');
  const { takeProjectSnapshot, listProjectSnapshots, rollbackProjectSnapshot } = require('../../../src/atlasTools/projectSnapshots');
  const project = useProjectStore.getState().createProject({ name: 'Novel', description: '', systemPrompt: '', icon: '#1D4ED8' });
  return { ragService, projectId: project.id as string, takeProjectSnapshot, listProjectSnapshots, rollbackProjectSnapshot };
}

async function addDocument(ragService: any, projectId: string, name: string, text: string) {
  const path = `/docs/${name}`;
  files.set(path, Buffer.from(text, 'utf8'));
  await ragService.appendProjectDocuments([{
    projectId, name, path, size: Buffer.byteLength(text), enabled: true, createdAt: '2026-01-01',
    chunks: [{ content: text, position: 0 }],
  }]);
}

it('rolls a project back to a named snapshot: the saved document returns with its bytes and the newer one is removed', async () => {
  const { ragService, projectId, takeProjectSnapshot, listProjectSnapshots, rollbackProjectSnapshot } = await setup();
  await addDocument(ragService, projectId, 'Chapter1.txt', 'first draft of chapter one');

  const snap = await takeProjectSnapshot(projectId, 'Before the rewrite');
  expect(snap).toMatchObject({ name: 'Before the rewrite', projectId, documents: 1 });
  expect(await listProjectSnapshots(projectId)).toEqual([expect.objectContaining({ id: snap.id })]);

  // The big change: the chapter is replaced and a new document arrives.
  for (const d of await ragService.getDocumentsByProject(projectId)) await ragService.deleteDocument(d.id);
  await addDocument(ragService, projectId, 'Chapter1-rewrite.txt', 'a rewrite that went wrong');
  await addDocument(ragService, projectId, 'Notes.txt', 'new notes');

  expect(await rollbackProjectSnapshot(snap.id)).toBe(1);

  const docs = await ragService.getDocumentsByProject(projectId);
  expect(docs.map((d: any) => d.name)).toEqual(['Chapter1.txt']);
  expect(files.get(docs[0].path)!.toString('utf8')).toBe('first draft of chapter one');
  expect(await ragService.getDocumentChunks(docs[0].id)).toEqual([expect.objectContaining({ content: 'first draft of chapter one' })]);
});
