/**
 * The audit: the manager and judge checking the learned knowledge against the ORIGINAL text, not against a summary or each other.
 *
 *  - Deep review: a finding is re-read against the original passages it came from. In strict mode (the default while this is being
 *    tested) the quote must be in the original, every number in the finding must be in the original, and the review panel (claims, scope and
 *    skeptic reviewers, see panel.ts) must ALL support it with enough confidence before it is approved. Anything less goes to needs-review
 *    with each reviewer's objection attached; only most reviewers finding it unsupported rejects it.
 *  - Sampling: about 1 finding in 50 is picked for a deep review each audit, chosen by a hash of its id (so the choice is repeatable
 *    and testable). Findings written from a summary, inferred ones and low-confidence ones are picked 1 in 10, and every finding of a
 *    document that has already failed a sampled review is picked 1 in 5.
 *  - Backlog: findings nobody has reviewed (provisional or needs-review) are worked through, oldest first, a few per audit, so the
 *    pile of unreviewed knowledge shrinks instead of growing.
 *
 * Reviews are written as ordinary review records ("deep-review"), so they follow the same rules as every other review: they belong
 * to one version of a finding and its evidence, and a changed finding is back to pending.
 */
import { addReview, getFinding, latestReview, searchFindings } from './cycles';
import type { Ask } from './model';
import { MIN_CONFIDENCE, decidePanel, runPanel, type ReviewerId, type Verdict } from './panel';
import { activeSystems } from './reviewerPrompts';
import { promptRoom } from './model';
import { numbersMissingFrom, quoteIsOnThePage } from './quote';
import { originalStored, rawPassagesFor } from './caseSummary';
import type { Finding, ReviewDecision } from './schema';
import { P, readJson, sha256Text, writeJson } from './storage';

const DEEP_REVIEW_ONE_IN = 50;
const RISKY_ONE_IN = 10;
const FAILED_DOC_ONE_IN = 5;
/** Findings a single audit looks at (sampled and backlog together): each is one or two model calls on the phone. */
export const AUDIT_LIMIT = 12;
const BY = 'deep-review';


interface AuditStats { docs: Record<string, { sampled: number; failed: number }>; reviewed: number; approved: number; needsReview: number; rejected: number; deferred: number; lastRunAt?: string }
const statsPath = (agentId: string) => P.checkpoint(`audit-${agentId}`);
const EMPTY: AuditStats = { docs: {}, reviewed: 0, approved: 0, needsReview: 0, rejected: 0, deferred: 0 };
export const auditStats = (agentId: string): Promise<AuditStats> => readJson<AuditStats>(statsPath(agentId), EMPTY);

const bucket = (id: string, salt: string): number => parseInt(sha256Text(`${salt}:${id}`).slice(0, 8), 16);

/** True when this finding is picked for a deep review. Repeatable: the same finding and stats always give the same answer. @public Reached by name through require() in tests. */
export function pickedForDeepReview(f: Pick<Finding, 'recordId' | 'basis' | 'confidence' | 'evidence'>, stats: AuditStats = EMPTY, oneIn = DEEP_REVIEW_ONE_IN): boolean {
  const risky = f.basis === 'inferred' || f.confidence < 0.6 || f.evidence.some((e) => e.fromSummary);
  const failedDoc = f.evidence.some((e) => (stats.docs[e.sourceHash]?.failed ?? 0) > 0);
  const n = failedDoc ? Math.min(oneIn, FAILED_DOC_ONE_IN) : risky ? Math.min(oneIn, RISKY_ONE_IN) : oneIn;
  return bucket(f.recordId, 'deep-review') % n === 0;
}

interface DeepReviewResult { recordId: string; decision: ReviewDecision; verdict: Verdict | 'no-original' | 'mechanical' | 'no-answer'; reason: string }
interface DeepReviewOptions { ask: Ask; /** Strict (default): mechanical checks plus the whole review panel, which must agree. */ strict?: boolean }

/** What can be judged: a finding's text and the quotes it rests on (a stored Finding fits, and so does a case in the gold set). */
export interface Reviewable { finding: string; uncertainty: string; evidence: Array<{ quote?: string }> }
export interface JudgeOptions { ask: Ask; strict: boolean; /** How many characters of the original the reviewers can be shown at once (default 6000). */ room?: number; /** Replacement reviewer instructions, to try a changed prompt (see goldSet.ts). */ systems?: Partial<Record<ReviewerId, string>> }

export interface Outcome { decision: ReviewDecision; verdict: DeepReviewResult['verdict']; reason: string; /** The judge's own decision when it differs (the mechanical checks are the judge's). */ judge?: ReviewDecision }

/** The checks code can make without a model: the quote and every number must be in the original, and strict mode needs a quote at all. */
function mechanicalProblem(f: Reviewable, plain: string, strict: boolean): string | null {
  const quotes = f.evidence.map((e) => e.quote).filter((q): q is string => !!q);
  const badQuote = quotes.find((q) => !quoteIsOnThePage(q, plain));
  if (badQuote) return `The quote "${badQuote.slice(0, 80)}" is not in the original text.`;
  const missing = numbersMissingFrom(f.finding, plain);
  if (missing.length) return `The finding gives ${missing.slice(0, 5).join(', ')}, which the original does not.`;
  return strict && !quotes.length ? 'The finding has no verbatim quote from the original to check it against.' : null;
}

/** What the model's reads say. Strict: the whole review panel (claims, scope, skeptic), decided by the manager's rules. Not strict: the claims reviewer alone. */
async function judgeByReading(f: Reviewable, original: { text: string; complete: boolean }, o: JudgeOptions): Promise<Outcome> {
  const label = original.complete ? 'ORIGINAL' : 'ORIGINAL (excerpts only: the passages around the quote, because the whole text is too long to read at once)';
  const user = `FINDING: ${f.finding}\nUncertainty noted: ${f.uncertainty || 'none'}\n\n${label}:\n"""\n${original.text}\n"""`;
  const { reviews, expected } = await runPanel(user, { ask: o.ask, systems: { ...activeSystems(), ...o.systems }, reviewers: o.strict ? undefined : ['claims'] });
  // A reviewer that still gave no usable answer after a second ask says nothing about the finding: it is not counted as a failed review.
  if (reviews.length < expected) return { decision: 'deferred', verdict: 'no-answer', reason: `Only ${reviews.length} of ${expected} reviewers gave a usable answer, so nothing was decided. It will be tried again.` };
  const out: Outcome = !o.strict
    ? (reviews[0].verdict === 'SUPPORTED' && reviews[0].confidence >= MIN_CONFIDENCE ? { decision: 'approved', verdict: 'SUPPORTED', reason: reviews[0].reason || 'Supported by the original.' } : { decision: 'needs-review', verdict: reviews[0].verdict, reason: reviews[0].reason })
    : decidePanel(reviews, expected);
  // Reviewers who saw only an excerpt may call something unsupported that is said elsewhere: a person decides, they do not reject.
  return !original.complete && out.decision === 'rejected' ? { ...out, decision: 'needs-review', reason: `Only an excerpt of the original could be read, so a person should look. ${out.reason}` } : out;
}

/** Re-reads one finding against the original passages and records a judge and a manager review. Null when there is no such finding. */
async function deepReview(recordId: string, o: DeepReviewOptions): Promise<DeepReviewResult | null> {
  const f = await getFinding(recordId);
  if (!f) return null;
  const strict = o.strict ?? true;
  const record = async (out: Outcome): Promise<DeepReviewResult> => {
    // Nothing was checked (no original stored, or no usable verdict): the finding keeps its status and is looked at again later.
    if (out.verdict !== 'no-answer' && out.verdict !== 'no-original') {
      await addReview({ recordId, role: 'judge', decision: out.judge ?? out.decision, reason: out.reason, by: BY });
      await addReview({ recordId, role: 'manager', decision: out.decision, reason: out.reason, by: BY });
    }
    return { recordId, decision: out.decision, verdict: out.verdict, reason: out.reason };
  };

  const passages = (await Promise.all(f.evidence.map((e) => rawPassagesFor(e)))).flat();
  return record(await judgeFinding(f, passages, { ask: o.ask, strict, room: Math.max(1200, Math.min(9000, promptRoom() - 1800)) }));
}

/**
 * The whole judgement of one finding against its original passages, with no storage: the checks code can make (the quote and the numbers
 * are in the original), then the model's panel. The audit records the result; the gold set (goldSet.ts) scores it.
 */
export async function judgeFinding(f: Reviewable, passages: Array<{ text: string; page: number; pageEnd: number }>, o: JudgeOptions): Promise<Outcome> {
  if (!passages.length) return { decision: 'deferred', verdict: 'no-original', reason: 'The original text is not stored on this phone, so the finding cannot be checked against it.' };
  const quotes = f.evidence.map((e) => e.quote).filter((q): q is string => !!q);
  // The code checks read the whole original; the model is shown as much as fits, centred on the quote.
  const problem = mechanicalProblem(f, passages.map((p) => p.text).join('\n\n'), o.strict);
  if (problem) return { decision: 'needs-review', verdict: 'mechanical', reason: problem };
  const shown = selectOriginal(passages, quotes, o.room ?? DEFAULT_ROOM);
  if (!shown) return { decision: 'deferred', verdict: 'no-answer', reason: 'The original is too long to read at once on this phone and the finding has no quote to find its place, so it could not be checked.' };
  return judgeByReading(f, shown, o);
}

const DEFAULT_ROOM = 6000;
/** Where a quote starts in a passage (the first words of it, ignoring case), or 0 when its place cannot be found. */
function quoteAt(text: string, quotes: string[]): number {
  for (const q of quotes) { const i = text.toLowerCase().indexOf(q.toLowerCase().slice(0, 30)); if (i >= 0) return i; }
  return 0;
}

/**
 * What the reviewers are shown: the whole original when it fits; otherwise the passages that hold the quotes first (cut to a window around
 * the quote when one passage alone is too long), then the others while there is room. Null when it does not fit and there is no quote to
 * centre on: then nothing is guessed and the audit says it could not check.
 */
function selectOriginal(passages: Array<{ text: string; page: number; pageEnd: number }>, quotes: string[], room: number): { text: string; complete: boolean } | null {
  const tag = (p: { page: number; pageEnd: number }) => `[page ${p.page}${p.pageEnd > p.page ? `-${p.pageEnd}` : ''}] `;
  const parts = passages.map((p) => ({ p, has: quotes.some((q) => quoteIsOnThePage(q, p.text)) }));
  if (parts.reduce((n, x) => n + tag(x.p).length + x.p.text.length + 2, 0) <= room) return { text: parts.map((x) => tag(x.p) + x.p.text).join('\n\n'), complete: true };
  if (!parts.some((x) => x.has)) return null;
  const chosen: string[] = []; let used = 0;
  for (const x of [...parts.filter((y) => y.has), ...parts.filter((y) => !y.has)]) {
    const left = room - used - tag(x.p).length - 2;
    if (left < 400) break;
    const start = Math.max(0, quoteAt(x.p.text, quotes) - Math.floor(left / 2));
    const body = x.p.text.length <= left ? x.p.text : x.has ? x.p.text.slice(start, start + left) : x.p.text.slice(0, left);
    chosen.push(tag(x.p) + body); used += tag(x.p).length + body.length + 2;
  }
  return chosen.length ? { text: chosen.join('\n\n'), complete: false } : null;
}

/** True when a deep review has already looked at this version of the finding. */
async function alreadyDeepReviewed(f: Finding): Promise<boolean> {
  const last = await latestReview(f.recordId, 'manager');
  return !!last && last.by === BY && last.findingRevision === f.revision;
}

export interface AuditResult { checked: number; sampled: number; backlog: number; approved: number; needsReview: number; rejected: number; deferred: number; reopened: number }
export interface AuditOptions extends DeepReviewOptions { limit?: number; oneIn?: number; /** Called after each finding is re-read, for a progress count. */ onProgress?: (done: number, total: number) => void }

/** The findings not yet deep-reviewed whose original is on this phone, and how many cannot be checked because it is not. */
async function checkable(all: Finding[]): Promise<{ fresh: Finding[]; unchecked: number }> {
  const fresh: Finding[] = [];
  const stored = new Map<string, boolean>();
  let unchecked = 0;
  for (const f of all) {
    if (await alreadyDeepReviewed(f)) continue;
    // A finding whose original is not on this phone cannot be checked: it is counted, keeps its status, and does not use up the audit's few places.
    const hash = f.evidence[0]?.sourceHash ?? '';
    if (!stored.has(hash)) stored.set(hash, !!hash && await originalStored({ sourceHash: hash }));
    if (stored.get(hash)) fresh.push(f); else unchecked++;
  }
  return { fresh, unchecked };
}

/** Adds one review's outcome to the totals, and marks the document when a sampled approved finding fails (so more of it is sampled next time). */
function tally(totals: { result: AuditResult; stats: AuditStats }, one: { f: Finding; r: DeepReviewResult; wasSampled: boolean }): void {
  const { result, stats } = totals;
  const { f, r, wasSampled } = one;
  result.checked++;
  if (wasSampled) result.sampled++; else result.backlog++;
  if (r.decision === 'approved') result.approved++; else if (r.decision === 'rejected') result.rejected++; else if (r.decision === 'deferred') result.deferred++; else result.needsReview++;
  const failed = r.decision !== 'approved' && r.decision !== 'deferred';
  if (wasSampled && f.status === 'approved' && failed) result.reopened++;
  if (wasSampled) for (const e of f.evidence) { const d = (stats.docs[e.sourceHash] ??= { sampled: 0, failed: 0 }); d.sampled++; if (failed && f.status === 'approved') d.failed++; }
}

/**
 * One audit of an expert: the findings picked by the sample first, then the oldest unreviewed ones, up to `limit` in all. A sampled
 * finding that was approved and fails is reopened (its status goes back to needs-review) and its document is marked as failing, so
 * more of that document is sampled next time. A finding that could not be checked (no original, or no usable answer) is left as it is.
 */
export async function runAudit(agentId: string, o: AuditOptions): Promise<AuditResult> {
  const limit = o.limit ?? AUDIT_LIMIT;
  const stats = await auditStats(agentId);
  const { fresh, unchecked } = await checkable(await searchFindings({ agentId, limit: 2000, status: ['approved', 'provisional', 'needs-review', 'conflicted'] }));
  const sample = fresh.filter((f) => pickedForDeepReview(f, stats, o.oneIn));
  const backlog = fresh.filter((f) => (f.status === 'provisional' || f.status === 'needs-review') && !sample.includes(f)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const result: AuditResult = { checked: 0, sampled: 0, backlog: 0, approved: 0, needsReview: 0, rejected: 0, deferred: unchecked, reopened: 0 };
  const queue = [...sample.slice(0, limit), ...backlog].slice(0, limit);
  for (const [i, f] of queue.entries()) {
    const r = await deepReview(f.recordId, o);
    if (r) tally({ result, stats }, { f, r, wasSampled: sample.includes(f) });
    o.onProgress?.(i + 1, queue.length);
  }
  await writeJson(statsPath(agentId), { ...stats, reviewed: stats.reviewed + result.checked, approved: stats.approved + result.approved, needsReview: stats.needsReview + result.needsReview, rejected: stats.rejected + result.rejected, deferred: stats.deferred + result.deferred, lastRunAt: new Date().toISOString() } satisfies AuditStats);
  return result;
}

/** The unreviewed pile for an expert: how many findings are provisional or need review and have not had a deep review. */
export async function backlogSize(agentId: string): Promise<number> {
  const open = await searchFindings({ agentId, limit: 2000, status: ['provisional', 'needs-review'] });
  let n = 0; for (const f of open) if (!(await alreadyDeepReviewed(f))) n++;
  return n;
}
