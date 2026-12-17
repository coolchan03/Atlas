/**
 * Writes a new project's setup files (see setupFiles.ts for which files each style gets) into the project's documents,
 * and indexes each one like any other project document, so its chats can read them from the first message.
 */
import RNFS from 'react-native-fs';
import { ragService } from '../services/rag';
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
