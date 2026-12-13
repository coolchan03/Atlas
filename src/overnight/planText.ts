/**
 * The overnight plan written as plain text, one step per line, and read back. A step looks like:
 *   briefing
 *   briefing at 07:30
 *   course: Spanish basics, 3 levels
 *   longrun: Garden notes, 20 minutes
 *   summaries: Work project
 *   vacation: French
 * Names are turned into ids by the caller (resolve), so this stays pure and testable. Lines it cannot read are reported, never dropped.
 */
import type { Limit, PlanItem } from './plan';

export interface ResolvedName { id: string }
export type Resolver = (kind: 'course' | 'longrun' | 'summaries' | 'book', name: string) => string | undefined;

const KINDS = ['course', 'longrun', 'summaries', 'book', 'vacation'] as const;

function limitSuffix(limit?: Limit): string {
  if (!limit) return '';
  if (limit.count) return `, ${limit.count} ${limit.count === 1 ? 'level' : 'levels'}`;
  if (limit.minutes) return `, ${limit.minutes} minutes`;
  return '';
}

/** The plan as text: one line per step, in the order it runs. `nameOf` gives the name a step is written with. */
export function planToText(items: PlanItem[], nameOf: (item: PlanItem) => string): string {
  return items.map((item) => {
    switch (item.kind) {
      case 'briefing': return item.notBefore ? `briefing at ${item.notBefore}` : 'briefing';
      case 'vacation': return `vacation: ${item.language}`;
      case 'compact': return `compact: ${nameOf(item)}`;
      default: return `${item.kind}: ${nameOf(item)}${limitSuffix(item.limit)}`;
    }
  }).join('\n');
}

const LIMIT = /,\s*(\d+)\s*(levels?|minutes?|mins?)\s*$/i;
const BRIEFING = /^briefing(?:\s+at\s+(\d{1,2}:\d{2}))?$/i;

/** Reads the text back into plan steps. Returns the steps and the lines it could not use, with the reason. */
export function parsePlanText(text: string, resolve: Resolver): { items: PlanItem[]; problems: string[] } {
  const items: PlanItem[] = [];
  const problems: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const brief = BRIEFING.exec(line);
    if (brief) { items.push(brief[1] ? { kind: 'briefing', notBefore: brief[1] } : { kind: 'briefing' }); continue; }
    const colon = line.indexOf(':');
    const kind = colon > 0 ? line.slice(0, colon).trim().toLowerCase() : '';
    if (!(KINDS as readonly string[]).includes(kind)) { problems.push(`"${line}": start the line with briefing, course, longrun, summaries, book or vacation`); continue; }
    let body = line.slice(colon + 1).trim();
    let limit: Limit | undefined;
    const lim = LIMIT.exec(body);
    if (lim) {
      const n = Number(lim[1]);
      limit = /^level/i.test(lim[2]) ? { count: n } : { minutes: n };
      body = body.slice(0, lim.index).trim();
    }
    if (kind === 'vacation') { if (body) items.push({ kind: 'vacation', language: body }); else problems.push(`"${line}": name the language`); continue; }
    const id = resolve(kind as 'course' | 'longrun' | 'summaries' | 'book', body);
    if (!id) { problems.push(`"${line}": no ${kind} called "${body}"`); continue; }
    if (kind === 'course') items.push({ kind, courseId: id, ...(limit ? { limit } : {}) });
    else if (kind === 'longrun') items.push({ kind, jobId: id, ...(limit ? { limit } : {}) });
    else if (kind === 'book') items.push({ kind, runId: id, ...(limit ? { limit } : {}) });
    else items.push({ kind: 'summaries', projectId: id, ...(limit ? { limit } : {}) });
  }
  return { items, problems };
}
