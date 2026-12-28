/**
 * The book pipeline: the stages a book goes through, in order, with each stage's status kept per
 * project. A stage cannot start until every stage before it is done, so drafts never begin before
 * the outline is settled. The last four stages are the editorial release gate:
 *   critic - an actual, complete critic report on a frozen manuscript
 *   revise - a revised manuscript made from that report
 *   review - an independent review that approves the revised manuscript
 *   export - a validated PDF linked to that exact revised manuscript revision
 * A manual export alone never completes these stages. Pure: the store (bookPipelineStore.ts) holds
 * the state; this module decides moves and checks evidence.
 */

export const BOOK_STAGES = [
  'outline',
  'briefs',
  'drafts',
  'continuity',
  'revision',
  'timeline',
  'critic',
  'revise',
  'review',
  'export',
] as const;

export type BookStage = (typeof BOOK_STAGES)[number];
export type EditorialStage = 'critic' | 'revise' | 'review' | 'export';
export const EDITORIAL_STAGES: readonly EditorialStage[] = ['critic', 'revise', 'review', 'export'];
export const STAGE_LABELS: Record<BookStage, string> = {
  outline: 'Outline',
  briefs: 'Chapter briefs',
  drafts: 'Drafts',
  continuity: 'Continuity',
  revision: 'Revision',
  timeline: 'Timeline',
  critic: 'Critic report',
  revise: 'Revised manuscript',
  review: 'Independent review',
  export: 'Validated PDF',
};
export type StageStatus = 'todo' | 'doing' | 'done';
export type BookPipeline = Record<BookStage, StageStatus>;

export type StageMove =
  | { ok: true; pipeline: BookPipeline }
  | { ok: false; reason: string };

/** What the Literary Critic produced: a completed report tied to one frozen manuscript version. */
export interface CriticReportEvidence {
  id: string;
  manuscriptVersion: string;
  report: string;
  complete: boolean;
  findings: number;
  coveragePercent?: number;
}

/** What the Writer produced: a new manuscript version made from a stored critic report. */
export interface RevisedManuscriptEvidence {
  manuscriptVersion: string;
  previousVersionId: string;
  changedParagraphIds: string[];
  receivedCriticReportId: string;
}

/** What the independent Final Editor produced for the revised manuscript. */
export interface IndependentReviewEvidence {
  reportId: string;
  manuscriptVersion: string;
  reviewer: string;
  independent: boolean;
  approved: boolean;
  unresolved: string[];
  report: string;
}

/** A PDF that was validated after reopen and linked to the revised manuscript revision. */
export interface ValidatedPdfEvidence {
  revisionId: string;
  hash: string;
  pageCount: number;
  validated: boolean;
  fontsEmbedded: boolean;
}

export interface BookEditorialArtifacts {
  criticReport?: CriticReportEvidence;
  revisedManuscript?: RevisedManuscriptEvidence;
  independentReview?: IndependentReviewEvidence;
  validatedPdf?: ValidatedPdfEvidence;
}

export const EDITORIAL_REVIEWED_LABEL = 'Editorially reviewed: critic report, revised manuscript, independent review and validated PDF are linked.';
export const MANUAL_EXPORT_LABEL = 'Manual export - not editorially reviewed.';

const hasText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Every stage of a pipeline, filling missing stages from older saved pipelines with 'todo'. */
export function normalizePipeline(pipeline: Partial<BookPipeline> | undefined | null): BookPipeline {
  const out = {} as BookPipeline;
  for (const stage of BOOK_STAGES) out[stage] = pipeline?.[stage] ?? 'todo';
  return out;
}

export const emptyPipeline = (): BookPipeline => normalizePipeline(undefined);

/** The stage that must be finished before `stage` can start, or null for the first stage. */
export const previousStage = (stage: BookStage): BookStage | null => {
  const i = BOOK_STAGES.indexOf(stage);
  return i > 0 ? BOOK_STAGES[i - 1] : null;
};

export const isEditorialStage = (stage: BookStage): stage is EditorialStage =>
  (EDITORIAL_STAGES as readonly string[]).includes(stage);

/** Every stage before `stage` must be done. Refused with the first one that is not. */
const blocker = (pipeline: BookPipeline, stage: BookStage): string | null => {
  const unfinished = BOOK_STAGES.slice(0, BOOK_STAGES.indexOf(stage)).find((s) => pipeline[s] !== 'done');
  return unfinished ? `${stage} cannot start until ${unfinished} is done` : null;
};

export function criticReportProblem(report: CriticReportEvidence | undefined): string | null {
  if (!report) return 'the critic report is missing';
  if (!hasText(report.id)) return 'the critic report has no id';
  if (!hasText(report.manuscriptVersion)) return 'the critic report is not linked to a manuscript version';
  if (!hasText(report.report)) return 'the critic report is empty';
  if (!report.complete) return 'the critic report is not complete';
  if (!Number.isFinite(report.findings) || report.findings < 0) return 'the critic report has no finding count';
  if (report.coveragePercent !== undefined && report.coveragePercent < 100) return `the critic report covers only ${report.coveragePercent}% of the manuscript`;
  return null;
}

export function revisedManuscriptProblem(
  revised: RevisedManuscriptEvidence | undefined,
  critic: CriticReportEvidence | undefined,
): string | null {
  const criticProblem = criticReportProblem(critic);
  if (criticProblem) return criticProblem;
  if (!revised) return 'the revised manuscript is missing';
  if (!hasText(revised.manuscriptVersion)) return 'the revised manuscript has no version id';
  if (!hasText(revised.previousVersionId)) return 'the revised manuscript is not linked to its previous version';
  if (!hasText(revised.receivedCriticReportId)) return 'the revised manuscript is not linked to a critic report';
  if (revised.receivedCriticReportId !== critic!.id) return 'the revised manuscript was not made from this critic report';
  if (revised.previousVersionId !== critic!.manuscriptVersion) return 'the revised manuscript does not start from the critic report version';
  if (!Array.isArray(revised.changedParagraphIds)) return 'the revised manuscript has no paragraph comparison';
  if (critic!.findings > 0 && revised.changedParagraphIds.length === 0) return 'the revised manuscript does not change any paragraph for the open critic findings';
  return null;
}

export function independentReviewProblem(
  review: IndependentReviewEvidence | undefined,
  revised: RevisedManuscriptEvidence | undefined,
): string | null {
  if (!review) return 'the independent review is missing';
  if (!hasText(review.reportId)) return 'the independent review has no id';
  if (!hasText(review.report)) return 'the independent review is empty';
  if (!hasText(review.reviewer)) return 'the independent review has no reviewer';
  if (!review.independent || review.reviewer.trim().toLowerCase() === 'writer') return 'the independent review is not independent of the writer';
  if (!hasText(review.manuscriptVersion)) return 'the independent review is not linked to the revised manuscript';
  if (!revised || review.manuscriptVersion !== revised.manuscriptVersion) return 'the independent review does not match the revised manuscript version';
  if (!review.approved) return 'the independent review did not approve the revised manuscript';
  if (Array.isArray(review.unresolved) && review.unresolved.length > 0) return 'the independent review still has unresolved findings';
  return null;
}

export function validatedPdfProblem(
  pdf: ValidatedPdfEvidence | undefined,
  revised: RevisedManuscriptEvidence | undefined,
  review: IndependentReviewEvidence | undefined,
): string | null {
  if (!pdf) return 'the validated PDF is missing';
  if (!hasText(pdf.revisionId)) return 'the PDF is not linked to a manuscript revision';
  if (!revised || pdf.revisionId !== revised.manuscriptVersion) return 'the PDF is not linked to the revised manuscript revision';
  if (review && pdf.revisionId !== review.manuscriptVersion) return 'the PDF revision does not match the independent review revision';
  if (!pdf.validated) return 'the PDF has not passed validation after reopen';
  if (!pdf.fontsEmbedded) return 'the PDF does not embed every used font';
  if (!hasText(pdf.hash)) return 'the PDF has no content hash';
  if (!Number.isInteger(pdf.pageCount) || pdf.pageCount < 1) return 'the PDF has no pages';
  return null;
}

/** The first problem with the evidence needed to finish `stage`, or null when it is complete and linked. */
export function editorialEvidenceProblem(stage: EditorialStage, artifacts: BookEditorialArtifacts = {}): string | null {
  const critic = criticReportProblem(artifacts.criticReport);
  if (stage === 'critic') return critic;
  const revised = revisedManuscriptProblem(artifacts.revisedManuscript, artifacts.criticReport);
  if (stage === 'revise') return critic ?? revised;
  const review = independentReviewProblem(artifacts.independentReview, artifacts.revisedManuscript);
  if (stage === 'review') return critic ?? revised ?? review;
  const pdf = validatedPdfProblem(artifacts.validatedPdf, artifacts.revisedManuscript, artifacts.independentReview);
  return critic ?? revised ?? review ?? pdf;
}

/** A start needs the previous editorial stage's evidence; the critic stage produces the first artifact. */
const requiredEvidenceForStart = (stage: BookStage): EditorialStage | null => {
  if (stage === 'revise') return 'critic';
  if (stage === 'review') return 'revise';
  if (stage === 'export') return 'review';
  return null;
};

/** Marks a stage as in progress. Refused while an earlier stage is not done, the stage is already started, or editorial evidence is missing. */
export function startStage(pipelineInput: BookPipeline, stage: BookStage, artifacts: BookEditorialArtifacts = {}): StageMove {
  if (!BOOK_STAGES.includes(stage)) return { ok: false, reason: 'Unknown book stage' };
  const pipeline = normalizePipeline(pipelineInput);
  const why = blocker(pipeline, stage);
  if (why) return { ok: false, reason: why };
  if (pipeline[stage] !== 'todo') return { ok: false, reason: `${stage} is already ${pipeline[stage]}` };
  const required = requiredEvidenceForStart(stage);
  if (required) {
    const problem = editorialEvidenceProblem(required, artifacts);
    if (problem) return { ok: false, reason: `${stage} cannot start until ${problem}` };
  }
  return { ok: true, pipeline: { ...pipeline, [stage]: 'doing' } };
}

/** Marks a stage as done. Only a stage that is in progress can finish, and editorial stages need complete linked evidence. */
export function finishStage(pipelineInput: BookPipeline, stage: BookStage, artifacts: BookEditorialArtifacts = {}): StageMove {
  if (!BOOK_STAGES.includes(stage)) return { ok: false, reason: 'Unknown book stage' };
  const pipeline = normalizePipeline(pipelineInput);
  if (pipeline[stage] !== 'doing') return { ok: false, reason: `${stage} is not in progress` };
  if (isEditorialStage(stage)) {
    const problem = editorialEvidenceProblem(stage, artifacts);
    if (problem) return { ok: false, reason: `${stage} cannot finish: ${problem}` };
  }
  return { ok: true, pipeline: { ...pipeline, [stage]: 'done' } };
}

/** The first stage that is not done yet, or null when the whole book is through. */
export const nextStage = (pipeline: BookPipeline): BookStage | null =>
  BOOK_STAGES.find((s) => normalizePipeline(pipeline)[s] !== 'done') ?? null;

/**
 * The editorial status of a book. Only the full linked chain counts as editorially reviewed;
 * a manual export alone is always labelled as not reviewed.
 */
export function editorialReview(artifacts: BookEditorialArtifacts = {}): {
  reviewed: boolean;
  label: string;
  blockers: string[];
} {
  const blockers = [
    criticReportProblem(artifacts.criticReport),
    revisedManuscriptProblem(artifacts.revisedManuscript, artifacts.criticReport),
    independentReviewProblem(artifacts.independentReview, artifacts.revisedManuscript),
    validatedPdfProblem(artifacts.validatedPdf, artifacts.revisedManuscript, artifacts.independentReview),
  ].filter((problem): problem is string => !!problem);
  const reviewed = blockers.length === 0;
  return { reviewed, label: reviewed ? EDITORIAL_REVIEWED_LABEL : MANUAL_EXPORT_LABEL, blockers };
}

/** True only when the full critic -> revision -> independent review -> validated PDF chain is complete and linked. */
export const isEditoriallyReviewed = (artifacts: BookEditorialArtifacts = {}): boolean => editorialReview(artifacts).reviewed;
