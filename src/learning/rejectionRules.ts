/**
 * Learning from rejections: a rejected output becomes a candidate rule. A candidate is saved only after a person
 * approves it. Pure: this module returns values and never writes to a store.
 */
export interface Rejection { id: string; subject: string; rejectedText: string; reason?: string }
export interface CandidateRule { id: string; fromRejection: string; text: string; status: 'candidate' | 'saved' }

/** The rule a rejection suggests. The person edits or approves it; it is not active until saved. */
export function candidateFromRejection(r: Rejection): CandidateRule {
  const reason = r.reason?.trim();
  const text = reason
    ? `Avoid for ${r.subject}: ${reason}`
    : `Avoid for ${r.subject}: output like "${r.rejectedText.trim().slice(0, 120)}"`;
  return { id: `rule-${r.id}`, fromRejection: r.id, text, status: 'candidate' };
}

/** Returns the rule marked saved, only when the person has approved it. Refuses otherwise. */
export function approveRule(candidate: CandidateRule, approvedBy: string | undefined, edited?: string): CandidateRule {
  if (candidate.status !== 'candidate') throw new Error('Only a candidate rule can be approved.');
  if (!approvedBy?.trim()) throw new Error('A person must approve the rule before it is saved.');
  const text = edited?.trim() || candidate.text;
  return { ...candidate, text, status: 'saved' };
}
