/**
 * Rules from review comments: a rejected review comment becomes a candidate line for the project's rules file.
 * A candidate is written to CODING_RULES.md only after the user approves it. Pending or rejected candidates are never written.
 * Pure: the file reads and writes are passed in, so tests fake only the device boundary.
 */
import { loadCodingRules, saveCodingRules } from './codingRules';

/** Longest rule line kept. A longer comment is cut so one comment cannot bloat the rules file. */
export const MAX_RULE_CHARS = 200;

export interface ReviewComment {
  id: string;
  body: string;
  /** File the comment is attached to, when there is one. */
  path?: string;
}

export interface CandidateRule {
  id: string;
  text: string;
  sourceCommentId: string;
}

export type RuleDecision = 'approved' | 'rejected' | 'pending';

/** Turns one review comment into a candidate rule line. Nothing is saved here. */
export function draftCandidateRule(comment: ReviewComment): CandidateRule {
  const flat = comment.body.replace(/\s+/g, ' ').trim();
  const body = flat.length > MAX_RULE_CHARS ? `${flat.slice(0, MAX_RULE_CHARS - 1)}…` : flat;
  const text = comment.path ? `${comment.path}: ${body}` : body;
  return { id: `rule-${comment.id}`, text, sourceCommentId: comment.id };
}

export interface RuleFileIo {
  readText: (path: string) => Promise<string | null>;
  writeText: (path: string, content: string) => Promise<void>;
}

/** Appends an approved candidate to the rules file. Returns false, and writes nothing, unless the decision is approved. */
export async function saveCandidateRule(candidate: CandidateRule, decision: RuleDecision, io: RuleFileIo): Promise<boolean> {
  if (decision !== 'approved' || !candidate.text) return false;
  const existing = await loadCodingRules(io.readText);
  if (existing.split('\n').includes(`- ${candidate.text}`)) return false;
  const next = existing ? `${existing}\n- ${candidate.text}` : `- ${candidate.text}`;
  await saveCodingRules(next, io.writeText);
  return true;
}
