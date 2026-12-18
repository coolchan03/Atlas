/**
 * Finds job titles to search for from a short quiz and the resume on file, then searches the web for listings. Nothing is
 * applied for and nothing is sent; the person chooses which listings to save as jobs.
 */
import { completeSmallTask } from '../services/engines';
import { searchWeb, type WebResult } from '../services/tools/webSearchProviders';
import { braveSearch } from '../services/tools/braveSearch';
import type { Message } from '../types';

export type PayType = 'any' | 'salary' | 'hourly' | 'contract';
export type WorkPlace = 'any' | 'remote' | 'hybrid' | 'onsite';

export interface JobQuiz { positions: string; pay: PayType; place: WorkPlace; location: string }

export const PAY_OPTIONS: Array<{ id: PayType; label: string }> = [
  { id: 'any', label: 'Any' }, { id: 'salary', label: 'Salary' }, { id: 'hourly', label: 'Hourly' }, { id: 'contract', label: 'Contract' },
];
export const PLACE_OPTIONS: Array<{ id: WorkPlace; label: string }> = [
  { id: 'any', label: 'Any' }, { id: 'remote', label: 'Remote' }, { id: 'hybrid', label: 'Hybrid' }, { id: 'onsite', label: 'On site' },
];

export interface JobListing { /** The job title that was searched for. */ title: string; /** The heading of the result on the web. */ heading: string; snippet: string; url: string }

export const MAX_TITLES = 5;
export const MAX_SEARCHES = 3;
const RESUME_CHARS = 6000;

const PLACE_TERMS: Record<WorkPlace, string> = { any: '', remote: 'remote', hybrid: 'hybrid', onsite: 'on-site' };
const payLabel = (pay: PayType): string => PAY_OPTIONS.find((p) => p.id === pay)?.label ?? 'Any';
const placeLabel = (place: WorkPlace): string => PLACE_OPTIONS.find((p) => p.id === place)?.label ?? 'Any';

export function titlesPrompt(quiz: JobQuiz, resume: string): string {
  return [
    'Suggest job titles to search for, based on the answers below. Rules:',
    '- One job title per line, starting with "- ". At most 5 titles, the best fit first.',
    '- Use the titles people really search for. No company names and no explanations.',
    '- If a resume is given, prefer titles that match its experience.',
    `\nPOSITIONS THEY WANT: ${quiz.positions.trim() || 'not said'}`,
    `PAY: ${payLabel(quiz.pay)}`,
    `WORK: ${placeLabel(quiz.place)}`,
    `LOCATION: ${quiz.location.trim() || 'not said'}`,
    resume.trim() ? `\nRESUME:\n${resume.slice(0, RESUME_CHARS)}` : '',
  ].filter((l) => l !== '').join('\n');
}

/** The "- " lines the model wrote: unique, trimmed, capped at MAX_TITLES. */
export function parseTitles(reply: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of reply.split(/\r?\n/)) {
    const m = raw.trim().match(/^[-*•]\s+(.+)$/);
    if (!m) continue;
    const title = m[1].replace(/\s+/g, ' ').trim().slice(0, 80);
    const key = title.toLowerCase();
    if (!title || seen.has(key)) continue;
    seen.add(key);
    out.push(title);
    if (out.length >= MAX_TITLES) break;
  }
  return out;
}

/** The web query for one title, with the place, location and pay the person chose. */
export function searchQuery(title: string, quiz: JobQuiz): string {
  const pay = quiz.pay === 'any' ? '' : payLabel(quiz.pay).toLowerCase();
  return [`${title} job`, PLACE_TERMS[quiz.place], quiz.location.trim(), pay].filter(Boolean).join(' ');
}

const ask = (prompt: string, busy: string): Promise<string> => {
  const messages = [{ id: `jobs-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() }] as Message[];
  return completeSmallTask(messages, busy);
};

/** Job titles to search for. Throws when the model gives none, so the person can change an answer. */
export async function suggestTitles(quiz: JobQuiz, resume: string): Promise<string[]> {
  const titles = parseTitles(await ask(titlesPrompt(quiz, resume), 'Wait for the current reply to finish, then suggest job titles.'));
  if (!titles.length) throw new Error('No job titles came back. Change an answer and try again.');
  return titles;
}

type Search = (q: string) => Promise<WebResult[]>;
const webSearch: Search = async (q) => (await searchWeb(q, braveSearch)).results;

/** Listings for the first MAX_SEARCHES titles, de-duplicated by link. Throws when nothing is found at all. */
export async function searchListings(titles: string[], quiz: JobQuiz, search: Search = webSearch): Promise<JobListing[]> {
  const out: JobListing[] = [];
  const seen = new Set<string>();
  for (const title of titles.slice(0, MAX_SEARCHES)) {
    let results: WebResult[] = [];
    try { results = await search(searchQuery(title, quiz)); } catch { continue; }
    for (const r of results) {
      if (!r.url || seen.has(r.url)) continue;
      seen.add(r.url);
      out.push({ title, heading: r.title, snippet: r.snippet, url: r.url });
    }
  }
  if (!out.length) throw new Error('The web search found no listings. Try other job titles, or check that web search is set up.');
  return out;
}

/** The posting text a saved listing starts from: its heading and the snippet. The person can paste the full posting later. */
export const listingPosting = (l: JobListing): string => `${l.heading}\n${l.snippet}`.slice(0, 2000);
