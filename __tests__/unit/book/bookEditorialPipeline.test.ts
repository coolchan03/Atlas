/** Audit 35: editorial stages after timeline require a real, linked evidence chain and refuse gaps. */
import {
  BOOK_STAGES, EDITORIAL_REVIEWED_LABEL, EDITORIAL_STAGES, MANUAL_EXPORT_LABEL,
  editorialReview, emptyPipeline, finishStage, isEditoriallyReviewed, nextStage, normalizePipeline,
  startStage, type BookEditorialArtifacts, type BookPipeline, type BookStage, type StageMove,
} from '../../../src/writing/bookPipeline';
import { useBookPipeline } from '../../../src/writing/bookPipelineStore';

const after = (move: StageMove): BookPipeline => {
  if (!move.ok) throw new Error(move.reason);
  return move.pipeline;
};

const BASE_STAGES = ['outline', 'briefs', 'drafts', 'continuity', 'revision', 'timeline'] as const;

function readyForEditorial(): BookPipeline {
  let pipeline = emptyPipeline();
  for (const stage of BASE_STAGES) {
    pipeline = after(finishStage(after(startStage(pipeline, stage)), stage));
  }
  return pipeline;
}

function validArtifacts(): BookEditorialArtifacts {
  return {
    criticReport: { id: 'critic-ms-1', manuscriptVersion: 'ms-1', report: 'Critic report: 1 finding on ch1-p1.', complete: true, findings: 1, coveragePercent: 100 },
    revisedManuscript: { manuscriptVersion: 'ms-2', previousVersionId: 'ms-1', changedParagraphIds: ['ch1-p1'], receivedCriticReportId: 'critic-ms-1' },
    independentReview: { reportId: 'review-ms-2', manuscriptVersion: 'ms-2', reviewer: 'final-editor', independent: true, approved: true, unresolved: [], report: 'Approved after 0 correction cycles.' },
    validatedPdf: { revisionId: 'ms-2', hash: 'a'.repeat(64), pageCount: 24, validated: true, fontsEmbedded: true },
  };
}

describe('book pipeline editorial stages', () => {
  it('adds critic, revise, review and export stages after timeline and fills old saved pipelines', () => {
    expect(BOOK_STAGES.slice(-4)).toEqual(['critic', 'revise', 'review', 'export']);
    expect(EDITORIAL_STAGES).toEqual(['critic', 'revise', 'review', 'export']);
    const old = normalizePipeline({ outline: 'done', briefs: 'done', drafts: 'done', continuity: 'done', revision: 'done', timeline: 'done' } as Partial<BookPipeline>);
    expect(old.critic).toBe('todo');
    expect(old.export).toBe('todo');
    expect(nextStage(old)).toBe('critic');
  });

  it('refuses to skip editorial stages or finish one without its evidence', () => {
    const ready = readyForEditorial();
    expect(startStage(emptyPipeline(), 'critic').ok).toBe(false);
    if (!startStage(emptyPipeline(), 'critic').ok) expect(startStage(emptyPipeline(), 'critic')).toMatchObject({ reason: 'critic cannot start until outline is done' });

    const criticDoing = after(startStage(ready, 'critic'));
    const emptyCritic = finishStage(criticDoing, 'critic');
    expect(emptyCritic).toEqual({ ok: false, reason: 'critic cannot finish: the critic report is missing' });
    // Cannot jump to revise while critic is still running, even with valid evidence.
    const skip = startStage(criticDoing, 'revise', validArtifacts());
    expect(skip.ok).toBe(false);
    if (!skip.ok) expect(skip.reason).toBe('revise cannot start until critic is done');

    const artifacts = validArtifacts();
    const criticDone = after(finishStage(criticDoing, 'critic', artifacts));
    expect(startStage(criticDone, 'revise', { criticReport: artifacts.criticReport }).ok).toBe(true);
    const withoutCritic = startStage(criticDone, 'revise', { criticReport: artifacts.criticReport });
    expect(withoutCritic.ok).toBe(true);
    // export cannot start before review is done.
    const exportTooSoon = startStage(criticDone, 'export', artifacts);
    expect(exportTooSoon.ok).toBe(false);
  });

  it('requires a complete critic report linked to the manuscript version', () => {
    const ready = readyForEditorial();
    const doing = after(startStage(ready, 'critic'));
    const valid = validArtifacts().criticReport!;
    for (const bad of [
      { ...valid, report: '   ' },
      { ...valid, complete: false },
      { ...valid, manuscriptVersion: '' },
      { ...valid, coveragePercent: 60 },
      { ...valid, findings: -1 },
    ]) {
      const move = finishStage(doing, 'critic', { criticReport: bad });
      expect(move.ok).toBe(false);
    }
    // A completed report that read everything and found no issues is a real report.
    const zeroFindings = finishStage(doing, 'critic', { criticReport: { ...valid, findings: 0, report: 'Every chunk was read; no findings.' } });
    expect(zeroFindings.ok).toBe(true);
  });

  it('requires a revised manuscript made from the critic report version', () => {
    const ready = readyForEditorial();
    const artifacts = validArtifacts();
    const criticDone = after(finishStage(after(startStage(ready, 'critic')), 'critic', artifacts));
    const reviseDoing = after(startStage(criticDone, 'revise', artifacts));
    const valid = artifacts.revisedManuscript!;
    for (const bad of [
      { ...valid, manuscriptVersion: '' },
      { ...valid, receivedCriticReportId: 'critic-other' },
      { ...valid, previousVersionId: 'ms-other' },
      { ...valid, changedParagraphIds: [] },
    ]) {
      expect(finishStage(reviseDoing, 'revise', { ...artifacts, revisedManuscript: bad }).ok).toBe(false);
    }
    // Starting revise refuses an incomplete critic report.
    expect(startStage(criticDone, 'revise', { ...artifacts, criticReport: { ...artifacts.criticReport!, complete: false } }).ok).toBe(false);
    expect(finishStage(reviseDoing, 'revise', artifacts).ok).toBe(true);
  });

  it('requires an approved independent review of the revised manuscript', () => {
    const ready = readyForEditorial();
    const artifacts = validArtifacts();
    let pipeline = after(finishStage(after(startStage(ready, 'critic')), 'critic', artifacts));
    pipeline = after(finishStage(after(startStage(pipeline, 'revise', artifacts)), 'revise', artifacts));
    const reviewDoing = after(startStage(pipeline, 'review', artifacts));
    const valid = artifacts.independentReview!;
    for (const bad of [
      { ...valid, report: '' },
      { ...valid, reviewer: 'writer', independent: true },
      { ...valid, independent: false },
      { ...valid, manuscriptVersion: 'ms-other' },
      { ...valid, approved: false },
      { ...valid, unresolved: ['CRIT-0001'] },
    ]) {
      expect(finishStage(reviewDoing, 'review', { ...artifacts, independentReview: bad }).ok).toBe(false);
    }
    // Starting the review refuses when the revised manuscript is not linked to the critic report.
    expect(startStage(pipeline, 'review', { ...artifacts, revisedManuscript: { ...artifacts.revisedManuscript!, previousVersionId: 'ms-other' } }).ok).toBe(false);
    expect(finishStage(reviewDoing, 'review', artifacts).ok).toBe(true);
  });

  it('requires a validated, font-embedded PDF linked to the revised revision to finish export', () => {
    const ready = readyForEditorial();
    const artifacts = validArtifacts();
    let pipeline = after(finishStage(after(startStage(ready, 'critic')), 'critic', artifacts));
    pipeline = after(finishStage(after(startStage(pipeline, 'revise', artifacts)), 'revise', artifacts));
    pipeline = after(finishStage(after(startStage(pipeline, 'review', artifacts)), 'review', artifacts));
    const exportDoing = after(startStage(pipeline, 'export', artifacts));
    const valid = artifacts.validatedPdf!;
    for (const bad of [
      { ...valid, revisionId: 'ms-1' },
      { ...valid, validated: false },
      { ...valid, fontsEmbedded: false },
      { ...valid, hash: '' },
      { ...valid, pageCount: 0 },
    ]) {
      expect(finishStage(exportDoing, 'export', { ...artifacts, validatedPdf: bad }).ok).toBe(false);
    }
    expect(startStage(pipeline, 'export', { ...artifacts, independentReview: { ...artifacts.independentReview!, approved: false } }).ok).toBe(false);
    const done = after(finishStage(exportDoing, 'export', artifacts));
    expect(nextStage(done)).toBeNull();
  });

  it('labels only the full linked chain as editorially reviewed; anything else is a manual export', () => {
    const artifacts = validArtifacts();
    const complete = editorialReview(artifacts);
    expect(complete).toEqual({ reviewed: true, label: EDITORIAL_REVIEWED_LABEL, blockers: [] });
    expect(isEditoriallyReviewed(artifacts)).toBe(true);

    expect(editorialReview({})).toMatchObject({ reviewed: false, label: MANUAL_EXPORT_LABEL });
    expect(editorialReview({}).blockers).toHaveLength(4);
    expect(isEditoriallyReviewed({ validatedPdf: artifacts.validatedPdf })).toBe(false);
    for (const key of ['criticReport', 'revisedManuscript', 'independentReview', 'validatedPdf'] as const) {
      const partial = { ...artifacts, [key]: undefined };
      expect(editorialReview(partial).reviewed).toBe(false);
      expect(editorialReview(partial).label).toBe(MANUAL_EXPORT_LABEL);
    }
    // A mismatch anywhere in the chain is not reviewed.
    const mismatched = { ...artifacts, validatedPdf: { ...artifacts.validatedPdf!, revisionId: 'ms-1' } };
    expect(editorialReview(mismatched).reviewed).toBe(false);
    expect(editorialReview(mismatched).blockers.join(' ')).toMatch(/PDF is not linked to the revised manuscript revision/);
  });

  it('stores evidence per project and refuses an editorial finish without it', () => {
    useBookPipeline.setState({ pipelines: {}, artifacts: {} });
    const store = () => useBookPipeline.getState();
    for (const stage of BASE_STAGES as readonly BookStage[]) {
      expect(store().start('p1', stage).ok).toBe(true);
      expect(store().finish('p1', stage).ok).toBe(true);
    }
    expect(store().start('p1', 'critic').ok).toBe(true);
    const refused = store().finish('p1', 'critic');
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.reason).toMatch(/critic report is missing/);
    const artifacts = validArtifacts();
    expect(store().finish('p1', 'critic', { criticReport: artifacts.criticReport }).ok).toBe(true);
    expect(store().artifacts.p1.criticReport?.id).toBe('critic-ms-1');
    expect(store().start('p1', 'revise', { revisedManuscript: artifacts.revisedManuscript }).ok).toBe(true);
    expect(store().artifacts.p1.revisedManuscript?.manuscriptVersion).toBe('ms-2');
  });
});
