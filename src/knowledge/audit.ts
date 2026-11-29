/**
 * The audit: the manager and judge checking the learned knowledge against the ORIGINAL text, not against a summary or each other.
 *
 *  - Deep review: a finding is re-read against the original passages it came from. In strict mode (the default while this is being
 *    tested) the quote must be in the original, every number in the finding must be in the original, and two independent questions
 *    to the model must BOTH say "supported" before the finding is approved. Anything less goes to needs-review; only two agreeing
 *    "unsupported" answers reject it.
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
import { numbersMissingFrom, quoteIsOnThePage } from './quote';
import { rawPassagesFor } from './caseSummary';
import type { Finding, ReviewDecision } from './schema';
import { P, readJson, sha256Text, writeJson } from './storage';

export const DEEP_REVIEW_ONE_IN = 50;
const RISKY_ONE_IN = 10;
const FAILED_DOC_ONE_IN = 5;
/** Findings a single audit looks at (sampled and backlog together): each is one or two model calls on the phone. */
export const AUDIT_LIMIT = 12;
const BY = 'deep-review';

export type Verdict = 'SUPPORTED' | 'PARTIAL' | 'UNSUPPORTED' | 'CONTRADICTED';

export interface AuditStats { docs: Record<string, { sampled: number; failed: number }>; reviewed: number; approved: number; needsReview: number; rejected: number; deferred: number; lastRunAt?: string }
const statsPath = (agentId: string) => P.checkpoint(`audit-${agentId}`);
const EMPTY: AuditStats = { docs: {}, reviewed: 0, approved: 0, needsReview: 0, rejected: 0, deferred: 0 };
export const auditStats = (agentId: string): Promise<AuditStats> => readJson<AuditStats>(statsPath(agentId), EMPTY);

const bucket = (id: string, salt: string): number => parseInt(sha256Text(`${salt}:${id}`).slice(0, 8), 16);

/** True when this finding is picked for a deep review. Repeatable: the same finding and stats always give the same answer. */
export function pickedForDeepReview(f: Pick<Finding, 'recordId' | 'basis' | 'confidence' | 'evidence'>, stats: AuditStats = EMPTY, oneIn = DEEP_REVIEW_ONE_IN): boolean {
  const risky = f.basis === 'inferred' || f.confidence < 0.6 || f.evidence.some((e) => e.fromSummary);
  const failedDoc = f.evidence.some((e) => (stats.docs[e.sourceHash]?.failed ?? 0) > 0);
  const n = failedDoc ? Math.min(oneIn, FAILED_DOC_ONE_IN) : risky ? Math.min(oneIn, RISKY_ONE_IN) : oneIn;
  return bucket(f.recordId, 'deep-review') % n === 0;
}

const SYSTEM = [
  'You are a strict reviewer. You are given a FINDING and the ORIGINAL passages it says it came from. Decide whether the original, read alone, supports the finding.',
  'SUPPORTED: every claim, name, number, condition and exception in the finding is stated in the original or follows directly from it.',
  'PARTIAL: part is supported, but the finding adds something, drops a condition or exception, or states it more strongly than the original.',
  'UNSUPPORTED: the original does not say this. CONTRADICTED: the original says something different.',
  'When in doubt choose PARTIAL. Reply with exactly two lines:\nVERDICT: <SUPPORTED, PARTIAL, UNSUPPORTED or CONTRADICTED>\nREASON: one sentence naming the exact part.',
].join('\n');
const SECOND_LOOK = 'First list, in one line, anything in the FINDING that the ORIGINAL does not say. Then give the verdict. Reply with exactly three lines:\nMISSING: <list, or none>\nVERDICT: <SUPPORTED, PARTIAL, UNSUPPORTED or CONTRADICTED>\nREASON: one sentence.';

/** The verdict in a reply, or null when it has none. @public */
export function parseVerdict(reply: string): { verdict: Verdict; reason: string } | null {
  const m = /VERDICT\s*:\s*\**\s*(SUPPORTED|PARTIAL|UNSUPPORTED|CONTRADICTED)/i.exec(reply);
  if (!m) return null;
  const reason = /REASON\s*:\s*(.+)/i.exec(reply)?.[1]?.trim() ?? '';
  return { verdict: m[1].toUpperCase() as Verdict, reason: reason.slice(0, 300) };
}

export interface DeepReviewResult { recordId: string; decision: ReviewDecision; verdict: Verdict | 'no-original' | 'mechanical' | 'no-answer'; reason: string }
export interface DeepReviewOptions { ask: Ask; /** Strict (default): mechanical checks plus two agreeing "supported" answers. */ strict?: boolean }

interface Outcome { decision: ReviewDecision; verdict: DeepReviewResult['verdict']; reason: string; /** The judge's own decision when it differs (the mechanical checks are the judge's). */ judge?: ReviewDecision }

/** The checks code can make without a model: the quote and every number must be in the original, and strict mode needs a quote at all. */
function mechanicalProblem(f: Finding, plain: string, strict: boolean): string | null {
  const quotes = f.evidence.map((e) => e.quote).filter((q): q is string => !!q);
  const badQuote = quotes.find((q) => !quoteIsOnThePage(q, plain));
  if (badQuote) return `The quote "${badQuote.slice(0, 80)}" is not in the original text.`;
  const missing = numbersMissingFrom(f.finding, plain);
  if (missing.length) return `The finding gives ${missing.slice(0, 5).join(', ')}, which the original does not.`;
  return strict && !quotes.length ? 'The finding has no verbatim quote from the original to check it against.' : null;
}

/** What the model's reads say. Strict: two reads must both support it to approve, and both must find it unsupported to reject. */
async function judgeByReading(f: Finding, original: string, o: { ask: Ask; strict: boolean }): Promise<Outcome> {
  const user = `FINDING: ${f.finding}\nUncertainty noted: ${f.uncertainty || 'none'}\n\nORIGINAL:\n"""\n${original.slice(0, 9000)}\n"""`;
  const first = parseVerdict(await o.ask(SYSTEM, user));
  if (!first) return { decision: 'deferred', verdict: 'no-answer', reason: 'The reviewer gave no usable verdict.' };
  if (!o.strict) return first.verdict === 'SUPPORTED' ? { decision: 'approved', verdict: 'SUPPORTED', reason: first.reason || 'Supported by the original.' } : { decision: 'needs-review', verdict: first.verdict, reason: first.reason };
  const second = parseVerdict(await o.ask(`${SYSTEM}\n${SECOND_LOOK}`, user));
  if (first.verdict === 'SUPPORTED' && second?.verdict === 'SUPPORTED') return { decision: 'approved', verdict: 'SUPPORTED', reason: `Two independent reads agree: ${first.reason}` };
  const bad = (v?: Verdict) => v === 'UNSUPPORTED' || v === 'CONTRADICTED';
  if (bad(first.verdict) && bad(second?.verdict)) return { decision: 'rejected', verdict: first.verdict, reason: `Two independent reads found it ${first.verdict.toLowerCase()}: ${first.reason}` };
  return { decision: 'needs-review', verdict: first.verdict !== 'SUPPORTED' ? first.verdict : second?.verdict ?? 'PARTIAL', reason: `The two reads did not both support it: ${first.reason || second?.reason || ''}`.trim() };
}

/** Re-reads one finding against the original passages and records a judge and a manager review. Null when there is no such finding. */
export async function deepReview(recordId: string, o: DeepReviewOptions): Promise<DeepReviewResult | null> {
  const f = await getFinding(recordId);
  if (!f) return null;
  const strict = o.strict ?? true;
  const record = async (out: Outcome): Promise<DeepReviewResult> => {
    // A reply that gave no verdict says nothing about the finding: leave it as it is, to be looked at again next time.
    if (out.verdict !== 'no-answer') {
      await addReview({ recordId, role: 'judge', decision: out.judge ?? out.decision, reason: out.reason, by: BY });
      await addReview({ recordId, role: 'manager', decision: out.decision, reason: out.reason, by: BY });
    }
    return { recordId, decision: out.decision, verdict: out.verdict, reason: out.reason };
  };

  const passages = (await Promise.all(f.evidence.map((e) => rawPassagesFor(e)))).flat();
  if (!passages.length) return record({ decision: 'deferred', verdict: 'no-original', reason: 'The original text is not stored on this phone, so the finding cannot be checked against it.' });
  const problem = mechanicalProblem(f, passages.map((p) => p.text).join('\n\n'), strict);
  if (problem) return record({ decision: 'needs-review', verdict: 'mechanical', reason: problem });
  const original = passages.map((p) => `[page ${p.page}${p.pageEnd > p.page ? `-${p.pageEnd}` : ''}] ${p.text}`).join('\n\n');
  return record(await judgeByReading(f, original, { ask: o.ask, strict }));
}

/** True when a deep review has already looked at this version of the finding. */
async function alreadyDeepReviewed(f: Finding): Promise<boolean> {
  const last = await latestReview(f.recordId, 'manager');
  return !!last && last.by === BY && last.findingRevision === f.revision;
}

export interface AuditResult { checked: number; sampled: number; backlog: number; approved: number; needsReview: number; rejected: number; deferred: number; reopened: number }
export interface AuditOptions extends DeepReviewOptions { limit?: number; oneIn?: number }

/**
 * One audit of an expert: the findings picked by the sample first, then the oldest unreviewed ones, up to `limit` in all. A sampled
 * finding that was approved and fails is reopened (its status goes back to needs-review) and its document is marked as failing, so
 * more of that document is sampled next time.
 */
export async function runAudit(agentId: string, o: AuditOptions): Promise<AuditResult> {
  const limit = o.limit ?? AUDIT_LIMIT;
  const stats = await auditStats(agentId);
  const all = (await searchFindings({ agentId, limit: 2000, status: ['approved', 'provisional', 'needs-review', 'conflicted'] }));
  const fresh: Finding[] = [];
  for (const f of all) if (!(await alreadyDeepReviewed(f))) fresh.push(f);
  const sample = fresh.filter((f) => pickedForDeepReview(f, stats, o.oneIn));
  const backlog = fresh.filter((f) => (f.status === 'provisional' || f.status === 'needs-review') && !sample.includes(f)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const queue = [...sample.slice(0, limit), ...backlog].slice(0, limit);
  const result: AuditResult = { checked: 0, sampled: 0, backlog: 0, approved: 0, needsReview: 0, rejected: 0, deferred: 0, reopened: 0 };
  for (const f of queue) {
    const wasSampled = sample.includes(f);
    const r = await deepReview(f.recordId, o);
    if (!r) continue;
    result.checked++;
    if (wasSampled) result.sampled++; else result.backlog++;
    if (r.decision === 'approved') result.approved++; else if (r.decision === 'rejected') result.rejected++; else if (r.decision === 'deferred') result.deferred++; else result.needsReview++;
    const failed = r.decision !== 'approved' && r.decision !== 'deferred';
    if (wasSampled && f.status === 'approved' && failed) result.reopened++;
    if (wasSampled) for (const e of f.evidence) { const d = (stats.docs[e.sourceHash] ??= { sampled: 0, failed: 0 }); d.sampled++; if (failed && f.status === 'approved') d.failed++; }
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
