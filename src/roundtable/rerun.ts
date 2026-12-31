/** Run a saved Roundtable again: a new linked session that keeps the original untouched. */
import { formatById } from './formats';
import { newSession, type Session } from './engine';

const cloneSources = (original: Session): Partial<Session> => {
  const out: Partial<Session> = {};
  if (original.researchSources) {
    out.researchSources = Object.fromEntries(
      Object.entries(original.researchSources).map(([roleId, sources]) => [roleId, sources.map((source) => ({ ...source }))]),
    );
  }
  if (original.researchErrors) out.researchErrors = { ...original.researchErrors };
  return out;
};

export function createRerunSession(original: Session, opts: { id?: string; now?: number } = {}): Session {
  const format = formatById(original.formatId);
  if (!format) throw new Error('This roundtable format is no longer available.');
  const fresh = newSession(format, {
    topic: original.topic,
    rounds: original.rounds ?? format.defaultRounds,
    notes: original.notes,
    id: opts.id,
    pictures: original.pictures,
    roleModels: original.roleModels,
    projectId: original.projectId,
    requiredPoints: original.requiredPoints,
    answerLength: original.answerLength,
    research: original.research,
    roleThinking: original.roleThinking,
    seated: original.roles,
  });
  return {
    ...fresh,
    sourceSessionId: original.id,
    createdAt: opts.now ?? Date.now(),
    ...cloneSources(original),
  };
}
