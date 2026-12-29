/**
 * The overnight plan as the person sets it: an ordered list of items, each with an optional limit. Pure, so the order, the limits and the
 * saved versions of a plan are tested without a device.
 */

/** How far a step goes: a number of levels (course steps) and a time budget in minutes (any step). A step with no limit runs to the end. */
export interface Limit { count?: number; minutes?: number }

export type PlanItem =
  /** Today's briefing, which includes the news. With a start time, it runs only at that time of day (the next one, if the plan reaches it later). */
  | { kind: 'briefing'; notBefore?: string }
  | { kind: 'course'; courseId: string; limit?: Limit }
  | { kind: 'longrun'; jobId: string; limit?: Limit }
  | { kind: 'summaries'; projectId: string; limit?: Limit }
  /** Writes a book from its idea, stage by stage (see src/book). It carries on from where the book stopped. */
  | { kind: 'book'; runId: string; limit?: Limit }
  | { kind: 'vacation'; language: string }
  /** Builds a one-page web app from a short brief, checks it in the code sandbox and saves it. */
  | { kind: 'miniapp'; name: string; brief: string }
  /** A coding task for the coding agent, run while the person sleeps. Its result is kept as a chat; dependency changes still wait for a yes. */
  | { kind: 'code'; task: string }
  /** A general AI task: a short name and free-text instructions. The answer is kept as a chat. */
  | { kind: 'prompt'; name: string; instructions: string }
  /** Continues an existing chat with a follow-up instruction. The question and answer are added to that chat. */
  | { kind: 'chat'; conversationId: string; instruction: string }
  /** Creates a social media posting schedule. Saved to a project document when a project is chosen, otherwise as a chat. */
  | { kind: 'social'; name: string; brief: string; platforms?: string; weeks?: number; startDate?: string; project?: string }
  /** Suggests which chats to compact. Nothing is compacted until the person approves the list. */
  | { kind: 'compact' };

/** The plan as it was saved before items could be ordered: a fixed order and no limits. Old scheduled tasks still hold this shape. */
export interface LegacyOvernightPlan { briefing: boolean; courseIds: string[]; longRunIds: string[]; projectIds?: string[]; vacationLanguages?: string[] }

/** A stable name for an item, so the same course or Long run is not added twice. */
export function itemKey(item: PlanItem): string {
  switch (item.kind) {
    case 'briefing': return 'briefing';
    case 'course': return `course:${item.courseId}`;
    case 'longrun': return `longrun:${item.jobId}`;
    case 'summaries': return `summaries:${item.projectId}`;
    case 'book': return `book:${item.runId}`;
    case 'vacation': return `vacation:${item.language.toLocaleLowerCase()}`;
    case 'miniapp': return `miniapp:${item.name.toLocaleLowerCase()}`;
    case 'code': return `code:${item.task.trim().toLocaleLowerCase()}`;
    case 'prompt': return `prompt:${item.name.trim().toLocaleLowerCase()}:${item.instructions.trim().toLocaleLowerCase()}`;
    case 'chat': return `chat:${item.conversationId}:${item.instruction.trim().toLocaleLowerCase()}`;
    case 'social': return `social:${item.name.trim().toLocaleLowerCase()}`;
    case 'compact': return 'compact';
  }
}

export function addItem(items: PlanItem[], item: PlanItem): PlanItem[] {
  return items.some((x) => itemKey(x) === itemKey(item)) ? items : [...items, item];
}

export function removeItem(items: PlanItem[], index: number): PlanItem[] {
  return items.filter((_, i) => i !== index);
}

/** Moves an item one place up (-1) or down (+1). An item already at the edge stays put. */
export function moveItem(items: PlanItem[], index: number, by: -1 | 1): PlanItem[] {
  const to = index + by;
  if (to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

export function replaceItem(items: PlanItem[], index: number, item: PlanItem): PlanItem[] {
  return items.map((x, i) => (i === index ? item : x));
}

/** The whole-number text a limit box holds: blank means no limit. Anything but digits is dropped as it is typed. */
export function limitText(value: number | undefined): string {
  return value === undefined ? '' : String(value);
}

export function parseLimit(text: string): number | undefined {
  const digits = text.replace(/\D/g, '');
  const value = Number(digits);
  return digits && value > 0 ? value : undefined;
}

/** The order and limits of a plan saved before items existed: briefing, courses, Long runs, summaries, then trip words. */
export function legacyItems(plan: LegacyOvernightPlan): PlanItem[] {
  return [
    ...(plan.briefing ? [{ kind: 'briefing' as const }] : []),
    ...plan.courseIds.map((courseId) => ({ kind: 'course' as const, courseId })),
    ...plan.longRunIds.map((jobId) => ({ kind: 'longrun' as const, jobId })),
    ...(plan.projectIds ?? []).map((projectId) => ({ kind: 'summaries' as const, projectId })),
    ...(plan.vacationLanguages ?? []).map((language) => ({ kind: 'vacation' as const, language })),
  ];
}

/** Human text for a limit, shown next to a step. */
export function limitNote(limit: Limit | undefined): string {
  const parts: string[] = [];
  if (limit?.count) parts.push(`${limit.count} level${limit.count === 1 ? '' : 's'}`);
  if (limit?.minutes) parts.push(`up to ${limit.minutes} min`);
  return parts.length ? ` (${parts.join(', ')})` : '';
}
