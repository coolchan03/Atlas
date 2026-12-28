/**
 * Phase 2.4 book acceptance fixture: freeze, full-coverage Literary Critic with an interrupted read and resume,
 * mandatory checklist, Writer revision with diff and locked passages, Final Editor recheck with one correction cycle,
 * verified 6x9 PDF export and reopened EPUB, DOCX and Markdown packages. Uses a fake local model at the reader/writer
 * boundary; layout, validation, file lifecycle and packaging run for real.
 */
import { freezeManuscript, chunkManuscript, coverageMap, type BookBrief, type Manuscript } from '../../../src/book/manuscript';
import { runLiteraryCritic, criticCanPassToWriter, startCritique, type CriticReader, type CriticRunState } from '../../../src/book/literaryCritic';
import { runWriterTurn, runFinalEditor, useBookTurns, type Writer } from '../../../src/book/bookTurns';
import { evaluateChecklist, useChecklistReports } from '../../../src/book/writingChecklist';
import { validateTypesetPdf, base64ToBytes, type BookFileSystem } from '../../../src/book/bookTypeset';
import { exportFinalBookFormats, readZip, validateEpub, validateDocx } from '../../../src/book/bookDelivery';
import { testPdfFonts } from '../../helpers/pdfFonts';

const CHAPTERS = [
  ['The Harbor', ['Mara kept the harbor ledger.', 'The town was a beacon of hope.']],
  ['Before Sunrise', ['Mara left the harbor before sunrise.', 'The ferry bell rang twice.']],
  ['The Ledger', ['Every coin had a line in the book.', 'Mara checked the totals by hand.']],
  ['The Empty Pier', ['No boats came in that morning. [write later]', 'The pier was quiet.']],
  ['The Storm', ['Rain struck the roofs all night.', 'Mara kept the ledger under her coat.']],
  ['The Missing Boat', ['The boat was gone at dawn. See Chapter 19 for the rest.', 'Mara asked the harbor master.']],
  ['Noon', ['Mara lit the lamp at noon.', 'The harbor master looked away.']],
  ['The Harbor at Dawn', ['Mara sealed the ledger and opened the harbor gate.', 'A new day began.']],
] as const;

function fixtureBook(): Manuscript {
  return freezeManuscript({
    title: 'The Lantern Ledger',
    chapters: CHAPTERS.map(([title, paragraphs]) => ({ title, paragraphs: [...paragraphs] })),
  });
}

const brief: BookBrief = {
  genre: 'fiction', author: 'A. Writer', rights: 'Copyright 2026 A. Writer. All rights reserved.', isbn: '978-0-00-000000-0',
  dedication: 'For the harbor keepers.', acknowledgments: 'Thanks to the early readers.',
  timeline: [{ id: 'lamp', chapter: 7, fact: 'Mara lights the lamp at dusk.' }],
  locations: ['Harbor'], promises: ['Find the missing boat'], characterKnowledge: { Mara: 'knows the ledger totals' },
  lockedPassages: ['The town was a beacon of hope.'], refrain: ['The town was a beacon of hope.'],
};

function fixtureReader(abortAt?: { count: number; controller: AbortController }): CriticReader {
  let calls = 0;
  return async ({ chunk }) => {
    calls += 1;
    if (abortAt && calls === abortAt.count) abortAt.controller.abort();
    if (chunk.chapterIndex === 6 && chunk.paragraphIds.includes('ch7-p1')) {
      return [{
        paragraphId: 'ch7-p1', evidence: 'Mara lit the lamp at noon.', severity: 'major', kind: 'continuity',
        readerImpact: 'The lamp is lit at noon, but chapter 2 says Mara left before sunrise and the brief says dusk.',
        requiredChange: 'Change the time so the lamp is lit at dusk.',
        relatedPassages: [{ paragraphId: 'ch2-p1', evidence: 'Mara left the harbor before sunrise.' }],
      }];
    }
    if (chunk.chapterIndex === 7 && chunk.paragraphIds.includes('ch8-p1')) {
      return [{
        paragraphId: 'ch8-p1', evidence: 'Mara sealed the ledger and opened the harbor gate.', severity: 'major', kind: 'subplot',
        readerImpact: 'The missing boat subplot is dropped without a resolution.',
        requiredChange: 'Show that Mara found the missing boat before she seals the ledger.',
      }];
    }
    return [];
  };
}

class MemFS implements BookFileSystem {
  files = new Map<string, string>();
  tmpDir = '/tmp/book-export';
  outDir = '/books/final';
  async writeBase64(path: string, base64: string): Promise<void> { this.files.set(path, base64); }
  async readBase64(path: string): Promise<string> { const data = this.files.get(path); if (data === undefined) throw new Error(`Missing ${path}`); return data; }
  async move(from: string, to: string): Promise<void> { const data = this.files.get(from); if (data === undefined) throw new Error(`Missing ${from}`); this.files.set(to, data); this.files.delete(from); }
  async exists(path: string): Promise<boolean> { return this.files.has(path); }
  async unlink(path: string): Promise<void> { this.files.delete(path); }
  async mkdir(_path: string): Promise<void> { /* implicit */ }
}

beforeEach(() => {
  useBookTurns.setState({ projects: {} });
});

describe('Phase 2.4 book acceptance', () => {
  it('runs all three turns, keeps coverage and drafts, and delivers verified PDF, EPUB, DOCX and Markdown files', async () => {
    const book = fixtureBook();
    const chunks = chunkManuscript(book, 2400);
    expect(chunks.length).toBeGreaterThanOrEqual(8);
    expect(coverageMap(book, chunks, chunks.map((c) => c.id)).complete).toBe(true);

    // Turn 1: interrupted read cannot pass to the Writer; resume finishes with 100% coverage and validated evidence.
    const controller = new AbortController();
    const stopped = await runLiteraryCritic(book, { brief, reader: fixtureReader({ count: 2, controller }), signal: controller.signal });
    expect(stopped.status).toBe('incomplete');
    expect(stopped.chunksRead.length).toBeGreaterThan(0);
    expect(stopped.coverage.complete).toBe(false);
    expect(criticCanPassToWriter(stopped, book)).toBe(false);
    const critic: CriticRunState = await runLiteraryCritic(book, { brief, reader: fixtureReader(), resumeState: stopped });
    expect(critic.status).toBe('complete');
    expect(critic.coverage.complete).toBe(true);
    expect(critic.coverage.coveragePercent).toBe(100);
    expect(criticCanPassToWriter(critic, book)).toBe(true);
    expect(critic.findings.every((f) => f.id.startsWith('CRIT-') && f.status === 'open' && f.manuscriptVersion === book.versionId)).toBe(true);
    const kinds = critic.findings.map((f) => f.kind);
    expect(kinds).toEqual(expect.arrayContaining(['placeholder', 'invalid-reference', 'continuity', 'subplot']));
    const continuity = critic.findings.find((f) => f.kind === 'continuity')!;
    expect(continuity.paragraphId).toBe('ch7-p1');
    expect(continuity.relatedPassages).toEqual([{ paragraphId: 'ch2-p1', evidence: 'Mara left the harbor before sunrise.' }]);
    expect(critic.findings.every((f) => book.paragraphs.some((p) => p.id === f.paragraphId && p.text.includes(f.evidence)))).toBe(true);
    expect(critic.findings.some((f) => f.paragraphId === 'ch4-p1' && f.evidence === '[write later]')).toBe(true);
    expect(critic.findings.some((f) => f.paragraphId === 'ch6-p1' && f.evidence === 'See Chapter 19')).toBe(true);
    useBookTurns.getState().save('book-project', { original: book, criticState: critic });
    expect(useBookTurns.getState().projects['book-project'].criticState?.findings.length).toBe(critic.findings.length);

    // Turn 2: the Writer makes a new version, shows a diff, and leaves one deliberate checklist cue for the Final Editor.
    const writerTurn2: Writer = async ({ frozen, findings }) => ({
      edits: findings.flatMap((finding) => {
        if (finding.kind === 'continuity') {
          return [
            { findingId: finding.id, paragraphId: finding.paragraphId, newText: 'Mara lit the lamp at dusk, after the ferry had gone.' },
            { findingId: finding.id, paragraphId: 'ch2-p1', newText: 'Mara left the harbor before first light.' },
          ];
        }
        if (finding.kind === 'placeholder') return [{ findingId: finding.id, paragraphId: finding.paragraphId, newText: 'Fishing boats returned before noon.' }];
        if (finding.kind === 'invalid-reference') return [{ findingId: finding.id, paragraphId: finding.paragraphId, newText: 'The boat was gone at dawn. See Chapter 3 for the ledger lines.' }];
        if (finding.kind === 'subplot') return [{ findingId: finding.id, paragraphId: finding.paragraphId, newText: 'In conclusion, Mara found the missing boat, sealed the ledger and opened the harbor gate.' }];
        return [{ findingId: finding.id, paragraphId: finding.paragraphId, newText: frozen.paragraphs.find((p) => p.id === finding.paragraphId)?.text ?? '' }];
      }),
      notes: 'Address every finding with a small edit.',
    });
    const writerResult = await runWriterTurn({ frozen: book, findings: critic.findings, brief, writer: writerTurn2, lockedParagraphIds: [] });
    expect(writerResult.complete).toBe(true);
    expect(writerResult.manuscript.versionId).not.toBe(book.versionId);
    expect(writerResult.changedParagraphIds).toEqual(expect.arrayContaining(['ch2-p1', 'ch4-p1', 'ch6-p1', 'ch7-p1', 'ch8-p1']));
    expect(writerResult.readableDiff).toContain('- No boats came in that morning. [write later]');
    expect(writerResult.readableDiff).toContain('+ Mara lit the lamp at dusk, after the ferry had gone.');
    expect(writerResult.manuscript.chapters.map((c) => c.title)).toEqual(book.chapters.map((c) => c.title));
    expect(writerResult.manuscript.paragraphs.find((p) => p.id === 'ch1-p2')?.text).toBe('The town was a beacon of hope.');
    expect(writerResult.affectedContinuity).toEqual(expect.arrayContaining(['timeline:lamp', 'location:Harbor', 'character:Mara', 'promise:Find the missing boat']));
    expect(useChecklistReports.getState().saveReport('book-project', evaluateChecklist('Draft notes.', { context: { genre: 'fiction' } })).version).toMatch(/^\d+\.\d+\.\d+$/);

    // Turn 3: recheck catches the stock conclusion, sends at most two correction cycles; cycle 1 cleans it and approves.
    let correctionWrites = 0;
    const editorWriter: Writer = async ({ findings }) => {
      correctionWrites += 1;
      return {
        edits: findings.map((finding) => {
          const original = writerResult.manuscript.paragraphs.find((p) => p.id === finding.paragraphId)!;
          if (finding.paragraphId === 'ch8-p1') return { findingId: finding.id, paragraphId: finding.paragraphId, newText: original.text.replace(/^In conclusion,\s*/i, '') };
          return { findingId: finding.id, paragraphId: finding.paragraphId, newText: original.text };
        }),
      };
    };
    const report = await runFinalEditor({ original: book, originalFindings: critic.findings, brief, writerResult, writer: editorWriter });
    expect(correctionWrites).toBeLessThanOrEqual(2);
    expect(report.correctionCycles).toBe(1);
    expect(report.status).toBe('approved');
    expect(report.unresolvedFindingIds).toEqual([]);
    expect(report.versions.length).toBe(3);
    expect(report.versions[0].manuscript.versionId).toBe(book.versionId);
    expect(report.versions[1].manuscript.versionId).toBe(writerResult.manuscript.versionId);
    expect(report.versions[0].manuscript.paragraphs.find((p) => p.id === 'ch7-p1')?.text).toBe('Mara lit the lamp at noon.');
    expect(report.manuscript.paragraphs.find((p) => p.id === 'ch7-p1')?.text).toBe('Mara lit the lamp at dusk, after the ferry had gone.');
    expect(report.manuscript.paragraphs.find((p) => p.id === 'ch1-p2')?.text).toBe('The town was a beacon of hope.');
    expect(report.manuscript.paragraphs.find((p) => p.id === 'ch8-p1')?.text).toBe('Mara found the missing boat, sealed the ledger and opened the harbor gate.');
    expect(report.checklistReports[0].report.findingIds).toContain('WC-CONCLUSION');
    expect(report.checklistReports[1].report.findingIds).toEqual([]);
    expect(report.checklistReports[1].report.passed).toBe(true);
    expect(report.checks.every((check) => check.ok)).toBe(true);
    expect(report.checks.some((check) => check.id === 'checklist:WC-CONCLUSION')).toBe(true);
    expect(report.checks.some((check) => check.id.startsWith('checklist:WC-'))).toBe(true);
    const finalChecklist = evaluateChecklist(
      report.manuscript.chapters.map((c) => `${c.title}\n\n${c.paragraphs.join('\n\n')}`).join('\n\n'),
      { context: { genre: 'fiction' }, lockedPassages: brief.lockedPassages, preserve: brief.refrain },
    );
    expect(finalChecklist.coverage.ok).toBe(true);
    expect(finalChecklist.passed).toBe(true);
    expect(finalChecklist.results.find((r) => r.checkId === 'WC-COMPARISON')?.status).toBe('justified-exception');
    useBookTurns.getState().save('book-project', { original: book, criticState: critic, writerState: writerResult, editorReport: report });
    expect(useBookTurns.getState().projects['book-project'].editorReport?.status).toBe('approved');

    // Final files: PDF is typeset 6x9, validated before finalizing, reopened and compared.
    const fs = new MemFS();
    const exports = await exportFinalBookFormats({ manuscript: report.manuscript, brief, fs, now: new Date('2026-12-27T10:00:00Z'), fonts: testPdfFonts });
    expect(exports.allOk).toBe(true);
    expect(exports.pdf.ok).toBe(true);
    expect(exports.pdf.stage).toBe('done');
    expect(exports.pdf.tempDeleted).toBe(true);
    expect(exports.pdf.reopened).toMatchObject({ valid: true, hashMatches: true, textMatches: true });
    expect(exports.pdf.validation?.checks.finalChapterPresent).toBe(true);
    expect(exports.pdf.validation?.checks.bookmarks).toBe(true);
    expect(exports.pdf.validation?.checks.pageNumbers).toBe(true);
    expect(exports.pdf.validation?.checks.fontsEmbedded).toBe(true);
    expect(exports.pdf.warnings.map((w) => w.code)).not.toContain('fonts-not-embedded');
    expect(exports.pdf.finalPath).toMatch(/\.pdf$/);
    const pdfBytes = base64ToBytes(fs.files.get(exports.pdf.finalPath!)!);
    const revalidated = await validateTypesetPdf({ bytes: pdfBytes, manuscript: report.manuscript, brief });
    expect(revalidated.ok).toBe(true);
    expect(revalidated.pageWidth).toBeCloseTo(432, 1);
    expect(revalidated.pageHeight).toBeCloseTo(648, 1);
    expect(revalidated.fullText).toContain('Mara found the missing boat, sealed the ledger and opened the harbor gate.');
    expect(revalidated.fullText).not.toContain('In conclusion');
    expect(revalidated.fullText).toContain('A. Writer');
    expect(revalidated.author).toBe('A. Writer');
    expect(revalidated.bookmarks.map((b) => b.title)).toEqual(expect.arrayContaining(['Title Page', 'Contents', 'The Harbor at Dawn']));
    expect(exports.epub).toMatchObject({ format: 'epub', ok: true, verified: true });
    expect(exports.docx).toMatchObject({ format: 'docx', ok: true, verified: true });
    expect(exports.markdown).toMatchObject({ format: 'markdown', ok: true, verified: true });
    for (const format of ['epub', 'docx', 'markdown'] as const) {
      const record = exports[format];
      const saved = base64ToBytes(fs.files.get(record.path!)!);
      expect(saved.length).toBe(record.bytes);
      if (format === 'epub') {
        expect(validateEpub(saved, report.manuscript)).toMatchObject({ ok: true, lastChapterFound: true, finalParagraphFound: true });
        const zip = readZip(saved);
        expect(zip.firstPath).toBe('mimetype');
        expect(zip.firstUncompressed).toBe(true);
        expect(zip.entries[0].text).toBe('application/epub+zip');
        expect(zip.entries.find((e) => e.path === 'OEBPS/chapter-8.xhtml')?.text).toContain('Mara found the missing boat');
        expect(zip.entries.some((e) => e.path === 'OEBPS/nav.xhtml')).toBe(true);
      }
      if (format === 'docx') {
        expect(validateDocx(saved, report.manuscript)).toMatchObject({ ok: true, lastChapterFound: true, finalParagraphFound: true });
        const zip = readZip(saved);
        expect(zip.entries.map((e) => e.path)).toEqual(expect.arrayContaining(['[Content_Types].xml', '_rels/.rels', 'word/document.xml']));
        expect(zip.entries.find((e) => e.path === 'word/document.xml')?.text).toContain('Mara found the missing boat');
      }
      if (format === 'markdown') {
        const text = zipText(fs.files.get(record.path!)!);
        expect(text).toContain('# The Lantern Ledger');
        expect(text).toContain('## The Harbor at Dawn');
        expect(text).toContain('Mara found the missing boat, sealed the ledger and opened the harbor gate.');
      }
    }
    expect([...fs.files.keys()].some((path) => path.includes('.tmp'))).toBe(false);
    expect([...fs.files.keys()].filter((path) => path.startsWith(fs.outDir)).length).toBe(4);
    expect(startCritique(book).chunks.length).toBeGreaterThanOrEqual(8);
  });
});

function zipText(base64: string): string {
  return Buffer.from(base64, 'base64').toString('utf8');
}
