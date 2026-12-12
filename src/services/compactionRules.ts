/**
 * Which chats may be compacted, by what kind of work they are. Pure, so the rules are tested without a model or a store.
 *
 * - A therapy chat is never compacted without an explicit yes from the person (a button press, not an automatic run).
 * - A story or writing project needs a story bible and a running summary among its documents before anything is compacted.
 * - Any other chat is compacted as before.
 */

export const THERAPY_AGENT_ID = 'counselor';
export const WRITING_AGENT_ID = 'writer';

export type CompactionRefusal = 'therapy-needs-yes' | 'story-needs-bible' | 'story-needs-summary' | 'draft-kept-whole';

export interface CompactionFacts {
  /** The agent of this chat, if it picked one. */
  chatAgentId?: string | null;
  /** The agent the project starts new chats with. */
  projectAgentId?: string | null;
  /** The names of the project's documents. */
  documentNames: string[];
  /** 'draft' when the chat is writing chapters; drafts are never compressed. */
  storyMode?: 'brainstorm' | 'draft';
}

export interface CompactionDecision { allowed: boolean; refusal?: CompactionRefusal }

/** The agent that applies to the chat: its own, or the project's when it has none. */
const effectiveAgent = (facts: CompactionFacts): string | undefined => facts.chatAgentId || facts.projectAgentId || undefined;

export function hasStoryBible(documentNames: string[]): boolean {
  return documentNames.some((name) => /\bbible\b/i.test(name));
}

export function hasRunningSummary(documentNames: string[]): boolean {
  return documentNames.some((name) => /\bsummary\b/i.test(name));
}

/** True when older turns of this chat are brainstorming, so they are compressed into organized story notes. */
export function isTherapyChat(facts: CompactionFacts): boolean {
  return effectiveAgent(facts) === THERAPY_AGENT_ID;
}

export function isStoryBrainstorm(facts: CompactionFacts): boolean {
  return effectiveAgent(facts) === WRITING_AGENT_ID && facts.storyMode !== 'draft';
}

export function compactionDecision(facts: CompactionFacts, explicitYes: boolean): CompactionDecision {
  const agent = effectiveAgent(facts);
  if (agent === THERAPY_AGENT_ID && !explicitYes) return { allowed: false, refusal: 'therapy-needs-yes' };
  if (agent === WRITING_AGENT_ID) {
    if (facts.storyMode === 'draft') return { allowed: false, refusal: 'draft-kept-whole' };
    if (!hasStoryBible(facts.documentNames)) return { allowed: false, refusal: 'story-needs-bible' };
    if (!hasRunningSummary(facts.documentNames)) return { allowed: false, refusal: 'story-needs-summary' };
  }
  return { allowed: true };
}

/** The sentence shown to the person when a chat is left as it is. */
export function compactionRefusalText(refusal: CompactionRefusal): string {
  switch (refusal) {
    case 'therapy-needs-yes': return 'Therapy chats are only compacted when you say yes.';
    case 'story-needs-bible': return 'Add a story bible document (characters, places, timeline, rules) to this project before compacting.';
    case 'draft-kept-whole': return 'This chat is writing chapters. Drafts are kept whole, so this chat cannot be compacted. Start a new chat for brainstorming.';
    case 'story-needs-summary': return 'Add a running summary document to this project before compacting.';
  }
}
