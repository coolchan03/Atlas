/** Hands a finished round table's conclusion to a team with the same roles, who do the work, tracked like any team run. */
import type { Session } from '../roundtable/engine';
import { useTeamStore } from './store';

import { chairOfFormat, presetIdForFormat } from './rolePresets';

/** The chair's last word: what the round table concluded. */
const conclusionOf = (session: Session): string | undefined =>
  [...(session.turns ?? [])].reverse().find((turn) => turn.role === chairOfFormat(session.formatId) && !turn.hidden)?.text?.trim() || undefined;

export const canDispatchDecision = (session: Session): boolean =>
  session.status === 'done' && !!presetIdForFormat(session.formatId) && !!conclusionOf(session);

export function decisionTask(session: Session): string {
  return [
    `Topic: ${session.topic}`,
    'First list the actions this decision needs, most important first. Then each role does its own part and returns it as a file.',
    session.notes?.trim() ? `Notes and numbers:\n${session.notes.trim()}` : '',
    `Decision:\n${conclusionOf(session) ?? ''}`,
  ].filter(Boolean).join('\n\n');
}

/**
 * The team for this roundtable and the task to give it. The team is made once per roundtable topic and project, so
 * pressing the button again opens the same team and its run. Nothing runs until the person presses Run.
 */
export function teamForDecision(session: Session): { teamId: string; task: string } | null {
  if (!canDispatchDecision(session)) return null;
  const presetId = presetIdForFormat(session.formatId)!;
  const store = useTeamStore.getState();
  const name = `Round table: ${session.topic}`.slice(0, 80);
  let team = store.teams.find((t) => t.presetId === presetId && t.name === name && t.projectId === session.projectId);
  if (!team) {
    const made = store.createFromPreset(presetId);
    if (!made) return null;
    team = { ...made, name, projectId: session.projectId };
    store.saveTeam(team);
  }
  return { teamId: team.id, task: decisionTask(session) };
}
