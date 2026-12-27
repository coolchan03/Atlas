import { useLearningStore } from './store';
import { NO_AGENT } from './agents';
import { expertsPick } from './experts';
import { useAgentStore } from '../stores/agentStore';

let lastUsed: string[] = [];
/** The lessons the latest reply was written with (General, and the matching expert), for the note under the reply. */
export const lessonsUsedThisTurn = (): string[] => lastUsed;

/** The lessons the AI learned that apply to this message. Chats with an agent use that agent's own lessons instead. */
/** Coding turns carry their own instructions; a subject's lessons (taxes, law...) do not belong in them. */
const CODING_TURN = /^Coding task:/;

export function learnedNote(message: string, options: { sessionOnly?: boolean; context?: string } = {}): string {
  lastUsed = [];
  if (options.sessionOnly) return '';
  if (CODING_TURN.test(message)) return '';
  if (useAgentStore.getState().activeAgentId) return '';
  try {
    const learning = useLearningStore.getState();
    const experts = learning.experts.map((e) => ({ id: e.id, name: e.name, topic: learning.getConfig(e.id).topic, lessons: learning.get(e.id).lessons }));
    const general = learning.get(NO_AGENT).lessons;
    const pick = expertsPick(message, general, experts, options.context ?? '');
    // List only what was really written into the prompt: the General lines if any were used, and the expert if it was.
    const generalUsed = pick.note.includes('Lessons learned from practice');
    lastUsed = [...(generalUsed ? ['General'] : []), ...(pick.best ? [pick.best.name] : [])];
    return pick.note;
  } catch { return ''; }
}
