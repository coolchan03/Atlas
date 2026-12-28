/** Audit 35: the real critic, writer, final editor and finalized PDF outputs must form one linked evidence chain. */
import { freezeManuscript } from '../../../src/book/manuscript';
import { runLiteraryCritic } from '../../../src/book/literaryCritic';
import { runFinalEditor, runWriterTurn, useBookTurns } from '../../../src/book/bookTurns';
import { finalizeTypesetBook, type BookFileSystem } from '../../../src/book/bookTypeset';
import { exportFinalBookFormats } from '../../../src/book/bookDelivery';
import {
  buildEditorialArtifacts, evaluateEditorialRelease, recordEditorialRelease,
} from '../../../src/book/editorialRelease';
import {
  BOOK_STAGES, EDITORIAL_REVIEWED_LABEL, MANUAL_EXPORT_LABEL, emptyPipeline, finishStage, nextStage, startStage,
  type BookStage,
} from '../../../src/writing/bookPipeline';
import { useBookPipeline } from '../../../src/writing/bookPipelineStore';
import { testPdfFonts } from '../../helpers/pdfFonts';

class MemFS implements BookFileSystem {
  files = new Map<string, string>();
  tmpDir = '/tmp/books';
  outDir = '/out/books';
  async writeBase64(path: string, base64: string): Promise<void> { this.files.set(path, base64); }
  async readBase64(path: string): Promise<string> {
    const data = this.files.get(path);
    if (data === undefined) throw new Error(`No file at ${path}`);
    return data;
  }
  async move(from: string, to: string): Promise<void> {
    const data = this.files.get(from);
    if (data === undefined) throw new Error(`No file at ${from}`);
    this.files.set(to, data);
    this.files.delete(from);
  }
  async exists(path: string): Promise<boolean> { return this.files.has(path); }
  async unlink(path: string): Promise<void> { this.files.delete(path); }
  async mkdir(_path: string): Promise<void> { /* folders are implicit */ }
}

const BASE_STAGES = BOOK_STAGES.slice(0, 6);

function completeBaseStages(projectId: string): void {
  for (const stage of BASE_STAGES) {
    const started = useBookPipeline.getState().start(projectId, stage);
    if (!started.ok) throw new Error(started.reason);
    const finished = useBookPipeline.getState().finish(projectId, stage);
    if (!finished.ok) throw new Error(finished.reason);
  }
}

async function realChain() {
  const manuscript = freezeManuscript({
    title: 'The Ledger — José',
    chapters: [{
      title: 'The Harbor',
      paragraphs: [
        'Mara kept the ledger with [insert amount] written on the first page.',
        'José counted every coin twice: €400 ± 2% on the final line.',
      ],
    }],
  });
  const critic = await runLiteraryCritic(manuscript, { reader: () => [] });
  expect(critic.status).toBe('complete');
  expect(critic.coverage.complete).toBe(true);
  const finding = critic.findings.find((item) => item.kind === 'placeholder');
  expect(finding).toBeTruthy();

  const writer = await runWriterTurn({
    frozen: manuscript,
    findings: critic.findings,
    writer: () => ({
      edits: [{ findingId: finding!.id, paragraphId: finding!.paragraphId, newText: 'Mara kept the ledger with €400 ± 2% written on the first page.' }],
    }),
  });
  expect(writer.changedParagraphIds).toContain(finding!.paragraphId);
  expect(writer.manuscript.versionId).not.toBe(manuscript.versionId);

  const review = await runFinalEditor({
    original: manuscript,
    originalFindings: critic.findings,
    writerResult: writer,
    writer: () => ({ edits: [] }),
  });
  expect(review.status).toBe('approved');
  expect(review.unresolvedFindingIds).toEqual([]);
  expect(review.checks.every((check) => check.ok)).toBe(true);
  return { manuscript, critic, writer, review };
}

beforeEach(() => {
  useBookPipeline.setState({ pipelines: {}, artifacts: {} });
  useBookTurns.setState({ projects: {} });
});

describe('editorial release evidence chain', () => {
  it('completes critic, revision, independent review and validated PDF stages from real outputs', async () => {
    const { manuscript, critic, writer: writerResult, review } = await realChain();

    const fs = new MemFS();
    const finalize = await finalizeTypesetBook({
      manuscript: writerResult.manuscript,
      brief: { genre: 'fiction', author: 'Zoë Ångström' },
      fs,
      fonts: testPdfFonts,
      requireFontEmbedding: true,
    });
    expect(finalize.ok).toBe(true);
    expect(finalize.reopened).toMatchObject({ valid: true, hashMatches: true, textMatches: true });
    expect(finalize.validation?.fontsEmbedded).toBe(true);
    expect(finalize.validation?.fullText).toContain('€400 ± 2%');

    const artifacts = buildEditorialArtifacts({
      critic, writer: writerResult, review, manuscriptVersion: writerResult.manuscript.versionId, finalize,
    });
    expect(artifacts.criticReport).toMatchObject({ complete: true, manuscriptVersion: manuscript.versionId, findings: critic.findings.length });
    expect(artifacts.revisedManuscript).toMatchObject({
      previousVersionId: manuscript.versionId, manuscriptVersion: writerResult.manuscript.versionId,
      receivedCriticReportId: artifacts.criticReport?.id,
    });
    expect(artifacts.independentReview).toMatchObject({
      approved: true, independent: true, manuscriptVersion: writerResult.manuscript.versionId, unresolved: [],
    });
    expect(artifacts.validatedPdf).toMatchObject({
      validated: true, fontsEmbedded: true, revisionId: writerResult.manuscript.versionId, hash: finalize.hash,
    });

    const release = evaluateEditorialRelease(artifacts);
    expect(release).toEqual({ ok: true, label: EDITORIAL_REVIEWED_LABEL, blockers: [] });

    let pipeline = emptyPipeline();
    for (const stage of BOOK_STAGES) {
      const started = startStage(pipeline, stage, artifacts);
      expect(started.ok).toBe(true);
      if (!started.ok) throw new Error(started.reason);
      const finished = finishStage(started.pipeline, stage, artifacts);
      expect(finished.ok).toBe(true);
      if (!finished.ok) throw new Error(finished.reason);
      pipeline = finished.pipeline;
    }
    expect(nextStage(pipeline)).toBeNull();

    // Any missing or mismatched link refuses the release.
    const wrongRevision = buildEditorialArtifacts({
      critic, writer: writerResult, review, manuscriptVersion: 'ms-other', finalize,
    });
    expect(evaluateEditorialRelease(wrongRevision).ok).toBe(false);
    expect(evaluateEditorialRelease({ ...artifacts, independentReview: undefined }).ok).toBe(false);
    expect(evaluateEditorialRelease({ ...artifacts, criticReport: { ...artifacts.criticReport!, complete: false } }).ok).toBe(false);
    expect(evaluateEditorialRelease({ ...artifacts, validatedPdf: { ...artifacts.validatedPdf!, validated: false } }).ok).toBe(false);
  });

  it('records validated PDF evidence from exportFinalBookFormats and advances the editorial stages', async () => {
    const { critic, writer: writerResult, review } = await realChain();
    const projectId = 'project-release';
    completeBaseStages(projectId);
    useBookTurns.getState().save(projectId, { criticState: critic, writerState: writerResult, editorReport: review });

    const fs = new MemFS();
    const exported = await exportFinalBookFormats({
      manuscript: writerResult.manuscript,
      brief: { genre: 'fiction', author: 'Zoë Ångström' },
      fs,
      fonts: testPdfFonts,
      requireFontEmbedding: true,
      projectId,
    });

    expect(exported.allOk).toBe(true);
    expect(exported.editorial).toEqual({ ok: true, label: EDITORIAL_REVIEWED_LABEL, blockers: [] });
    const stored = useBookPipeline.getState().artifacts[projectId];
    expect(stored.criticReport?.id).toBe(`critic-${critic.manuscriptVersion}`);
    expect(stored.independentReview?.approved).toBe(true);
    expect(stored.validatedPdf).toMatchObject({
      revisionId: writerResult.manuscript.versionId, validated: true, fontsEmbedded: true, hash: exported.pdf.hash,
    });
    const pipeline = useBookPipeline.getState().pipelines[projectId];
    expect(BASE_STAGES.concat(['critic', 'revise', 'review', 'export'] as BookStage[]).every((stage) => pipeline[stage] === 'done')).toBe(true);
    expect(nextStage(pipeline)).toBeNull();
  });

  it('keeps an incomplete chain blocked and does not advance editorial stages', async () => {
    const { critic, writer: writerResult, review } = await realChain();
    const projectId = 'project-incomplete';
    completeBaseStages(projectId);
    useBookTurns.getState().save(projectId, { criticState: critic });

    const exported = await exportFinalBookFormats({
      manuscript: writerResult.manuscript,
      brief: { genre: 'fiction' },
      fs: new MemFS(),
      fonts: testPdfFonts,
      projectId,
    });

    expect(exported.editorial.ok).toBe(false);
    expect(exported.editorial.label).toBe(MANUAL_EXPORT_LABEL);
    expect(exported.editorial.blockers.join(' ')).toMatch(/revised manuscript is missing/);
    expect(exported.editorial.blockers.join(' ')).toMatch(/independent review is missing/);
    const pipeline = useBookPipeline.getState().pipelines[projectId];
    expect(pipeline.critic).toBe('todo');
    expect(pipeline.revise).toBe('todo');
    expect(pipeline.review).toBe('todo');
    expect(pipeline.export).toBe('todo');

    // A failed validation also stays blocked and leaves the stages untouched.
    const failedId = 'project-failed-pdf';
    completeBaseStages(failedId);
    const failedPdf = recordEditorialRelease(failedId, {
      critic, writer: writerResult, review,
      manuscriptVersion: writerResult.manuscript.versionId,
      finalize: { ok: false, stage: 'validate-temp', tempDeleted: true, warnings: [] },
    });
    expect(failedPdf.ok).toBe(false);
    expect(failedPdf.label).toBe(MANUAL_EXPORT_LABEL);
    expect(failedPdf.blockers.join(' ')).toMatch(/PDF has not passed validation after reopen/);
    const failedPipeline = useBookPipeline.getState().pipelines[failedId];
    expect(failedPipeline.critic).toBe('todo');
    expect(failedPipeline.export).toBe('todo');
  });
});
