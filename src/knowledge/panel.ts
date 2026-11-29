/**
 * The review panel: several reviewers, each with one job, read a finding against the ORIGINAL text, and a manager decides by rules
 * written in code (not by asking a model to summarise a vote). The idea is a staged review, specialists first and one decision at the
 * end, scaled down to what a phone model can run:
 *
 *   claims    is every claim, name and number in the finding in the original?
 *   scope     does the finding keep the original's conditions, exceptions, jurisdiction, year and who the rule applies to?
 *   skeptic   what is the best reading of the original under which the finding is wrong?
 *
 * Each reviewer answers in the same fields (verdict, reason, what is missing, confidence), so the decision is explainable: a finding
 * is approved only when every reviewer supports it with enough confidence and none names something missing; it is rejected only when
 * most reviewers find it unsupported or contradicted; anything else goes to a person, with each reviewer's objection attached.
 */
import type { Ask } from './model';

export type Verdict = 'SUPPORTED' | 'PARTIAL' | 'UNSUPPORTED' | 'CONTRADICTED';
export type ReviewerId = 'claims' | 'scope' | 'skeptic';

export interface PanelReview { reviewer: ReviewerId; verdict: Verdict; reason: string; missing: string; confidence: number }
export interface PanelDecision { decision: 'approved' | 'rejected' | 'needs-review'; verdict: Verdict; reason: string }

/** Below this stated confidence a reviewer's "supported" does not count as support. */
export const MIN_CONFIDENCE = 0.6;
/** Used when a reviewer gives a verdict but no confidence. */
const DEFAULT_CONFIDENCE = 0.7;

const FORMAT = 'Reply with exactly these lines:\nVERDICT: <SUPPORTED, PARTIAL, UNSUPPORTED or CONTRADICTED>\nREASON: one sentence naming the exact part.\nMISSING: what the finding leaves out or adds, or "none".\nCONFIDENCE: a number from 0 to 1.';
const VERDICTS = 'SUPPORTED: fully supported. PARTIAL: part is supported, part is added, dropped or stated more strongly. UNSUPPORTED: the original does not say it. CONTRADICTED: the original says something different. When in doubt choose PARTIAL.';

export const REVIEWERS: Array<{ id: ReviewerId; system: string }> = [
  { id: 'claims', system: `You are a strict reviewer of claims. You are given a FINDING and the ORIGINAL passages it says it came from. Check every claim, name, number and date in the finding against the original, read alone. ${VERDICTS}\n${FORMAT}` },
  { id: 'scope', system: `You are a strict reviewer of scope. You are given a FINDING and the ORIGINAL passages. Check only whether the finding keeps the original's limits: its conditions, exceptions, thresholds, jurisdiction, year or period, and who or what the rule applies to. A rule stated more broadly than the original allows, or with an exception dropped, is PARTIAL. ${VERDICTS}\n${FORMAT}` },
  { id: 'skeptic', system: `You are a skeptical reviewer. You are given a FINDING and the ORIGINAL passages. Look for the best reading of the original under which the finding is wrong or misleading, and say whether such a reading exists. If you cannot find one, say SUPPORTED. ${VERDICTS}\n${FORMAT}` },
];

/** One reviewer's reply as fields, or null when it gave no verdict. */
function parseReview(reviewer: ReviewerId, reply: string): PanelReview | null {
  const m = /VERDICT\s*:\s*\**\s*(SUPPORTED|PARTIAL|UNSUPPORTED|CONTRADICTED)/i.exec(reply);
  if (!m) return null;
  const field = (name: string) => new RegExp(`${name}\\s*:\\s*(.+)`, 'i').exec(reply)?.[1]?.trim() ?? '';
  const c = Number(/CONFIDENCE\s*:\s*([0-9]*\.?[0-9]+)/i.exec(reply)?.[1]);
  return { reviewer, verdict: m[1].toUpperCase() as Verdict, reason: field('REASON').slice(0, 300), missing: field('MISSING').slice(0, 300), confidence: Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : DEFAULT_CONFIDENCE };
}

const hasMissing = (r: PanelReview): boolean => !!r.missing && !/^(none|nothing|n\/a|-|no)\b/i.test(r.missing);
const bad = (v: Verdict): boolean => v === 'UNSUPPORTED' || v === 'CONTRADICTED';

/** The manager: approve only on unanimous, confident support with nothing missing; reject only when most find it unsupported; else a person decides. */
export function decidePanel(reviews: PanelReview[], expected: number): PanelDecision {
  if (reviews.length < expected) return { decision: 'needs-review', verdict: 'PARTIAL', reason: `Only ${reviews.length} of ${expected} reviewers gave a usable answer, so there is no decision.` };
  const dissent = reviews.filter((r) => r.verdict !== 'SUPPORTED' || r.confidence < MIN_CONFIDENCE || hasMissing(r));
  if (!dissent.length) return { decision: 'approved', verdict: 'SUPPORTED', reason: `All ${reviews.length} reviewers support it: ${reviews[0].reason}`.trim() };
  const against = reviews.filter((r) => bad(r.verdict));
  const say = (r: PanelReview) => `${r.reviewer}: ${r.verdict}${r.reason ? `, ${r.reason}` : ''}${hasMissing(r) ? ` (missing: ${r.missing})` : ''}${r.confidence < MIN_CONFIDENCE ? ` (unsure, ${r.confidence})` : ''}`;
  if (against.length * 2 > reviews.length) return { decision: 'rejected', verdict: against[0].verdict, reason: `Most reviewers found it unsupported. ${against.map(say).join('; ')}` };
  return { decision: 'needs-review', verdict: dissent.find((r) => r.verdict !== 'SUPPORTED')?.verdict ?? 'PARTIAL', reason: `The panel did not agree. ${dissent.map(say).join('; ')}` };
}

/** Asks the reviewers (one question each, in turn: a phone runs one model call at a time) and returns their answers. A reviewer that gives no verdict even on a second ask is left out. */
export async function runPanel(user: string, o: { ask: Ask; reviewers?: ReviewerId[]; /** Replacement instructions for a reviewer: how a changed prompt is tried out (see goldSet.ts). */ systems?: Partial<Record<ReviewerId, string>> }): Promise<{ reviews: PanelReview[]; expected: number }> {
  const chosen = REVIEWERS.filter((r) => !o.reviewers || o.reviewers.includes(r.id));
  const reviews: PanelReview[] = [];
  for (const r of chosen) {
    const system = o.systems?.[r.id] ?? r.system;
    // A small model sometimes drops the format: it is asked once more, and only then counted as not having answered.
    const parsed = parseReview(r.id, await o.ask(system, user)) ?? parseReview(r.id, await o.ask(system, `${user}\n\nYour last reply could not be read. Reply ONLY with the lines VERDICT, REASON, MISSING and CONFIDENCE.`));
    if (parsed) reviews.push(parsed);
  }
  return { reviews, expected: chosen.length };
}
