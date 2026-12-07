/** The text of each story document in a project, in the order its chunks were stored. */
import { ragService } from '../services/rag';
import type { StoryPart } from './continuity';

export async function exportStoryParts(projectId: string): Promise<StoryPart[]> {
  const docs = await ragService.exportProjectDocuments(projectId);
  return docs.map((d) => ({
    name: d.name,
    text: [...d.chunks].sort((a, b) => a.position - b.position).map((c) => c.content).join('\n'),
  })).filter((p) => p.text.trim().length > 0);
}
