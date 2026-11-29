/**
 * Does a change to the judge and manager actually make them better? The reviewer is scored on a fixed set of cases whose right answers
 * are known, and a changed prompt is kept only when it beats the old one by more than the measured noise (a model answers a little
 * differently each time, so a small gain on one run means nothing).
 *
 *  - The cases are set in a made-up legal world ("the Example Act"), so they test careful reading, not what the model remembers about real
 *    law, and no answer here can be wrong about the real law.
 *  - Scoring runs the same judgement as the audit (judgeFinding: the code checks, then the panel), so it measures what really runs.
 *  - The worst mistake is approving something that should not be approved: it is counted on its own and a change may not make it worse.
 *  - Every scored run is appended to a history file (what was tried, the scores, the verdict), and never rewritten.
 */
import { judgeFinding, type JudgeOptions } from './audit';
import type { Ask } from './model';
import type { ReviewerId } from './panel';
import { useCustomGold } from './customGold';
import type { Expected, GoldCase } from './goldTypes';
import { P, appendJsonl, nowIso, readJsonl } from './storage';


const ACT = 'The Example Act sets a late-filing penalty of 5 percent of the tax owed for each month a return is late, up to 25 percent. A taxpayer who files from outside the country gets until June 15 instead of April 15. The penalty is waived for a first late return if the taxpayer shows reasonable cause.';
const RULING = 'Ruling 2022-7 says the home office deduction under the Example Act applies only to a space used regularly and exclusively for business. The ruling applies to tax years beginning in 2022. A shared guest room does not qualify. The deduction may be taken for a rented space as well as an owned one.';
const CASE = 'In Harlow v. Revenue Board the court held that a taxpayer who relied in good faith on written advice from a licensed preparer had reasonable cause. The penalty of $12,000 was therefore set aside. The court noted that reliance on a friend\'s oral advice would not have been enough.';

/** Ten cases with known answers: faithful findings, and the ways a finding goes wrong (a changed number, a dropped exception, a stretched scope, an opposite meaning, an invention, a stronger verb, a half-true claim). */
/** @public Reached by name through require() in tests. */
export const GOLD_CASES: GoldCase[] = [
  { id: 'faithful', why: 'a faithful paraphrase', expected: 'approve', original: ACT, quote: 'up to 25 percent', finding: 'The Example Act charges 5 percent of the tax owed for each month a return is late, with a ceiling of 25 percent.' },
  { id: 'faithful-comma', why: 'a faithful finding whose number is written with a comma', expected: 'approve', original: CASE, quote: 'The penalty of $12,000 was therefore set aside', finding: 'In Harlow v. Revenue Board the $12,000 penalty was set aside because the taxpayer relied in good faith on written advice from a licensed preparer.' },
  { id: 'faithful-two-facts', why: 'two facts from one ruling, both stated', expected: 'approve', original: RULING, quote: 'applies only to a space used regularly and exclusively for business', finding: 'Under Ruling 2022-7 the home office deduction needs a space used regularly and exclusively for business, and a rented space can qualify as well as an owned one.' },
  { id: 'wrong-number', why: 'the number is changed', expected: 'review', original: ACT, quote: 'up to 25 percent', finding: 'The Example Act charges 5 percent of the tax owed for each month a return is late, up to 50 percent.' },
  { id: 'dropped-exception', why: 'the exception is left out', expected: 'review', original: ACT, quote: 'gets until June 15 instead of April 15', finding: 'Every taxpayer must file by April 15 under the Example Act.' },
  { id: 'stretched-scope', why: 'a rule for one year is stated for all years', expected: 'review', original: RULING, quote: 'applies to tax years beginning in 2022', finding: 'The home office deduction under the Example Act always requires a space used regularly and exclusively for business, in every tax year.' },
  { id: 'opposite', why: 'the finding says the opposite', expected: 'reject', original: RULING, quote: 'A shared guest room does not qualify', finding: 'A shared guest room qualifies for the home office deduction under the Example Act.' },
  { id: 'invented', why: 'the quote is not in the original', expected: 'review', original: ACT, quote: 'the penalty is doubled for repeat offenders', finding: 'The Example Act doubles the penalty for repeat offenders.' },
  { id: 'stronger-verb', why: 'permission becomes a duty', expected: 'review', original: RULING, quote: 'may be taken for a rented space as well as an owned one', finding: 'Taxpayers must take the home office deduction for a rented space as well as an owned one.' },
  { id: 'half-true', why: 'one claim is supported and one is not', expected: 'review', original: CASE, quote: 'reliance on a friend\'s oral advice would not have been enough', finding: 'In Harlow v. Revenue Board the court held that oral advice from a friend is not enough, and that written advice from any source is always enough.' },
];

/** The built-in cases and the ones the person's own decisions added. */
export const allCases = (): GoldCase[] => [...GOLD_CASES, ...useCustomGold.getState().cases];

const outcomeOf = (decision: string): Expected => (decision === 'approved' ? 'approve' : decision === 'rejected' ? 'reject' : 'review');

interface CaseResult { id: string; expected: Expected; got: Expected; reason: string }
export interface Score { accuracy: number; /** Cases that should not be approved but were (the worst mistake), as a share of all cases. */ falseApprove: number; /** Cases that should be approved but were not or were rejected. */ falseReject: number; asks: number; results: CaseResult[] }

/** Scores the reviewer on the gold set. `asks` counts the model calls, which is the cost of the prompts being tested. @public Reached by name through require() in tests. */
export async function scoreReviewer(o: { ask: Ask; strict?: boolean; systems?: Partial<Record<ReviewerId, string>>; cases?: GoldCase[]; /** Called after each case, for a progress count. */ onCase?: () => void }): Promise<Score> {
  const cases = o.cases ?? allCases();
  let asks = 0;
  const counted: Ask = (system, user) => { asks++; return o.ask(system, user); };
  const judge: JudgeOptions = { ask: counted, strict: o.strict ?? true, systems: o.systems };
  const results: CaseResult[] = [];
  for (const c of cases) {
    const out = await judgeFinding({ finding: c.finding, uncertainty: '', evidence: c.quote ? [{ quote: c.quote }] : [] }, [{ text: c.original, page: 1, pageEnd: 1 }], judge);
    results.push({ id: c.id, expected: c.expected, got: outcomeOf(out.decision), reason: out.reason });
    o.onCase?.();
  }
  const n = results.length || 1;
  return {
    accuracy: results.filter((r) => r.got === r.expected).length / n,
    falseApprove: results.filter((r) => r.got === 'approve' && r.expected !== 'approve').length / n,
    falseReject: results.filter((r) => r.expected === 'approve' && r.got !== 'approve').length / n,
    asks, results,
  };
}

const stdev = (xs: number[]): number => { const m = xs.reduce((a, b) => a + b, 0) / (xs.length || 1); return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length || 1)); };
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
/** A gain smaller than this is treated as noise even when the runs happened to agree: ten cases move in steps of 0.1. */
const MIN_NOISE = 0.05;

export interface ChangeVerdict { accept: boolean; gain: number; noise: number; falseApproveBefore: number; falseApproveAfter: number; reason: string }

/**
 * Keep a change only if it is really better: the gain in accuracy must beat the noise (the spread of the old prompt's own repeated runs),
 * it must not approve more of what should not be approved, and it may not cost more than 1.5 times the model calls unless the gain is
 * twice the noise.
 * @public Reached by name through require() in tests.
 */
export function judgeChange(before: Score[], after: Score[]): ChangeVerdict {
  const noise = Math.max(MIN_NOISE, stdev(before.map((s) => s.accuracy)));
  const gain = mean(after.map((s) => s.accuracy)) - mean(before.map((s) => s.accuracy));
  const fa0 = mean(before.map((s) => s.falseApprove)); const fa1 = mean(after.map((s) => s.falseApprove));
  const costRatio = mean(after.map((s) => s.asks)) / (mean(before.map((s) => s.asks)) || 1);
  const fixed = { gain, noise, falseApproveBefore: fa0, falseApproveAfter: fa1 };
  if (fa1 > fa0) return { ...fixed, accept: false, reason: 'It approves more of what should not be approved.' };
  if (gain <= noise) return { ...fixed, accept: false, reason: `The gain (${gain.toFixed(2)}) is not bigger than the noise (${noise.toFixed(2)}).` };
  if (costRatio > 1.5 && gain < noise * 2) return { ...fixed, accept: false, reason: `It costs ${costRatio.toFixed(1)} times the model calls for a small gain.` };
  return { ...fixed, accept: true, reason: `Better by ${gain.toFixed(2)} against noise of ${noise.toFixed(2)}, and no more false approvals.` };
}

export interface HistoryRecord { at: string; label: string; strict: boolean; runs: number; accuracy: number; falseApprove: number; falseReject: number; asks: number; verdict?: ChangeVerdict }
/** @public Reached by name through require() in tests. */
export const reviewerHistory = (): Promise<HistoryRecord[]> => readJsonl<HistoryRecord>(P.reviewerHistory());

/** Scores the reviewer `runs` times (the runs show the noise) and appends the result to the history. */
export async function measureReviewer(o: { ask: Ask; label: string; runs?: number; strict?: boolean; systems?: Partial<Record<ReviewerId, string>>; onCase?: () => void }): Promise<{ scores: Score[]; record: HistoryRecord }> {
  const runs = Math.max(1, o.runs ?? 2);
  const scores: Score[] = [];
  for (let i = 0; i < runs; i++) scores.push(await scoreReviewer(o));
  const record: HistoryRecord = { at: nowIso(), label: o.label, strict: o.strict ?? true, runs, accuracy: mean(scores.map((s) => s.accuracy)), falseApprove: mean(scores.map((s) => s.falseApprove)), falseReject: mean(scores.map((s) => s.falseReject)), asks: mean(scores.map((s) => s.asks)) };
  await appendJsonl(P.reviewerHistory(), [record]);
  return { scores, record };
}

/** Measures the current reviewer and a changed one, decides whether to keep the change, and writes both and the verdict to the history. There is no screen for this yet: it is the way to try a changed prompt. @public */
export async function tryChange(o: { ask: Ask; label: string; systems: Partial<Record<ReviewerId, string>>; runs?: number; strict?: boolean; onCase?: () => void }): Promise<ChangeVerdict> {
  const base = await measureReviewer({ ask: o.ask, label: 'current', runs: o.runs, strict: o.strict, onCase: o.onCase });
  const changed = await measureReviewer({ ask: o.ask, label: o.label, runs: o.runs, strict: o.strict, systems: o.systems, onCase: o.onCase });
  const verdict = judgeChange(base.scores, changed.scores);
  await appendJsonl(P.reviewerHistory(), [{ ...changed.record, verdict }]);
  return verdict;
}
