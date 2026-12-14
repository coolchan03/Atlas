/**
 * The writing half of a job application kit: a short brief on the company from a web search, and a cover letter that
 * uses only facts from the person's own resume. Both are drafts the person reads and edits; nothing is sent anywhere.
 */
import { completeSmallTask } from '../services/engines';
import { searchWeb, type WebResult } from '../services/tools/webSearchProviders';
import { braveSearch } from '../services/tools/braveSearch';
import type { Message } from '../types';
import type { Job } from './jobs';

const SNIPPETS = 12;

/** The searches run for one company: what it does, recent news, and what it says it values. */
export const companyQueries = (job: Job): string[] => [
  `${job.company} company`,
  `${job.company} news`,
  `${job.company} mission values culture`,
  `${job.company} ${job.title} interview`,
];

/** Unique results with a link, at most SNIPPETS. */
export function pickSources(lists: WebResult[][]): WebResult[] {
  const seen = new Set<string>();
  const out: WebResult[] = [];
  for (const r of lists.flat()) {
    if (!r.url || seen.has(r.url)) continue;
    seen.add(r.url); out.push(r);
    if (out.length >= SNIPPETS) break;
  }
  return out;
}

export function briefPrompt(job: Job, sources: WebResult[]): string {
  return [
    `Write a short brief on ${job.company} for someone applying for the ${job.title} job. Use only the search results below; if they do not say something, leave it out.`,
    'Sections, each two to four short lines: What they do. Recent news. What they say they value. Questions worth asking in an interview.',
    'Put the result number in brackets after each fact, like [2]. Do not write a source list; it is added for you.',
    '',
    ...sources.map((s, i) => `[${i + 1}] ${s.title}\n${s.snippet}`),
  ].join('\n');
}

const ask = async (prompt: string, busy: string): Promise<string> => {
  const messages = [{ id: `job-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() }] as Message[];
  return (await completeSmallTask(messages, busy)).trim();
};

/** The brief with its numbered sources listed under it. Throws when the search finds nothing. */
export async function researchCompany(job: Job, search: (q: string) => Promise<WebResult[]> = async (q) => (await searchWeb(q, braveSearch)).results): Promise<string> {
  const lists: WebResult[][] = [];
  for (const q of companyQueries(job)) {
    try { lists.push(await search(q)); } catch { /* one failed search still leaves the others */ }
  }
  const sources = pickSources(lists);
  if (!sources.length) throw new Error('The web search found nothing about this company. Check the company name, or that web search is set up.');
  const brief = await ask(briefPrompt(job, sources), 'Wait for the current reply to finish, then research the company.');
  if (brief.length < 40) throw new Error('The model did not write a usable brief. Try again, or use a larger model.');
  return `${brief}\n\nSources:\n${sources.map((s, i) => `[${i + 1}] ${s.title} - ${s.url}`).join('\n')}`;
}

export function coverLetterPrompt(job: Job, resume: string, name: string): string {
  return [
    `Write a cover letter for the ${job.title} job at ${job.company}. Rules:`,
    '- Use only facts from the resume. Never invent a job, date, degree, number, skill or reason.',
    '- Three short paragraphs: why this job, the two best matches between the resume and the posting with one result each, and a plain close.',
    '- Under 300 words. No "I am writing to", no "passionate", no exclamation marks.',
    '- Where a fact the letter needs is missing, write [ask: what to fill in] instead of guessing.',
    `- Sign it ${name || '[your name]'}.`,
    job.companyBrief ? `\nABOUT THE COMPANY (from a web search; mention at most one fact):\n${job.companyBrief.slice(0, 2000)}` : '',
    `\nJOB POSTING:\n${job.posting.slice(0, 6000)}`,
    `\nRESUME:\n${resume.slice(0, 10000)}`,
  ].join('\n');
}

export async function writeCoverLetter(job: Job, resume: string, name: string): Promise<string> {
  if (!resume.trim()) throw new Error('Pick a resume first, so the letter has facts to use.');
  const letter = await ask(coverLetterPrompt(job, resume, name), 'Wait for the current reply to finish, then write the cover letter.');
  if (letter.length < 200) throw new Error('The model did not write a usable letter. Try again, or use a larger model.');
  return letter;
}
