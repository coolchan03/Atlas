/**
 * Builds the canonical deliverable of a team run: the final text or files, a revision number, the real test results, the
 * open findings and who verified it. Pure, so the workbench and tests read the same truth as the runner.
 *
 * Verification is evidence-based (audit N02): deterministic checks and real executor receipts count. Tests written by a
 * model or claimed in a worker reply are shown with their provenance but can never make a deliverable "verified".
 */
import { runCheck } from './checks';
import type {
  CheckHit, Finding, TeamArtifact, TeamArtifactExport, TeamCheck, TeamDeliverable, TeamMode, TeamTestProvenance,
  TeamTestResult, WorkstreamSummary,
} from './types';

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
  artifactExport?: TeamArtifactExport;
}

const EXECUTED_PROVENANCE: readonly TeamTestProvenance[] = ['check', 'executor'];

/** True only for a test that really ran: a deterministic check or an executor receipt with captured evidence. */
export function isExecutedTest(test: TeamTestResult): boolean {
  if (test.executed !== true) return false;
  if (test.provenance === 'check') return true;
  return test.provenance === 'executor' && !!test.evidence?.trim();
}

/** Normalizes tests supplied by a caller: tests without a real receipt are marked as model claims. */
export function normalizeWorkerTests(extra: TeamTestResult[]): TeamTestResult[] {
  return extra.map((test) => {
    if (isExecutedTest(test)) return { ...test, executed: true };
    const claim = test.provenance === 'worker-claim' ? 'worker-claim' : 'model-claim';
    return { ...test, provenance: claim, executed: false };
  });
}

/** Runs every deterministic check on the final text and turns each into a pass/fail test result. */
export function testsForDeliverable(args: { checks: TeamCheck[]; draft: string; documents?: string[]; claimHits?: CheckHit[]; extra?: TeamTestResult[] }): TeamTestResult[] {
  const { checks, draft, documents = [], claimHits = [], extra = [] } = args;
  const tests: TeamTestResult[] = checks.map((check) => {
    const hits = runCheck(check, draft, documents);
    const base = { name: check.name, provenance: 'check' as const, executed: true, evidence: `deterministic check ${check.id}` };
    return hits.length === 0
      ? { ...base, passed: true }
      : { ...base, passed: false, detail: hits.map((h) => h.issue).join('; ') };
  });
  if (claimHits.length > 0) tests.push({ name: 'Claim check', passed: false, detail: claimHits.map((h) => h.issue).join('; '), provenance: 'check', executed: true, evidence: 'claim check' });
  return [...tests, ...normalizeWorkerTests(extra)];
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
  const hasContent = content.trim().length > 0;
  if (input.status === 'error' || input.error) return hasContent && (input.draft?.trim() || input.workstreams?.length || input.artifacts?.length) ? 'partial' : 'blocked';
  if (open.length > 0 || input.paused || tests.some((t) => !t.passed)) return 'partial';
  const executed = tests.filter((t) => isExecutedTest(t) && EXECUTED_PROVENANCE.includes(t.provenance as TeamTestProvenance));
  if (executed.length > 0 && executed.every((t) => t.passed)) return 'verified';
  if (input.reviewerUsed) return 'reviewed';
  const claimsOnly = tests.some((t) => !isExecutedTest(t));
  if (claimsOnly || (input.artifacts?.length ?? 0) > 0) return 'unverified';
  return hasContent ? 'draft' : 'unverified';
}

function verifiedByFor(status: TeamDeliverable['status']): TeamDeliverable['verifiedBy'] {
  if (status === 'verified') return 'checks';
  if (status === 'reviewed') return 'reviewer';
  return 'none';
}

/** Builds the canonical deliverable for a finished, paused or failed team run. */
export function buildTeamDeliverable(input: DeliverableInput): TeamDeliverable {
  const artifacts = input.artifacts ?? [];
  const open = input.findings.filter((f) => f.status === 'open').map((f) => `${f.passage}: ${f.issue}`);
  const tests = testsForDeliverable({ checks: input.checks, draft: input.draft ?? '', documents: input.documents, claimHits: input.claimHits, extra: input.workerTests });
  const content = deliverableContent(input);
  const status = deliverableStatus({ input, open, tests, content });
  const kind: TeamDeliverable['kind'] = artifacts.length > 0 ? 'diff' : input.workstreams?.length ? 'report' : 'document';
  const verifiedBy = verifiedByFor(status);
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
    ...(input.artifactExport ? { artifactExport: input.artifactExport } : {}),
    createdAt: new Date().toISOString(),
  };
}
