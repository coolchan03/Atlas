import { ragService } from '../services/rag';

/** The names of the documents in one project, for the required-documents check. A team with no project has none. */
export async function projectDocumentNames(projectId: string | undefined): Promise<string[]> {
  if (!projectId) return [];
  try {
    return (await ragService.getDocumentsByProject(projectId)).map((d) => d.name);
  } catch {
    return [];
  }
}
