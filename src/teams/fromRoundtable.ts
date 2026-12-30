/** Hands a finished Business team roundtable's decision to role agents who do the work, tracked like any team run. */
import { roundtableDecisionText } from '../roundtable/projectSessions';
import type { Session } from '../roundtable/engine';
import { useTeamStore } from './store';

const PRESET_ID = 'business-round-table';

export const canDispatchDecision = (session: Session): boolean =>
  session.formatId === 'business-team' && session.status === 'done' && !!roundtableDecisionText(session);

export function decisionTask(session: Session): string {
  return [
    `Topic: ${session.topic}`,
    'First list the actions this decision needs, most important first. Then each role does its own part and returns it as a file.',
    session.notes?.trim() ? `Notes and numbers:\n${session.notes.trim()}` : '',
    `Decision:\n${roundtableDecisionText(session) ?? ''}`,
  ].filter(Boolean).join('\n\n');
}

/**
 * The team for this roundtable and the task to give it. The team is made once per roundtable topic and project, so
 * pressing the button again opens the same team and its run. Nothing runs until the person presses Run.
 */
export function teamForDecision(session: Session): { teamId: string; task: string } | null {
  if (!canDispatchDecision(session)) return null;
  const store = useTeamStore.getState();
  const name = `Round table: ${session.topic}`.slice(0, 80);
  let team = store.teams.find((t) => t.presetId === PRESET_ID && t.name === name && t.projectId === session.projectId);
  if (!team) {
    const made = store.createFromPreset(PRESET_ID);
    if (!made) return null;
    team = { ...made, name, projectId: session.projectId };
    store.saveTeam(team);
  }
  return { teamId: team.id, task: decisionTask(session) };
}
