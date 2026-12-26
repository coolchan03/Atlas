/**
 * Independent, opt-in cited research for each side of a Roundtable. Each speaking side gets its own query and its own
 * numbered source list. Search failures stay visible and never become citations. Only the side that received a source
 * list sees it in its prompt.
 */
import { braveSearch } from '../services/tools/braveSearch';
import { searchWeb, type WebResult } from '../services/tools/webSearchProviders';
import type { Role } from './formats';
import type { RoundtableSource } from './types';
import type { Session } from './engine';

export { researchBlock } from './researchBlock';

export const MAX_SOURCES_PER_SIDE = 3;
export const RESEARCH_TOGGLE_HINT =
  'Each side gets its own web search and source list. Search results are snippets, not full pages. Turn this on only if you want the topic and role names sent to your web search provider.';

export interface ResearchDeps {
  search?: (query: string) => Promise<WebResult[]>;
  now?: () => number;
}

const errorText = (error: unknown): string => String((error as { message?: string } | null)?.message ?? error).replace(/\s+/g, ' ').slice(0, 160);
const cleanText = (value: unknown, limit: number): string => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, limit);
const webUrl = (value: unknown): string | undefined => {
  const url = String(value ?? '').trim();
  return /^https?:\/\//i.test(url) ? url.slice(0, 500) : undefined;
};

async function defaultSearch(query: string): Promise<WebResult[]> {
  const response = await searchWeb(query, braveSearch);
  return response.results;
}

/** Speaking sides that get their own research. The neutral judge and the person do not get a side query. */
export function researchRoles(session: Session): Role[] {
  const speaking = new Set(session.steps.filter((step) => step.kind === 'say').map((step) => step.role));
  return session.roles.filter((role) => !role.human && role.id !== 'judge' && speaking.has(role.id));
}

export function researchQuery(session: Session, role: Role): string {
  const lean = role.id === 'pro' ? 'arguments for' : role.id === 'con' ? 'arguments against' : role.name;
  return `${session.topic} ${lean}`.replace(/\s+/g, ' ').trim().slice(0, 220);
}

export function toSources(results: WebResult[], query: string, retrievedAt: number): RoundtableSource[] {
  const out: RoundtableSource[] = [];
  const seen = new Set<string>();
  for (const result of Array.isArray(results) ? results : []) {
    const title = cleanText(result?.title, 160) || '(untitled result)';
    const url = webUrl(result?.url);
    const key = url ?? title;
    if (seen.has(key)) continue;
    seen.add(key);
    const snippet = cleanText(result?.snippet, 500);
    if (!snippet && !url) continue;
    out.push({ title, ...(url ? { url } : {}), snippet, query, retrievedAt });
    if (out.length >= MAX_SOURCES_PER_SIDE) break;
  }
  return out;
}

/** Run one query per side. Returns the enriched session; errors are recorded per role and do not stop the session. */
export async function gatherRoundtableResearch(session: Session, deps: ResearchDeps = {}): Promise<Session> {
  if (!session.research) return session;
  if (session.researchSources || session.researchErrors) return session;
  const search = deps.search ?? defaultSearch;
  const now = deps.now ?? (() => Date.now());
  const sources: Record<string, RoundtableSource[]> = {};
  const errors: Record<string, string> = {};
  for (const role of researchRoles(session)) {
    const query = researchQuery(session, role);
    try {
      const found = toSources(await search(query), query, now());
      if (found.length) sources[role.id] = found;
      else errors[role.id] = 'No search results were found for this side. It will answer without citations.';
    } catch (error) {
      errors[role.id] = `Search failed for this side: ${errorText(error)}. It will answer without citations.`;
    }
  }
  return { ...session, researchSources: sources, researchErrors: errors };
}

/** Run research when requested and not done yet; failures stay in the session instead of stopping the run. */
export async function prepareRoundtableSession(session: Session, deps: ResearchDeps = {}): Promise<Session> {
  if (!session.research || session.researchSources || session.researchErrors) return session;
  try {
    return await gatherRoundtableResearch(session, deps);
  } catch (error) {
    return { ...session, researchErrors: { all: `Research failed: ${errorText(error)}. The session will run without citations.` } };
  }
}

