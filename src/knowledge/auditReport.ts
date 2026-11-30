/**
 * A report of what the audit found for one expert, as plain text a person can share: how much of the knowledge has been checked against
 * the original text, which documents are doing worst, what still needs a person, and how good the reviewer itself has been on the
 * known cases. Built from what is stored, with no model call, so nothing in it is written by the AI.
 */
import { auditStats, backlogSize } from './audit';
import { getProfile } from './agents';
import { latestReview, searchFindings } from './cycles';
import { listDocuments } from './documents';
import { reviewerHistory } from './goldSet';
import type { Finding, FindingStatus } from './schema';

const STATUS_WORDS: Array<[FindingStatus, string]> = [
  ['approved', 'Approved (checked by the judge and the manager)'], ['provisional', 'Provisional (not yet fully reviewed)'], ['needs-review', 'Needs a person'],
  ['conflicted', 'Conflicts with another finding'], ['rejected', 'Rejected'],
];
const MAX_LISTED = 25;

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : 'none');

/** One finding needing a person: what it says, where it is from, and why the reviewers did not approve it. */
async function needsLine(f: Finding): Promise<string> {
  const why = (await latestReview(f.recordId, 'manager'))?.reason ?? 'No reason was recorded.';
  const where = `${f.documentTitle ?? f.evidence[0]?.sourceId ?? 'unknown source'}${f.evidence[0]?.page ? `, page ${f.evidence[0].page}` : ''}`;
  return `- "${f.finding.slice(0, 200)}" (${where})\n  Why: ${why.slice(0, 220)}`;
}

export async function auditReportMarkdown(agentId: string): Promise<string> {
  const [profile, findings, stats, docs, runs, backlog] = await Promise.all([
    getProfile(agentId), searchFindings({ agentId, limit: 5000 }), auditStats(agentId), listDocuments(), reviewerHistory(), backlogSize(agentId),
  ]);
  const counts = (s: FindingStatus) => findings.filter((f) => f.status === s).length;
  const lines: string[] = [`# Knowledge audit: ${profile?.name ?? agentId}`, '', `${findings.length} findings in all. Made from what is stored on this phone; no part of this report was written by the AI.`, '', '## Status'];
  for (const [s, label] of STATUS_WORDS) lines.push(`- ${label}: ${counts(s)} (${pct(counts(s), findings.length)})`);
  lines.push('', '## What the audit has checked', `- Re-read against the original text: ${stats.reviewed} finding${stats.reviewed === 1 ? '' : 's'}${stats.lastRunAt ? `, last run ${stats.lastRunAt.slice(0, 10)}` : ''}.`,
    `- Approved by the audit: ${stats.approved}. Sent to a person: ${stats.needsReview}. Rejected: ${stats.rejected}. Could not be checked: ${stats.deferred}.`, `- Still unreviewed: ${backlog}.`);
  const failing = Object.entries(stats.docs).filter(([, d]) => d.failed > 0);
  lines.push('', '## Documents that failed a sample');
  if (!failing.length) lines.push('None so far.');
  for (const [hash, d] of failing) lines.push(`- ${docs.find((x) => x.hash === hash)?.title ?? docs.find((x) => x.hash === hash)?.name ?? hash.slice(0, 8)}: ${d.failed} of ${d.sampled} sampled findings failed`);
  const open = findings.filter((f) => f.status === 'needs-review' || f.status === 'conflicted');
  lines.push('', `## Waiting for a person (${open.length})`);
  for (const f of open.slice(0, MAX_LISTED)) lines.push(await needsLine(f));
  if (open.length > MAX_LISTED) lines.push(`...and ${open.length - MAX_LISTED} more.`);
  lines.push('', '## How good the reviewer has been');
  if (!runs.length) lines.push('It has not been scored on the known cases yet.');
  for (const r of runs.slice(-5).reverse()) lines.push(`- ${r.at.slice(0, 10)}, ${r.label}: right on ${Math.round(r.accuracy * 10)} of 10, ${Math.round(r.falseApprove * 10)} wrongly approved`);
  lines.push('', 'The AI reviewers help find mistakes; they do not replace reading the source. Anything important should be checked against it.');
  return lines.join('\n');
}
