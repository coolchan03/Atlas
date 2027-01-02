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
import { isRealCalendarDay } from '../utils/realCalendarDay';
import type { Limit, PlanItem } from './plan';

export interface ResolvedName { id: string }
export type Resolver = (kind: 'course' | 'longrun' | 'summaries' | 'book' | 'chat' | 'project', name: string) => string | undefined;

type LineKind = 'course' | 'longrun' | 'summaries' | 'book' | 'vacation' | 'miniapp' | 'code' | 'prompt' | 'chat' | 'social';
const KIND_ALIASES: Record<string, LineKind> = {
  course: 'course', longrun: 'longrun', summaries: 'summaries', book: 'book', vacation: 'vacation', miniapp: 'miniapp', code: 'code',
  prompt: 'prompt', task: 'prompt', ai: 'prompt',
  chat: 'chat', 'continue chat': 'chat', 'continue-chat': 'chat', 'continue_chat': 'chat',
  social: 'social', 'social schedule': 'social', 'social-schedule': 'social', 'social media schedule': 'social',
};
const KIND_HELP = 'briefing, course, longrun, summaries, book, vacation, miniapp, code, prompt, continue-chat, social';

/** Splits a line body on pipes, keeping at most `max` parts so a pipe inside the last text stays there. */
function pipeParts(body: string, max: number): string[] {
  const parts: string[] = [];
  let rest = body;
  while (parts.length < max - 1) {
    const at = rest.indexOf('|');
    if (at < 0) break;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at + 1);
  }
  parts.push(rest.trim());
  return parts;
}

function limitSuffix(limit?: Limit): string {
  if (!limit) return '';
  if (limit.count) return `, ${limit.count} ${limit.count === 1 ? 'level' : 'levels'}`;
  if (limit.minutes) return `, ${limit.minutes} minutes`;
  return '';
}

/** The plan as text: one line per step, in the order it runs. `nameOf` gives the name a step is written with. */
export function planToText(items: PlanItem[], nameOf: (item: PlanItem) => string): string {
  // eslint-disable-next-line complexity -- one switch keeps every plan step's text format in one place
  return items.map((item) => {
    switch (item.kind) {
      case 'briefing': return item.notBefore ? `briefing at ${item.notBefore}` : 'briefing';
      case 'vacation': return `vacation: ${item.language}`;
      case 'miniapp': return `miniapp: ${item.name} | ${item.brief.replace(/\s+/g, ' ')}`;
      case 'code': return `code: ${item.task.replace(/\s+/g, ' ')}`;
      case 'prompt': return `prompt: ${item.name} | ${item.instructions.replace(/\s+/g, ' ')}`;
      case 'chat': return `continue-chat: ${nameOf(item)} | ${item.instruction.replace(/\s+/g, ' ')}`;
      case 'social': {
        const tail: string[] = [];
        if (item.platforms || item.weeks || item.startDate || item.project) {
          tail.push(item.platforms ?? '');
          if (item.weeks || item.startDate || item.project) {
            tail.push(item.weeks ? `${item.weeks} weeks` : '');
            if (item.startDate || item.project) {
              tail.push(item.startDate ?? '');
              if (item.project) tail.push(nameOf(item));
            }
          }
        }
        const extras = tail.length ? ` | ${tail.join(' | ')}` : '';
        return `social: ${item.name} | ${item.brief.replace(/\s+/g, ' ')}${extras}`;
      }
      case 'compact': return `compact: ${nameOf(item)}`;
      default: return `${item.kind}: ${nameOf(item)}${limitSuffix(item.limit)}`;
    }
  }).join('\n');
}

const LIMIT = /,\s*(\d+)\s*(levels?|minutes?|mins?)\s*$/i;
const BRIEFING = /^briefing(?:\s+at\s+(\d{1,2}:\d{2}))?$/i;

/** Takes a trailing ", 3 levels" or ", 20 minutes" off the end of a line's text. */
function splitLimit(body: string): { body: string; limit?: Limit } {
  const lim = LIMIT.exec(body);
  if (!lim) return { body };
  const n = Number(lim[1]);
  return { body: body.slice(0, lim.index).trim(), limit: /^level/i.test(lim[2]) ? { count: n } : { minutes: n } };
}

/** A mini-app line is "name | what it should do". Both parts are needed. */
function parseMiniApp(body: string): PlanItem | undefined {
  const bar = body.indexOf('|');
  if (bar < 0) return undefined;
  const name = body.slice(0, bar).trim();
  const brief = body.slice(bar + 1).trim();
  return name && brief ? { kind: 'miniapp', name, brief } : undefined;
}

/** Lines whose text is kept whole (no limit is read off the end): a coding task, and a mini-app's name and brief. */
function parseWhole(kind: 'code' | 'miniapp', body: string): PlanItem | undefined {
  if (kind === 'miniapp') return parseMiniApp(body);
  return body ? { kind: 'code', task: body } : undefined;
}

/** A step that names a course, Long run, project or book by its id, with its limit when one was given. */
function namedItem(kind: 'course' | 'longrun' | 'summaries' | 'book', id: string, limit?: Limit): PlanItem {
  const extra = limit ? { limit } : {};
  if (kind === 'course') return { kind, courseId: id, ...extra };
  if (kind === 'longrun') return { kind, jobId: id, ...extra };
  if (kind === 'book') return { kind, runId: id, ...extra };
  return { kind: 'summaries', projectId: id, ...extra };
}

/** Parses one of the named text steps: prompt, continue-chat or social. */
// eslint-disable-next-line complexity -- the three named line formats share one parser
function parseNamedLine(input: { kind: 'prompt' | 'chat' | 'social'; body: string; line: string; resolve: Resolver }): { item?: PlanItem; problem?: string } {
  const { kind, body, line, resolve } = input;
  if (kind === 'prompt') {
    const parts = pipeParts(body, 2);
    const instructions = parts.length === 2 ? parts[1] : parts[0];
    const name = parts.length === 2 ? (parts[0] || 'AI task') : (parts[0].slice(0, 40) || 'AI task');
    return instructions ? { item: { kind: 'prompt', name, instructions } } : { problem: `"${line}": write prompt: name | what the AI should do` };
  }
  if (kind === 'social') {
    const parts = pipeParts(body, 6);
    const name = parts[0] || 'Social media schedule';
    const summary = parts[1] ?? '';
    if (!summary) return { problem: `"${line}": write social: name | what the schedule is for | platforms | weeks | start date | project` };
    const platforms = parts[2] || undefined;
    const weeksPart = (parts[3] ?? '').trim();
    const weeksMatch = /^(\d+)(?:\s*weeks?)?$/i.exec(weeksPart);
    if (weeksPart && !weeksMatch) return { problem: `"${line}": weeks must be a whole number such as 4 weeks` };
    const startDate = (parts[4] ?? '').trim() || undefined;
    if (startDate && !isRealCalendarDay(startDate)) return { problem: `"${line}": start date must be a real YYYY-MM-DD date` };
    const projectName = (parts[5] ?? '').trim();
    let project: string | undefined;
    if (projectName) {
      project = resolve('project', projectName);
      if (!project) return { problem: `"${line}": no project called "${projectName}"` };
    }
    const weeks = weeksMatch ? Number(weeksMatch[1]) : undefined;
    return {
      item: {
        kind: 'social', name, brief: summary,
        ...(platforms ? { platforms } : {}),
        ...(weeks ? { weeks } : {}),
        ...(startDate ? { startDate } : {}),
        ...(project ? { project } : {}),
      },
    };
  }
  const parts = pipeParts(body, 2);
  const title = parts[0];
  const instruction = parts[1] || 'Continue this chat naturally from where it left off.';
  const id = title ? resolve('chat', title) : undefined;
  return id
    ? { item: { kind: 'chat', conversationId: id, instruction } }
    : { problem: `"${line}": no chat called "${title}"` };
}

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
    const mapped = KIND_ALIASES[kind];
    if (!mapped) { problems.push(`"${line}": start the line with ${KIND_HELP}`); continue; }
    let body = line.slice(colon + 1).trim();
    if (mapped === 'code' || mapped === 'miniapp') {
      const item = parseWhole(mapped, body);
      if (item) items.push(item); else problems.push(mapped === 'code' ? `"${line}": write code: what to build or fix` : `"${line}": write miniapp: name | what it should do`);
      continue;
    }
    if (mapped === 'prompt' || mapped === 'chat' || mapped === 'social') {
      const extra = parseNamedLine({ kind: mapped, body, line, resolve });
      if (extra.item) items.push(extra.item); else problems.push(extra.problem as string);
      continue;
    }
    const split = splitLimit(body);
    body = split.body;
    const limit = split.limit;
    if (mapped === 'vacation') { if (body) items.push({ kind: 'vacation', language: body }); else problems.push(`"${line}": name the language`); continue; }
    const id = resolve(mapped as 'course' | 'longrun' | 'summaries' | 'book', body);
    if (!id) { problems.push(`"${line}": no ${mapped} called "${body}"`); continue; }
    items.push(namedItem(mapped as 'course' | 'longrun' | 'summaries' | 'book', id, limit));
  }
  return { items, problems };
}
