/**
 * The reading queue for a project: its documents, in name order, as items waiting to be read. The queue rules are in
 * researchDraft/readingQueue.ts; this builds the queue from the project's documents, and only reads their names.
 */
import { enqueueReading, nextQueued, type ReadingItem } from '../researchDraft/readingQueue';
import { notebookSources } from '../services/notebookSources';

export interface ProjectReading {
  queue: ReadingItem[];
  next: ReadingItem | undefined;
}

export async function projectReadingQueue(projectId: string): Promise<ProjectReading> {
  const sources = await notebookSources(projectId);
  const queue = sources.reduce<ReadingItem[]>((q, s) => enqueueReading(q, {
    id: `${projectId}:doc-${s.id}`,
    projectId,
    title: s.name,
    kind: /\.pdf$/i.test(s.name) ? 'pdf' : 'text',
    status: 'queued',
  }), []);
  return { queue, next: nextQueued(queue) };
}
