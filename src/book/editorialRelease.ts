/**
 * Turns the real book outputs into the editorial evidence the pipeline gate checks: a completed critic
 * report, the Writer's revised manuscript, the independent Final Editor review and the validated PDF.
 * Nothing here creates evidence from a manual export; each step must come from the real stage output.
 */
import type { CriticRunState } from './literaryCritic';
import { useBookTurns, type FinalEditorReport, type WriterTurnResult } from './bookTurns';
import type { FinalizeTypesetResult, PdfValidationResult } from './bookTypeset';
import {
  EDITORIAL_STAGES, editorialReview, emptyPipeline,
  type BookEditorialArtifacts, type CriticReportEvidence,
  type IndependentReviewEvidence, type RevisedManuscriptEvidence, type ValidatedPdfEvidence,
} from '../writing/bookPipeline';
import { useBookPipeline } from '../writing/bookPipelineStore';

const clean = (value: unknown): string => String(value ?? '').replace(/\s+/g, ' ').trim();

/** The critic's report as stored evidence. Complete only when every chunk was read with no blockers. */
export function criticReportEvidence(state: CriticRunState): CriticReportEvidence {
  const findings = Array.isArray(state.findings) ? state.findings : [];
  const totalChunks = state.chunks?.length ?? 0;
  const readChunks = state.chunksRead?.length ?? 0;
  const complete = state.status === 'complete' && !!state.coverage?.complete && readChunks > 0 && (state.blockers?.length ?? 0) === 0;
  const lines = findings.length
    ? [
      `Critic report for ${state.manuscriptVersion}: ${findings.length} finding(s).`,
      ...findings.map((finding) => `- [${finding.severity}] ${finding.id} ${finding.paragraphId}: ${clean(finding.requiredChange)} (evidence: "${clean(finding.evidence)}")`),
    ]
    : [`Critic report for ${state.manuscriptVersion}: every chunk (${readChunks} of ${totalChunks}) was read; no findings.`];
  return {
    id: `critic-${state.manuscriptVersion}`,
    manuscriptVersion: state.manuscriptVersion,
    report: lines.join('\n'),
    complete,
    findings: findings.length,
    coveragePercent: state.coverage?.coveragePercent ?? 0,
  };
}

/** The Writer's revised manuscript, linked to the critic report version it started from. */
export function revisedManuscriptEvidence(critic: CriticRunState, writer: WriterTurnResult): RevisedManuscriptEvidence {
  return {
    manuscriptVersion: writer.manuscript.versionId,
    previousVersionId: writer.previousVersionId,
    changedParagraphIds: [...(writer.changedParagraphIds ?? [])],
    receivedCriticReportId: `critic-${critic.manuscriptVersion}`,
  };
}

/** The independent Final Editor review, linked to the revised manuscript version it checked. */
export function independentReviewEvidence(writer: WriterTurnResult, report: FinalEditorReport): IndependentReviewEvidence {
  const checks = Array.isArray(report.checks) ? report.checks : [];
  const unresolved = Array.isArray(report.unresolvedFindingIds) ? [...report.unresolvedFindingIds] : [];
  const approved = report.status === 'approved' && unresolved.length === 0 && checks.every((check) => check.ok);
  const lines = [
    clean(report.summary),
    ...checks.map((check) => `- ${check.ok ? 'PASS' : 'FAIL'} ${check.id}: ${clean(check.detail)}`),
  ].filter(Boolean);
  return {
    reportId: `review-${writer.manuscript.versionId}`,
    manuscriptVersion: report.manuscript.versionId,
    reviewer: 'final-editor',
    independent: true,
    approved,
    unresolved,
    report: lines.join('\n'),
  };
}

/** A finalized and reopened PDF linked to the manuscript revision it was typeset from. */
export function validatedPdfEvidence(input: {
  manuscriptVersion: string;
  finalize?: FinalizeTypesetResult;
  validation?: PdfValidationResult;
  hash?: string;
}): ValidatedPdfEvidence {
  const finalize = input.finalize;
  const validation = finalize?.reopened?.validation ?? finalize?.validation ?? input.validation;
  const reopenedOk = !finalize || (finalize.ok && !!finalize.reopened?.valid && finalize.reopened.hashMatches && finalize.reopened.textMatches);
  return {
    revisionId: input.manuscriptVersion,
    validated: !!validation?.ok && reopenedOk,
    fontsEmbedded: !!validation?.fontsEmbedded,
    pageCount: validation?.pageCount ?? 0,
    hash: finalize?.hash ?? input.hash ?? '',
  };
}

/** Real editorial stage outputs. Missing stages stay missing. */
export interface EditorialReleaseInput {
  critic?: CriticRunState;
  writer?: WriterTurnResult;
  review?: FinalEditorReport;
  manuscriptVersion?: string;
  finalize?: FinalizeTypesetResult;
  validation?: PdfValidationResult;
  hash?: string;
}

export interface EditorialReleaseStatus {
  ok: boolean;
  label: string;
  blockers: string[];
}

/** Builds the full evidence chain from the real stage outputs. Missing stages stay missing. */
export function buildEditorialArtifacts(input: EditorialReleaseInput): BookEditorialArtifacts {
  const artifacts: BookEditorialArtifacts = {};
  if (input.critic) artifacts.criticReport = criticReportEvidence(input.critic);
  if (input.critic && input.writer) artifacts.revisedManuscript = revisedManuscriptEvidence(input.critic, input.writer);
  if (input.writer && input.review) artifacts.independentReview = independentReviewEvidence(input.writer, input.review);
  const revisionId = input.manuscriptVersion ?? input.review?.manuscript?.versionId ?? input.writer?.manuscript?.versionId;
  if (revisionId && (input.finalize || input.validation || input.hash)) {
    artifacts.validatedPdf = validatedPdfEvidence({
      manuscriptVersion: revisionId, finalize: input.finalize, validation: input.validation, hash: input.hash,
    });
  }
  return artifacts;
}

/** The release status for a book: reviewed only when the whole evidence chain is complete and linked. */
export function evaluateEditorialRelease(artifacts: BookEditorialArtifacts): EditorialReleaseStatus {
  const status = editorialReview(artifacts);
  return { ok: status.reviewed, label: status.label, blockers: status.blockers };
}

/** Moves the four editorial stages only after the complete evidence chain has passed the gate. */
function advanceEditorialStages(projectId: string, artifacts: BookEditorialArtifacts): void {
  for (const stage of EDITORIAL_STAGES) {
    let state = useBookPipeline.getState();
    const pipeline = state.pipelines?.[projectId] ?? emptyPipeline();
    if (pipeline[stage] === 'done') continue;
    if (pipeline[stage] === 'todo') {
      const started = state.start(projectId, stage, artifacts);
      if (!started.ok) break;
    }
    state = useBookPipeline.getState();
    const finished = state.finish(projectId, stage, artifacts);
    if (!finished.ok) break;
  }
}

/**
 * Records real editorial outputs for a project and advances the four editorial stages only when the
 * whole chain passes. An incomplete chain stays blocked and never advances a stage. Outputs not
 * supplied here are read from the project's persisted book turn state.
 */
export function recordEditorialRelease(projectId: string, input: EditorialReleaseInput = {}): EditorialReleaseStatus {
  const saved = useBookTurns.getState().projects[projectId];
  const critic = input.critic ?? saved?.criticState;
  const writer = input.writer ?? saved?.writerState;
  const review = input.review ?? saved?.editorReport;
  const manuscriptVersion = input.manuscriptVersion
    ?? input.review?.manuscript?.versionId
    ?? input.writer?.manuscript?.versionId
    ?? saved?.editorReport?.manuscript?.versionId
    ?? saved?.writerState?.manuscript?.versionId;
  const artifacts = buildEditorialArtifacts({
    critic, writer, review, manuscriptVersion,
    finalize: input.finalize, validation: input.validation, hash: input.hash,
  });
  if (Object.keys(artifacts).length > 0) useBookPipeline.getState().recordArtifacts(projectId, artifacts);
  const merged = useBookPipeline.getState().artifacts?.[projectId] ?? {};
  const release = evaluateEditorialRelease(merged);
  if (release.ok) advanceEditorialStages(projectId, merged);
  return release;
}
