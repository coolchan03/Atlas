/**
 * Hand an app planning room's finished plan to a coding chat: the plan becomes the
 * chat's first message, so the coder can turn its numbered tasks into a work plan
 * and start on the first one.
 */
import type { Session } from './engine';

/** Formats whose closing turn is a build plan worth handing to coding. */
export const BUILD_FORMATS = new Set(['app-planning']);

/** The plan the room wrote last: the closing turn, or the last spoken turn. */
export function finalPlan(session: Session): string {
  const spoken = session.turns.filter((t) => !t.hidden && t.text.trim());
  return spoken.length ? spoken[spoken.length - 1].text.trim() : '';
}

/** True when this session can be handed to coding: the right format, finished, with a plan. */
export function canStartBuilding(session: Session): boolean {
  return BUILD_FORMATS.has(session.formatId) && session.status === 'done' && !!finalPlan(session);
}

/** The first message of the coding chat. */
export function buildStarter(session: Session): string {
  return [
    `Build this app: ${session.topic}`,
    '',
    'Here is the plan from the planning room. Save its numbered tasks as the work plan, then start on the first task and show me what you did before moving on.',
    '',
    finalPlan(session),
  ].join('\n');
}
