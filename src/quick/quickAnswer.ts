/**
 * Quick answers: search the web first, then answer in two to four sentences that cite numbered sources, so a "what is"
 * or "how do I" question gets a checked answer fast. One tap opens a full chat to go deeper.
 */
import type { Message } from '../types';
import type { WebResult } from '../services/tools/webSearchProviders';

export const MAX_SOURCES = 5;

export interface QuickResult { answer: string; sources: { title: string; url: string }[] }
export interface QuickDeps {
  search: (q: string) => Promise<WebResult[]>;
  ask: (prompt: string) => Promise<string>;
}

export function quickPrompt(question: string, sources: WebResult[]): string {
  return [
    `Answer this question in two to four plain sentences: ${question}`,
    'Use only the search results below. After each fact put the number of the result it came from, like [2].',
    'Start with the answer itself. If the results do not answer it, say so in one sentence instead of guessing.',
    '',
    ...sources.map((s, i) => `[${i + 1}] ${s.title}\n${s.snippet}`),
  ].join('\n');
}

/** Drops results with no link and repeats. */
export function usableSources(results: WebResult[]): { title: string; url: string; snippet: string }[] {
  const seen = new Set<string>();
  const out: { title: string; url: string; snippet: string }[] = [];
  for (const r of results) {
    if (!r.url || !/^https?:\/\//i.test(r.url) || seen.has(r.url)) continue;
    seen.add(r.url);
    out.push({ title: r.title || r.url, url: r.url, snippet: r.snippet ?? '' });
    if (out.length >= MAX_SOURCES) break;
  }
  return out;
}

/** Only the sources the answer cites, renumbered in the order they are listed. Keeps all of them when none are cited. */
export function citedSources(answer: string, sources: { title: string; url: string }[]): { title: string; url: string }[] {
  const cited = new Set([...answer.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])));
  return cited.size ? sources.filter((_, i) => cited.has(i + 1)) : sources;
}

export async function quickAnswer(question: string, deps: QuickDeps): Promise<QuickResult> {
  const q = question.trim();
  if (!q) throw new Error('Type a question first.');
  const sources = usableSources(await deps.search(q));
  if (!sources.length) throw new Error('The web search found nothing. Check that web search is set up in Settings, or try other words.');
  const answer = (await deps.ask(quickPrompt(q, sources))).trim();
  if (answer.length < 10) throw new Error('The model gave no usable answer. Try again, or use a larger model.');
  return { answer, sources: sources.map(({ title, url }) => ({ title, url })) };
}

/** The real search and model, wired for the screen. */
export function liveQuickDeps(): QuickDeps {
  const { searchWeb } = require('../services/tools/webSearchProviders') as typeof import('../services/tools/webSearchProviders');
  const { braveSearch } = require('../services/tools/braveSearch') as typeof import('../services/tools/braveSearch');
  const { completeSmallTask } = require('../services/engines') as typeof import('../services/engines');
  return {
    search: async (q) => (await searchWeb(q, braveSearch)).results,
    ask: (prompt) => completeSmallTask([{ id: `quick-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() }] as Message[], 'Wait for the current reply to finish, then ask again.'),
  };
}

export const deeperStarter = (question: string): string => `Research this properly with web search and give your sources: ${question.trim()}`;
