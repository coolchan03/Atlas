import { logIgnored } from '../utils/logIgnored';
import { chunkPlace, relevantExcerpts, type Excerpt } from './sources';
import type { Course } from './store';
import { looksLikeQuestions } from '../study/bookQuestions';
import { isOutlineDocument } from '../cpa/outline';
import { documentStanding } from '../standards/authority';
import { crossReferences, refScore } from '../services/rag/sectionRefs';
import { isEnabled, isReference, isTeaching } from '../standards/docRoles';
import { supersededEditions } from '../standards/taxSources';

/** The passages that the given passages point to by section number, one pointer each, not repeating any passage already held. */
export async function followPointers<T extends { name: string; content: string; position?: number; doc_id?: number }>(held: T[], lookup: (query: string) => Promise<{ chunks: T[] } | undefined>): Promise<T[]> {
  const out: T[] = [];
  const key = (c: T) => `${c.doc_id}:${c.position}`;
  const have = new Set(held.map(key));
  for (const c of held) {
    const ref = crossReferences(String(c.content), 1)[0];
    if (!ref) continue;
    const r = await lookup(ref.needles[0]);
    const hit = (r?.chunks ?? []).find((x) => !have.has(key(x)) && refScore(String(x.content), [ref]) >= 2);
    if (hit) { have.add(key(hit)); out.push(hit); }
  }
  return out;
}

/**
 * Passages from ALL the documents of the course's project that match the square. Teaching documents (textbooks, publications, study packs)
 * give the best passage of each book, two at most from one, so no book crowds out the others. Reference documents (the Code, regulations,
 * bulletins, standards) give their passages for the exact section the square is about, to check the lesson against, and are marked so the
 * lesson is not written from raw statute text. An older edition of a work is left out when a newer one is in the project.
 */
async function projectExcerpts(projectId: string | undefined, query: string): Promise<Excerpt[]> {
  if (!projectId) return [];
  try {
    const { ragService } = require('../services/rag');
    const docs: Array<{ name: string; enabled?: number | boolean }> = await ragService.getDocumentsInScope(projectId);
    const old = supersededEditions(docs.filter(isEnabled).map((d) => d.name));
    const usable = (n: string) => !old.has(n) && !isOutlineDocument(n);
    type Chunk = { name: string; content: string; position?: number; doc_id?: number };
    const best = async (include: (n: string) => boolean, topK: number, perDocMax: number): Promise<Chunk[]> => {
      const found = await ragService.searchProject(projectId, query, { topK, include });
      // Passages that are mostly questions belong to a question bank: they are asked from, not read as a lesson.
      const chunks: Chunk[] = (found?.chunks ?? []).filter((c: Chunk) => !looksLikeQuestions(String(c.content)));
      const perDoc = new Map<string, number>();
      return chunks.filter((c) => { const n = perDoc.get(c.name) ?? 0; perDoc.set(c.name, n + 1); return n < perDocMax; });
    };
    const excerpt = (c: Chunk, role: 'teach' | 'reference'): Excerpt => {
      const at = chunkPlace(String(c.content), c.position);
      const st = documentStanding(String(c.name));
      return { source: c.name, docId: c.doc_id, where: at.where, rank: st.rank, label: st.label, role, text: at.text.slice(0, 600) };
    };
    const teach = (await best((n) => usable(n) && isTeaching(n), 14, 2)).map((c) => excerpt(c, 'teach')).sort((a, b) => (a.rank ?? 5) - (b.rank ?? 5));
    const found = (await best((n) => usable(n) && isReference(n), 8, 1)).slice(0, 2);
    // The law points to other sections for its definitions ("as defined in section 168"): follow the first such pointer of each passage.
    const pointed = await followPointers(found, (q) => ragService.searchProject(projectId, q, { topK: 3, include: (n: string) => usable(n) && isReference(n) }));
    const reference = [...found, ...pointed].slice(0, 4).map((c) => excerpt(c, 'reference'));
    // A project with no teaching document (only the law, or only standards) is taught from what it has.
    if (!teach.length) return reference.map((e) => ({ ...e, role: 'teach' as const }));
    return [...teach.slice(0, 8), ...reference];
  } catch { return []; }
}

/** When the learner's own material says little on a square, a quick look online: the top results' pages, kept with their links. Nothing when off-grid or offline. */
/** The most a lesson waits for the web lookup: a slow network must not hold a lesson up. */
const WEB_WAIT_MS = 12000;
/** Passages for each query, from the project's documents and the course's own sources, without the same passage twice. */
export async function gatherExcerpts(course: Course, queries: string[]): Promise<Excerpt[]> {
  const seen = new Map<string, Excerpt>();
  for (const q of queries) {
    for (const e of [...await projectExcerpts(course.projectId, q), ...relevantExcerpts(course.sources ?? [], q)]) if (!seen.has(e.text)) seen.set(e.text, e);
  }
  return [...seen.values()];
}

export async function webExcerpts(query: string): Promise<Excerpt[]> {
  const timeout = new Promise<Excerpt[]>((resolve) => { setTimeout(() => resolve([]), WEB_WAIT_MS).unref?.(); });
  return Promise.race([lookUpOnline(query), timeout]);
}

async function lookUpOnline(query: string): Promise<Excerpt[]> {
  try {
    const { offGridOn } = require('../atlasTools/offGrid');
    if (offGridOn()) return [];
    const { searchWeb } = require('../services/tools/webSearchProviders');
    const { braveSearch, readPage } = require('../services/tools/handlers');
    const { results } = await searchWeb(query, braveSearch);
    const out: Excerpt[] = [];
    for (const r of results.filter((x: { url?: string }) => x.url && /^https?:/.test(x.url)).slice(0, 2)) {
      let text = String(r.snippet || '');
      try { text = String(await readPage(r.url, 1800)) || text; } catch (skippedError) { /* the snippet will do */ logIgnored('service.ts line 259')(skippedError); }
      if (text.length >= 80) out.push({ source: String(r.title || r.url).slice(0, 80), url: r.url, text: text.slice(0, 900) });
    }
    return out;
  } catch { return []; }
}
