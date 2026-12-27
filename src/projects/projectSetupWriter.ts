/**
 * Writes a new project's setup files (see setupFiles.ts for which files each style gets) into the project's documents,
 * and indexes each one like any other project document, so its chats can read them from the first message.
 */
import RNFS from 'react-native-fs';
import { ragService } from '../services/rag';
import { useProjectStore } from '../stores/projectStore';
import { writeSetupFiles, type AgentStyle } from './setupFiles';

const STYLED_KINDS: readonly AgentStyle[] = ['writing', 'therapy', 'work', 'business', 'accounting', 'research'];

/** The style a project kind starts with. Kinds with setup files keep their own style; the rest (general, school, coding) get none. */
export const styleForKind = (kind?: string): AgentStyle =>
  (STYLED_KINDS as readonly string[]).includes(kind ?? '') ? kind as AgentStyle : 'general';

/** Writes and indexes the setup files for a newly created project. Returns the names written. */
export async function writeProjectSetupFiles(project: { id: string; kind?: string }): Promise<string[]> {
  const dir = `${RNFS.DocumentDirectoryPath}/project_${project.id}`;
  await RNFS.mkdir(dir);
  return writeSetupFiles(styleForKind(project.kind), async (file) => {
    const path = `${dir}/${file.name}`;
    await RNFS.writeFile(path, file.content, 'utf8');
    try {
      await ragService.indexDocument({ projectId: project.id, filePath: path, fileName: file.name, fileSize: file.content.length });
    } catch (e: any) {
      if (!/already in the knowledge base/.test(String(e?.message))) throw e;
    }
  });
}

/** Old writing projects had no "Book so far.md". Adds the empty file once; it never changes existing documents. */
const BOOK_FILE = 'Book so far.md';
let migrating: Promise<string[]> | null = null;

export async function migrateWritingProjects(): Promise<string[]> {
  if (migrating) return migrating;
  const run = async (): Promise<string[]> => {
    const persist = useProjectStore.persist;
    if (persist?.hasHydrated?.() === false) await persist.rehydrate();
    const projects = useProjectStore.getState().projects
      .filter((p) => (p.kind === 'writing' || p.id === 'writing-helper') && !p.pinVerifier && !p.protectedBlob);
    const written: string[] = [];
    for (const project of projects) {
      const docs = await ragService.getDocumentsByProject(project.id);
      if (docs.some((d: { name: string }) => d.name.toLowerCase() === BOOK_FILE.toLowerCase())) continue;
      const dir = `${RNFS.DocumentDirectoryPath}/project_${project.id}`;
      const path = `${dir}/${BOOK_FILE}`;
      const content = '# Book so far\n';
      await RNFS.mkdir(dir);
      await RNFS.writeFile(path, content, 'utf8');
      try {
        await ragService.indexDocument({ projectId: project.id, filePath: path, fileName: BOOK_FILE, fileSize: content.length });
      } catch (e: any) {
        if (!/already in the knowledge base/.test(String(e?.message))) throw e;
      }
      written.push(project.id);
    }
    return written;
  };
  migrating = run().finally(() => { migrating = null; });
  return migrating;
}
