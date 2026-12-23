/**
 * Builds the canonical deliverable of a team run: the final text or files, a revision number, the real test results, the
 * open findings and who verified it. Pure, so the workbench and tests read the same truth as the runner.
 */
import { runCheck } from './checks';
import type { CheckHit, Finding, TeamArtifact, TeamCheck, TeamDeliverable, TeamMode, TeamTestResult, WorkstreamSummary } from './types';

export interface DeliverableInput {
  teamName: string;
  task: string;
  mode?: TeamMode;
  draft?: string;
  status: 'clean' | 'open' | 'error';
  findings: Finding[];
  checks: TeamCheck[];
  documents?: string[];
  claimHits?: CheckHit[];
  workstreams?: WorkstreamSummary[];
  artifacts?: TeamArtifact[];
  workerTests?: TeamTestResult[];
  revision?: number;
  reviewerUsed?: boolean;
  paused?: boolean;
  error?: string;
}

/** Runs every deterministic check on the final text and turns each into a pass/fail test result. */
export function testsForDeliverable(args: { checks: TeamCheck[]; draft: string; documents?: string[]; claimHits?: CheckHit[]; extra?: TeamTestResult[] }): TeamTestResult[] {
  const { checks, draft, documents = [], claimHits = [], extra = [] } = args;
  const tests: TeamTestResult[] = checks.map((check) => {
    const hits = runCheck(check, draft, documents);
    return hits.length === 0
      ? { name: check.name, passed: true }
      : { name: check.name, passed: false, detail: hits.map((h) => h.issue).join('; ') };
  });
  if (claimHits.length > 0) tests.push({ name: 'Claim check', passed: false, detail: claimHits.map((h) => h.issue).join('; ') });
  return [...tests, ...extra];
}

/** The text of the final deliverable: merged files when there are files, else reports, else the draft. */
export function deliverableContent(input: Pick<DeliverableInput, 'draft' | 'artifacts' | 'workstreams' | 'task'>): string {
  const artifacts = input.artifacts ?? [];
  if (artifacts.length > 0) {
    return artifacts.map((a) => `## ${a.path}\n\n${a.content}`).join('\n\n');
  }
  const reports = (input.workstreams ?? []).map((w) => `## ${w.title} (${w.memberName})\n\n${w.report ?? ''}`).join('\n\n');
  if (reports.trim()) return reports;
  return (input.draft ?? '').trim() || `No deliverable was produced for: ${input.task}`;
}

const shortTitle = (teamName: string, task: string): string => {
  const line = task.split('\n').find((l) => l.trim())?.trim() ?? '';
  const title = `${teamName}: ${line}`;
  return title.length > 90 ? `${title.slice(0, 89)}…` : title;
};

function deliverableStatus(args: { input: DeliverableInput; open: string[]; tests: TeamTestResult[]; content: string }): TeamDeliverable['status'] {
  const { input, open, tests, content } = args;
  if (input.status === 'error' || input.error) return content.trim() && (input.draft?.trim() || input.workstreams?.length) ? 'partial' : 'blocked';
  if (open.length > 0 || tests.some((t) => !t.passed) || input.paused) return 'partial';
  return 'verified';
}

function verifiedByFor(input: DeliverableInput, status: TeamDeliverable['status'], tests: TeamTestResult[]): TeamDeliverable['verifiedBy'] {
  if (status === 'blocked') return 'none';
  if (input.reviewerUsed || input.mode !== 'parallel') return 'reviewer';
  return tests.length > 0 && tests.every((t) => t.passed) ? 'checks' : 'none';
}

/** Builds the canonical deliverable for a finished, paused or failed team run. */
export function buildTeamDeliverable(input: DeliverableInput): TeamDeliverable {
  const artifacts = input.artifacts ?? [];
  const open = input.findings.filter((f) => f.status === 'open').map((f) => `${f.passage}: ${f.issue}`);
  const tests = testsForDeliverable({ checks: input.checks, draft: input.draft ?? '', documents: input.documents, claimHits: input.claimHits, extra: input.workerTests });
  const content = deliverableContent(input);
  const status = deliverableStatus({ input, open, tests, content });
  const kind: TeamDeliverable['kind'] = artifacts.length > 0 ? 'diff' : input.workstreams?.length ? 'report' : 'document';
  const verifiedBy = verifiedByFor(input, status, tests);
  return {
    id: `deliverable-${Date.now()}`,
    kind,
    title: shortTitle(input.teamName, input.task),
    content,
    revision: Math.max(1, input.revision ?? 1),
    status,
    verifiedBy,
    tests,
    openFindings: open,
    artifacts,
    createdAt: new Date().toISOString(),
  };
}
