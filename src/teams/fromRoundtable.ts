/** Hands a finished round table's conclusion to a team with the same roles, who do the work, tracked like any team run. */
import { transcriptText, type Session } from '../roundtable/engine';
import { useTeamStore } from './store';

import { chairOfFormat, presetIdForFormat, teamMember } from './rolePresets';
import { formatById } from '../roundtable/formats';
import { generateId } from '../utils/generateId';
import type { Team } from './types';

/** The chair's last word: what the round table concluded. */
const conclusionOf = (session: Session): string | undefined =>
  [...(session.turns ?? [])].reverse().find((turn) => turn.role === chairOfFormat(session.formatId) && !turn.hidden)?.text?.trim() || undefined;

export const canDispatchDecision = (session: Session): boolean =>
  session.status === 'done' && !!presetIdForFormat(session.formatId) && !!conclusionOf(session);

/** What to send on from a round table: what it concluded first, so it survives a short text box, then everything said. */
export function textToSendOn(session: Session): string {
  const conclusion = conclusionOf(session);
  return [conclusion ? `Conclusion on ${session.topic}:\n${conclusion}` : '', transcriptText(session)].filter(Boolean).join('\n\n');
}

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
    const made = formatById(session.formatId)?.seats ? teamFromTable(session, presetId) : store.createFromPreset(presetId);
    if (!made) return null;
    team = { ...made, name, projectId: session.projectId };
    store.saveTeam(team);
  }
  return { teamId: team.id, task: decisionTask(session) };
}

/** The same people who sat at this table, taking turns: the chair writes first and the others review. A table the person arranged has no ready preset. */
function teamFromTable(session: Session, presetId: string): Team | null {
  const chair = chairOfFormat(session.formatId);
  // A conclusion saved without its seats (an old or imported one) uses the format's own.
  const seated = (session.roles ?? formatById(session.formatId)!.roles('')).filter((r) => !r.human);
  if (seated.length < 2) return null;
  const ordered = [...seated.filter((r) => r.id === chair), ...seated.filter((r) => r.id !== chair)];
  const members = ordered.map((r, index) => ({
    ...teamMember(r.name, index === 0
      ? `${r.persona} Write the first full answer, then answer every finding and revise until the open points close.`
      : `${r.persona} Review the draft against the task and the notes. Quote the exact passage for each finding and say what to change.`),
    id: generateId(),
  }));
  const now = new Date().toISOString();
  return { id: generateId(), name: '', presetId, members, checks: [], roundLimit: 1, createdAt: now, updatedAt: now };
}
