/**
 * Finds the passages of your documents (knowledge base and project files) that contain what you typed. Reads the local document
 * index only; locked projects and the hidden language course are skipped, the same as chats.
 */
import { ragDatabase } from '../services/rag/database';
import logger from '../utils/logger';
import { canSearchProject, type SearchHit, type SearchData } from './searchIndex';

const PER_PROJECT = 5;
const SNIPPET = 90;

/** A short piece of the passage around the first match, with the match left in. */
export function snippetAround(content: string, query: string): string {
  const flat = content.replace(/\s+/g, ' ').trim();
  const at = flat.toLowerCase().indexOf(query.toLowerCase());
  const start = Math.max(0, (at < 0 ? 0 : at) - 30);
  const piece = flat.slice(start, start + SNIPPET);
  return `${start > 0 ? '…' : ''}${piece}${start + SNIPPET < flat.length ? '…' : ''}`;
}

export function searchDocuments(query: string, projects: SearchData['projects']): SearchHit[] {
  const q = query.trim();
  if (q.length < 2) return [];
  const hits: SearchHit[] = [];
  for (const project of projects.filter(canSearchProject)) {
    let found: ReturnType<typeof ragDatabase.findChunksContaining> = [];
    try { found = ragDatabase.findChunksContaining(project.id, [q], PER_PROJECT); } catch (error) {
      logger.warn('[DocSearch] could not search documents:', error instanceof Error ? error.message : String(error));
    }
    for (const chunk of found) {
      hits.push({
        kind: 'document', id: `${project.id}:${chunk.doc_id}:${chunk.position}`, title: chunk.name,
        detail: `${snippetAround(chunk.content, q)} · ${project.name}`,
        route: 'KnowledgeBase', params: { projectId: project.id }, icon: 'file-text', score: 2,
      });
    }
  }
  return hits;
}
