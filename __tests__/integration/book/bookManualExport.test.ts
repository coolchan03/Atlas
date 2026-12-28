/**
 * Audit 35: a manual book export keeps Unicode in the real PDF but is labelled as not editorially reviewed.
 * The PDF writer and the book compiler are real; the project store, document reader and save picker are mocked.
 */
let mockProjects: any[] = [];
let mockDocs: Array<{ id: number; name: string }> = [];
let mockTexts: Record<number, string> = {};

jest.mock('../../../src/stores/projectStore', () => ({
  useProjectStore: { getState: () => ({ projects: mockProjects }) },
}));
jest.mock('../../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: jest.fn(async () => mockDocs),
    readDocumentText: jest.fn(async (_id: string, docId: number) => mockTexts[docId] ?? ''),
  },
}));
jest.mock('../../../src/study/exportFiles', () => ({
  safeFileName: (title: string, ext: string) => `${title.replace(/[^A-Za-z0-9 _-]+/g, ' ').trim() || 'Book'}.${ext}`,
  saveMarkdown: jest.fn(async (name: string) => name),
  saveText: jest.fn(async (name: string) => name),
  saveExistingFile: jest.fn(async (_temp: string, name: string) => name),
}));
jest.mock('../../../src/services/docxExport', () => ({
  docxName: (title: string) => `${title}.docx`,
  writeDocx: jest.fn(async () => '/cache/book.docx'),
}));

import RNFS from 'react-native-fs';
import { exportProjectBookWithStatus, MANUAL_EXPORT_NOTICE } from '../../../src/writing/bookExportActions';
import {
  BOOK_STAGES, EDITORIAL_REVIEWED_LABEL, MANUAL_EXPORT_LABEL, editorialReview, emptyPipeline, finishStage, startStage,
} from '../../../src/writing/bookPipeline';
import { useBookPipeline } from '../../../src/writing/bookPipelineStore';
import { validateEmbeddedPdf } from '../../../src/services/pdf/pdfValidation';

const PUBLISHED = [
  '# The Ledger',
  '',
  'José recorded €400 ± 2% in the ledger.',
  '',
  '## Final section',
  '',
  'The last line stays on the last page — €400 ± 2%.',
].join('\n');

const base64ToBytes = (base64: string): Uint8Array => new Uint8Array(Buffer.from(base64, 'base64'));

describe('manual book export is not an editorial review', () => {
  let saved = '';
  beforeEach(() => {
    jest.clearAllMocks();
    useBookPipeline.setState({ pipelines: {}, artifacts: {} });
    mockProjects = [{ id: 'story', name: 'The Ledger', description: 'A ledger story.', kind: 'writing' }];
    mockDocs = [{ id: 1, name: 'Book - Published.md' }];
    mockTexts = { 1: PUBLISHED };
    saved = '';
    const write = RNFS.writeFile as unknown as jest.Mock;
    const move = RNFS.moveFile as unknown as jest.Mock;
    const exists = RNFS.exists as unknown as jest.Mock;
    const unlink = RNFS.unlink as unknown as jest.Mock;
    write.mockImplementation(async (_path: string, data: string) => { saved = data; });
    move.mockResolvedValue(undefined);
    exists.mockResolvedValue(false);
    unlink.mockResolvedValue(undefined);
  });

  it('labels a manual PDF export as not editorially reviewed while keeping Unicode in the file', async () => {
    const record = await exportProjectBookWithStatus('story', 'pdf');
    expect(record).toEqual({
      fileName: 'The Ledger.pdf',
      mode: 'manual-export',
      editorialReview: 'not-reviewed',
      label: MANUAL_EXPORT_LABEL,
      notice: MANUAL_EXPORT_NOTICE,
      projectRelease: { ok: false, label: MANUAL_EXPORT_LABEL, blockers: expect.any(Array) },
    });
    expect(record.projectRelease.blockers).toHaveLength(4);
    expect(record.label).toMatch(/not editorially reviewed/i);
    expect(record.notice).toMatch(/does not complete the critic report, revised manuscript, independent review or validated PDF stages/);
    expect(saved).toBeTruthy();

    const check = await validateEmbeddedPdf({
      bytes: base64ToBytes(saved),
      expectedBlocks: ['The Ledger', 'José recorded €400 ± 2% in the ledger.', 'The last line stays on the last page — €400 ± 2%.'],
    });
    expect(check.ok).toBe(true);
    expect(check.fontsEmbedded).toBe(true);
    expect(check.fullText).toContain('José recorded €400 ± 2% in the ledger.');
    expect(check.fullText).not.toContain('Jose recorded 400 2%');
    expect(check.pageTexts[check.pageTexts.length - 1]).toContain('The last line stays on the last page — €400 ± 2%.');
  });

  it('keeps a manual export unreviewed even when the stored project release is reviewed', async () => {
    useBookPipeline.setState({
      pipelines: {},
      artifacts: {
        story: {
          criticReport: { id: 'critic-ms-1', manuscriptVersion: 'ms-1', report: 'Complete critic report.', complete: true, findings: 0, coveragePercent: 100 },
          revisedManuscript: { manuscriptVersion: 'ms-2', previousVersionId: 'ms-1', changedParagraphIds: ['p1'], receivedCriticReportId: 'critic-ms-1' },
          independentReview: { reportId: 'review-ms-2', manuscriptVersion: 'ms-2', reviewer: 'final-editor', independent: true, approved: true, unresolved: [], report: 'Approved.' },
          validatedPdf: { revisionId: 'ms-2', hash: 'hash-1', pageCount: 12, validated: true, fontsEmbedded: true },
        },
      },
    });
    const record = await exportProjectBookWithStatus('story', 'md');
    expect(record.mode).toBe('manual-export');
    expect(record.editorialReview).toBe('not-reviewed');
    expect(record.label).toBe(MANUAL_EXPORT_LABEL);
    expect(record.projectRelease).toEqual({ ok: true, label: EDITORIAL_REVIEWED_LABEL, blockers: [] });
  });

  it('manual export alone leaves the editorial release gate closed', () => {
    expect(editorialReview({}).reviewed).toBe(false);
    expect(editorialReview({}).label).toBe(MANUAL_EXPORT_LABEL);
    let pipeline = emptyPipeline();
    for (const stage of BOOK_STAGES.slice(0, 6)) {
      const started = startStage(pipeline, stage);
      if (!started.ok) throw new Error(started.reason);
      const finished = finishStage(started.pipeline, stage);
      if (!finished.ok) throw new Error(finished.reason);
      pipeline = finished.pipeline;
    }
    // The export stage cannot even start without the critic, revision and review evidence.
    expect(startStage(pipeline, 'critic').ok).toBe(true);
    const criticDoing = startStage(pipeline, 'critic');
    if (!criticDoing.ok) throw new Error(criticDoing.reason);
    expect(finishStage(criticDoing.pipeline, 'critic', {
      criticReport: { id: 'manual', manuscriptVersion: 'manual', report: 'Manual export only.', complete: false, findings: 0 },
    }).ok).toBe(false);
  });
});
