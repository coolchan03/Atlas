/**
 * Writes a new project's setup files (see setupFiles.ts for which files each style gets) into the project's documents,
 * and indexes each one like any other project document, so its chats can read them from the first message.
 */
import RNFS from 'react-native-fs';
import { ragService } from '../services/rag';
import { writeSetupFiles, type AgentStyle } from './setupFiles';

/** The style a project kind starts with. Writing, therapy and work projects get their setup files; the rest get none. */
export const styleForKind = (kind?: string): AgentStyle =>
  kind === 'writing' || kind === 'therapy' || kind === 'work' || kind === 'business' ? kind : 'general';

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
