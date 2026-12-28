import { freezeManuscript, chunkManuscript, coverageMap, manuscriptText, type BookBrief, type Manuscript } from '../../../src/book/manuscript';
import {
  runLiteraryCritic, startCritique, criticCanPassToWriter, LITERARY_CRITIC_PROMPT,
  type CriticReader, type CriticRawFinding,
} from '../../../src/book/literaryCritic';
import {
  runWriterTurn, applyWriterRevision, runFinalEditor, type Writer,
} from '../../../src/book/bookTurns';
import {
  WRITING_CHECKS, SOURCE_OUTLINE_CHECK_IDS, CHECKLIST_VERSION, checkChecklistCoverage, evaluateChecklist,
} from '../../../src/book/writingChecklist';
import type { CriticFinding } from '../../../src/book/literaryCritic';

function sampleBook(): Manuscript {
  return freezeManuscript({
    title: 'The Lantern Ledger',
    chapters: [
      { title: 'The Harbor', paragraphs: ['Mara kept the harbor ledger.', 'The town was a beacon of hope.', 'She rowed out at dawn.'] },
      { title: 'The Storm', paragraphs: ['Rain struck the pier. [write later]', 'Mara counted every coin twice.', '***', 'The lamp burned low.'] },
      { title: 'The Reckoning', paragraphs: ['In chapter 1 the boat left. See Chapter 9 for the rest.', 'Mara signed the last page.'] },
    ],
  });
}

const brief: BookBrief = {
  genre: 'fiction', author: 'A. Writer', rights: 'Copyright 2026 A. Writer. All rights reserved.',
  timeline: [{ id: 't1', chapter: 1, fact: 'Mara owns the harbor ledger.' }],
  locations: ['Harbor'], promises: ['The ledger must be found'],
  lockedPassages: ['The town was a beacon of hope.'], refrain: ['The town was a beacon of hope.'],
  characterKnowledge: { Mara: 'knows the ledger' },
};

function cleanFinding(over: Partial<CriticFinding> = {}): CriticFinding {
  return {
    id: 'CRIT-0001', severity: 'major', kind: 'literary', manuscriptVersion: 'v1', paragraphId: 'ch1-p1',
    chapterIndex: 0, evidence: 'Mara kept the harbor ledger.', readerImpact: 'Slow opening.', requiredChange: 'Add a concrete action.',
    relatedPassages: [], status: 'open', source: 'model', ...over,
  };
}

describe('manuscript freeze, chunks and coverage', () => {
  it('freezes stable paragraph ids, changes the version id when text changes, and cuts overlapping chunks', () => {
    const book = sampleBook();
    expect(book.paragraphs.map((p) => p.id)).toContain('ch2-p4');
    expect(book.versionId).toMatch(/^ms-[a-f0-9]{16}$/);
    const chunks = chunkManuscript(book, 400);
    expect(chunks.every((c) => c.paragraphIds.length > 0)).toBe(true);
    const covered = coverageMap(book, chunks, chunks.map((c) => c.id));
    expect(covered.complete).toBe(true);
    expect(covered.coveragePercent).toBe(100);
    expect(covered.missingParagraphIds).toEqual([]);
    const partial = coverageMap(book, chunks, [chunks[0].id]);
    expect(partial.complete).toBe(false);
    expect(partial.missingParagraphIds.length).toBeGreaterThan(0);
    expect(partial.missingChunkIds.length).toBeGreaterThan(0);
    expect(chunkManuscript(book, 400).flatMap((c) => c.paragraphIds)).toEqual(expect.arrayContaining(book.paragraphs.map((p) => p.id)));
    expect(freezeManuscript({ title: 'X', chapters: [{ title: 'A', text: 'One' }] }).chapters[0].paragraphs).toEqual(['One']);
    expect(() => freezeManuscript({ title: 'X', chapters: [] })).toThrow(/at least one chapter/);
    expect(() => freezeManuscript({ title: 'X', chapters: [{ title: 'A', text: '   ' }] })).toThrow(/no text/);
  });
});

describe('Literary Critic turn (Turn 1)', () => {
  it('requires full chunk coverage and resumes after an interruption without losing read chunks', async () => {
    const book = freezeManuscript({
      title: 'Long Book',
      chapters: Array.from({ length: 4 }, (_, i) => ({ title: `Chapter ${i + 1}`, paragraphs: [`Paragraph ${i} alpha.`, `Paragraph ${i} beta.`] })),
    });
    const chunks = chunkManuscript(book, 400);
    expect(chunks.length).toBeGreaterThan(2);
    const abort = new AbortController();
    let reads = 0;
    const reader: CriticReader = async ({ chunk }) => {
      reads += 1;
      if (reads === 2) abort.abort();
      return chunk.paragraphIds.length ? [{ paragraphId: chunk.paragraphIds[0], evidence: `Paragraph ${(chunk.chapterIndex)} alpha.`, requiredChange: 'Tighten the opening.', readerImpact: 'Slow start.', kind: 'pacing', severity: 'minor' }] : [];
    };
    const stopped = await runLiteraryCritic(book, { brief, reader, chunkSizeChars: 400, signal: abort.signal });
    expect(stopped.status).toBe('incomplete');
    expect(stopped.coverage.complete).toBe(false);
    expect(criticCanPassToWriter(stopped, book)).toBe(false);
    const resumed = await runLiteraryCritic(book, { brief, reader, chunkSizeChars: 400, resumeState: stopped });
    expect(resumed.status).toBe('complete');
    expect(resumed.coverage.complete).toBe(true);
    expect(resumed.coverage.coveragePercent).toBe(100);
    expect(criticCanPassToWriter(resumed, book)).toBe(true);
    expect(resumed.findings.map((f) => f.id)).toEqual(resumed.findings.map((_, i) => `CRIT-${String(i + 1).padStart(4, '0')}`));
    expect(new Set(resumed.findings.map((f) => f.evidence)).size).toBeGreaterThan(1);
    expect(LITERARY_CRITIC_PROMPT).toMatch(/Do not rewrite/);
  });

  it('does not pass to the Writer when a model chunk fails or there is no model', async () => {
    const book = sampleBook();
    const noModel = await runLiteraryCritic(book, { brief, reader: undefined as unknown as CriticReader });
    expect(noModel.status).toBe('blocked');
    expect(criticCanPassToWriter(noModel, book)).toBe(false);
    const failing: CriticReader = async ({ chunk }) => {
      if (chunk.chapterIndex === 1) throw new Error('model fell over');
      return [];
    };
    const failed = await runLiteraryCritic(book, { brief, reader: failing });
    expect(failed.blockers.some((b) => /model failed/i.test(b))).toBe(true);
    expect(criticCanPassToWriter(failed, book)).toBe(false);
    const stale = await runLiteraryCritic(sampleBook(), { brief, reader: () => [], resumeState: startCritique(book) });
    expect(stale.findings.length).toBeGreaterThan(0);
  });

  it('files validated findings with ids and evidence, and rejects findings with wrong evidence or unrelated passages', async () => {
    const book = sampleBook();
    const reader: CriticReader = async ({ chunk }) => {
      const out: CriticRawFinding[] = [];
      if (chunk.chapterIndex === 2) {
        out.push({
          paragraphId: 'ch3-p1', evidence: 'See Chapter 9', severity: 'blocking', kind: 'reference',
          readerImpact: 'The reference points to nowhere.', requiredChange: 'Point to an existing chapter.',
        });
        out.push({
          paragraphId: 'ch3-p1', evidence: 'See Chapter 9', severity: 'major', kind: 'continuity',
          readerImpact: 'A timeline conflict across chapters.', requiredChange: 'Change the date.',
          relatedPassages: [{ paragraphId: 'ch1-p1', evidence: 'Mara kept the harbor ledger.' }],
        });
        out.push({ paragraphId: 'ch3-p2', evidence: 'Not in the book at all', requiredChange: 'Fix.' });
        out.push({ paragraphId: 'no-such-paragraph', evidence: 'x', requiredChange: 'Fix.' });
        out.push({ paragraphId: 'ch3-p2', evidence: 'Mara signed the last page.', requiredChange: '' });
        out.push({ paragraphId: 'ch3-p2', evidence: 'Mara signed the last page.', requiredChange: 'Show the cost.', relatedPassages: [{ paragraphId: 'ch1-p1', evidence: 'fake quote' }] });
      }
      return out;
    };
    const state = await runLiteraryCritic(book, { brief, reader });
    expect(state.status).toBe('complete');
    expect(state.findings.every((f) => f.status === 'open' && f.manuscriptVersion === book.versionId)).toBe(true);
    const cross = state.findings.find((f) => f.kind === 'continuity');
    expect(cross).toBeTruthy();
    expect(cross?.relatedPassages).toEqual([{ paragraphId: 'ch1-p1', evidence: 'Mara kept the harbor ledger.' }]);
    expect(state.findings.some((f) => f.kind === 'placeholder' && f.paragraphId === 'ch2-p1' && f.source === 'built-in')).toBe(true);
    expect(state.findings.some((f) => f.kind === 'invalid-reference' && f.paragraphId === 'ch3-p1')).toBe(true);
    expect(state.ignored.length).toBeGreaterThanOrEqual(4);
    expect(state.findings.every((f) => book.paragraphs.some((p) => p.id === f.paragraphId && p.text.includes(f.evidence)))).toBe(true);
    expect(state.findings.filter((f) => f.kind === 'continuity')).toHaveLength(1);
    expect(new Set(state.findings.map((f) => `${f.paragraphId}|${f.evidence}|${f.kind}`)).size).toBe(state.findings.length);
  });
});

describe('writing checklist coverage and seeded examples', () => {
  it('pins sources, maps every check id to the independent outline, and fails missing, duplicate or unmapped checks', () => {
    expect(CHECKLIST_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    const coverage = checkChecklistCoverage(WRITING_CHECKS, SOURCE_OUTLINE_CHECK_IDS);
    expect(coverage.ok).toBe(true);
    expect(new Set(WRITING_CHECKS.map((c) => c.id)).size).toBe(WRITING_CHECKS.length);
    expect(WRITING_CHECKS.every((c) => c.sourceId && c.anchor && c.reviewMethod && c.expectedEvidence && c.examples.positive.length && c.examples.negative.length)).toBe(true);
    const missing = checkChecklistCoverage(WRITING_CHECKS.filter((c) => c.id !== 'WC-VAGUE'), SOURCE_OUTLINE_CHECK_IDS);
    expect(missing.ok).toBe(false);
    expect(missing.missingIds).toEqual(['WC-VAGUE']);
    const duplicate = checkChecklistCoverage([...WRITING_CHECKS, WRITING_CHECKS[0]], SOURCE_OUTLINE_CHECK_IDS);
    expect(duplicate.ok).toBe(false);
    expect(duplicate.duplicateIds).toEqual([WRITING_CHECKS[0].id]);
    const unmapped = checkChecklistCoverage([...WRITING_CHECKS, { ...WRITING_CHECKS[0], id: 'WC-EXTRA' }], SOURCE_OUTLINE_CHECK_IDS);
    expect(unmapped.ok).toBe(false);
    expect(unmapped.unmappedAdditions).toEqual(['WC-EXTRA']);
    const retired = checkChecklistCoverage([{ ...WRITING_CHECKS[0], retired: true }, ...WRITING_CHECKS.slice(1)], SOURCE_OUTLINE_CHECK_IDS);
    expect(retired.ok).toBe(false);
    expect(retired.retiredIds).toEqual([WRITING_CHECKS[0].id]);
  });

  it.each(WRITING_CHECKS.map((check) => [check.id, check] as const))('seeded examples for %s: positive flags, negative does not', (_id, check) => {
    const context = { genre: 'fiction' as const, chapterCount: 2, headings: ['Chapter 1', 'Chapter 2', 'Appendix A'] };
    const positiveText = check.examples.positive.join(' ');
    const negativeText = check.examples.negative.join(' ');
    const catalog = WRITING_CHECKS;
    const positive = evaluateChecklist(positiveText, { catalog, context }).results.find((r) => r.checkId === check.id)!;
    const negative = evaluateChecklist(negativeText, { catalog, context }).results.find((r) => r.checkId === check.id)!;
    expect(check.find(positiveText, context).length).toBeGreaterThan(0);
    expect(check.find(negativeText, context)).toEqual([]);
    expect(positive.status).toBe('finding');
    expect(positive.matches.length).toBeGreaterThan(0);
    expect(negative.status).toBe('clear');
  });

  it('keeps locked passages, quotes and deliberate refrains as justified exceptions, and records other statuses', () => {
    const text = 'The town was a beacon of hope.';
    const locked = evaluateChecklist(text, { context: { genre: 'fiction' }, lockedPassages: [text], preserve: [text] });
    expect(locked.results.find((r) => r.checkId === 'WC-COMPARISON')?.status).toBe('justified-exception');
    expect(locked.passed).toBe(true);
    const unlocked = evaluateChecklist(text, { context: { genre: 'fiction' } });
    expect(unlocked.results.find((r) => r.checkId === 'WC-COMPARISON')?.status).toBe('finding');
    expect(unlocked.passed).toBe(false);
    const excepted = evaluateChecklist('Experts believe the harbor is old.', { exceptions: { 'WC-VAGUE': 'Mara is quoting a rumor.' } });
    expect(excepted.results.find((r) => r.checkId === 'WC-VAGUE')?.status).toBe('justified-exception');
    expect(excepted.summary['justified-exception']).toBe(1);
    const unresolved = evaluateChecklist('The harbor is quiet.', { unresolvedChecks: ['WC-VAGUE'] });
    expect(unresolved.results.find((r) => r.checkId === 'WC-VAGUE')?.status).toBe('unresolved');
    expect(unresolved.passed).toBe(false);
    const clean = evaluateChecklist('Mara rowed out at dawn. The lamp burned low.', { context: { genre: 'fiction', chapterCount: 2 } });
    expect(clean.passed).toBe(true);
    expect(clean.findingIds).toEqual([]);
    expect(evaluateChecklist('See Chapter 9 for more.', { context: { chapterCount: 2 } }).results.find((r) => r.checkId === 'WC-REFERENCE')?.status).toBe('finding');
    expect(evaluateChecklist('See Chapter 2 for more.', { context: { chapterCount: 2 } }).results.find((r) => r.checkId === 'WC-REFERENCE')?.status).toBe('clear');
  });
});

describe('Writer turn (Turn 2)', () => {
  const book = sampleBook();
  const findings: CriticFinding[] = [
    cleanFinding({ id: 'CRIT-0001', paragraphId: 'ch1-p2', evidence: 'The town was a beacon of hope.', requiredChange: 'Replace the stock comparison.' }),
    cleanFinding({ id: 'CRIT-0002', paragraphId: 'ch3-p2', evidence: 'Mara signed the last page.', requiredChange: 'Show the cost.' }),
  ];

  it('writes a new version, shows a readable diff and never changes a locked passage', async () => {
    const writer: Writer = async ({ findings: open }) => ({
      edits: open.map((f) => f.id === 'CRIT-0001'
        ? { findingId: f.id, paragraphId: 'ch1-p2', newText: 'The town smelled of salt and tar.' }
        : { findingId: f.id, paragraphId: 'ch3-p2', newText: 'Mara signed the last page at the Harbor and paid the clerk.' }),
      notes: 'Small changes only.',
    });
    const result = await runWriterTurn({ frozen: book, findings, brief, writer });
    expect(result.complete).toBe(false); // the first finding tried to change a locked passage
    expect(result.findingResults.find((r) => r.findingId === 'CRIT-0001')?.status).toBe('conflict');
    expect(result.manuscript.paragraphs.find((p) => p.id === 'ch1-p2')?.text).toBe('The town was a beacon of hope.');
    expect(result.findingResults.find((r) => r.findingId === 'CRIT-0002')?.status).toBe('addressed');
    expect(result.manuscript.versionId).not.toBe(book.versionId);
    expect(result.manuscript.chapters.map((c) => c.title)).toEqual(book.chapters.map((c) => c.title));
    expect(result.readableDiff).toContain('--- ms-');
    expect(result.readableDiff).toContain('+ Mara signed the last page at the Harbor and paid the clerk.');
    expect(result.changedParagraphIds).toEqual(['ch3-p2']);
    expect(result.untouchedParagraphIds).toContain('ch1-p2');
    expect(result.findings.find((f) => f.id === 'CRIT-0001')?.status).toBe('unresolved');
    expect(result.findings.find((f) => f.id === 'CRIT-0002')?.status).toBe('addressed');
    expect(result.affectedContinuity).toContain('location:Harbor');
    expect(result.affectedContinuity).toContain('character:Mara');
    void manuscriptText(result.manuscript);
  });

  it('only applies edits keyed to stored finding ids and valid paragraphs; a whole-book replacement is refused', () => {
    const applied = applyWriterRevision({
      frozen: book, findings, brief,
      revision: {
        edits: [
          { findingId: 'NOT-A-FINDING', paragraphId: 'ch1-p1', newText: 'Whole new book' },
          { findingId: 'CRIT-0002', paragraphId: 'missing', newText: 'x' },
          { findingId: 'CRIT-0002', paragraphId: 'ch3-p2', newText: '   ' },
        ],
        conflicts: [{ findingId: 'CRIT-0001', reason: 'Conflicts with the locked refrain.' }],
      },
    });
    expect(applied.manuscript.chapters).toEqual(book.chapters);
    expect(applied.manuscript.versionId).toBe(book.versionId); // no real change, so the digest is stable apart from the label
    expect(applied.findingResults.every((r) => r.status !== 'addressed')).toBe(true);
    expect(applied.findingResults.some((r) => r.findingId === 'NOT-A-FINDING' && /does not match/.test(r.detail))).toBe(true);
    expect(applied.affectedContinuity).toEqual([]);
    const good = applyWriterRevision({
      frozen: book, findings, brief,
      revision: { edits: [{ findingId: 'CRIT-0002', paragraphId: 'ch3-p2', newText: 'Mara signed and paid.' }] },
    });
    expect(good.complete).toBe(false);
    expect(good.manuscript.paragraphs.find((p) => p.id === 'ch3-p2')?.text).toBe('Mara signed and paid.');
    expect(good.manuscript.chapters[0]).toEqual(book.chapters[0]);
  });
});

describe('Final Editor turn (Turn 3)', () => {
  it('rechecks independently, sends at most two correction cycles, keeps old drafts, and leaves open issues visible', async () => {
    const book = freezeManuscript({ title: 'Short', chapters: [{ title: 'One', paragraphs: ['Mara kept the ledger.', 'The end is near.'] }] });
    const findings = [
      cleanFinding({ id: 'CRIT-0001', paragraphId: 'ch1-p1', evidence: 'Mara kept the ledger.', requiredChange: 'Show the ledger action.' }),
      cleanFinding({ id: 'CRIT-0002', paragraphId: 'ch1-p2', evidence: 'The end is near.', requiredChange: 'Remove vague ending.' }),
    ];
    const initialWriterResult = applyWriterRevision({
      frozen: book, findings,
      revision: { edits: findings.map((f) => ({ findingId: f.id, paragraphId: f.paragraphId, newText: f.id === 'CRIT-0001' ? 'Mara opened the ledger.' : 'The end is near.' })) },
    });
    let calls = 0;
    const writer: Writer = async ({ findings: open }) => {
      calls += 1;
      // Both correction cycles send the same ineffective edit, so CRIT-0002 must stay visible after the cap.
      return { edits: open.map((f) => ({ findingId: f.id, paragraphId: f.paragraphId, newText: 'The end is near.' })) };
    };
    const report = await runFinalEditor({ original: book, originalFindings: findings, writerResult: initialWriterResult, writer, brief: { genre: 'fiction' } });
    expect(calls).toBeLessThanOrEqual(2);
    expect(report.correctionCycles).toBe(2);
    expect(report.status).toBe('needs-review'); // CRIT-0002 never got a clean fix within two cycles
    expect(report.versions.length).toBe(4);
    expect(report.versions[0].manuscript.versionId).toBe(book.versionId);
    expect(report.unresolvedFindingIds).toContain('CRIT-0002');
    expect(report.checklistReports.length).toBe(3);
    expect(report.checks.some((c) => c.id === 'chapter-order')).toBe(true);
    expect(report.summary).toMatch(/Not approved/);
  });

  it('approves only when all findings and checks pass, and sends checklist findings back to the Writer', async () => {
    const book = freezeManuscript({ title: 'Short', chapters: [{ title: 'One', paragraphs: ['Mara kept the ledger.', 'The harbor was quiet.'] }] });
    const findings = [cleanFinding({ id: 'CRIT-0001', paragraphId: 'ch1-p1', evidence: 'Mara kept the ledger.', requiredChange: 'Show the ledger action.' })];
    const initial = applyWriterRevision({
      frozen: book, findings,
      revision: { edits: [{ findingId: 'CRIT-0001', paragraphId: 'ch1-p1', newText: 'Mara opened the ledger. In conclusion, she was careful.' }] },
    });
    let checklistSent = false;
    const writer: Writer = async ({ findings: open }) => {
      if (open.some((f) => f.kind.startsWith('checklist:'))) checklistSent = true;
      return { edits: open.map((f) => ({ findingId: f.id, paragraphId: f.paragraphId, newText: 'Mara opened the ledger and read the first line.' })) };
    };
    const report = await runFinalEditor({ original: book, originalFindings: findings, writerResult: initial, writer, brief: { genre: 'fiction' } });
    expect(checklistSent).toBe(true);
    expect(report.status).toBe('approved');
    expect(report.correctionCycles).toBe(1);
    expect(report.unresolvedFindingIds).toEqual([]);
    expect(report.checks.every((c) => c.ok)).toBe(true);
    expect(report.manuscript.paragraphs[0].text).toBe('Mara opened the ledger and read the first line.');
    expect(report.versions.length).toBe(3);
    expect(report.checks.some((c) => c.id.startsWith('checklist:WC-CONCLUSION'))).toBe(true);
  });

  it('blocks approval when a locked passage is changed or a check fails', async () => {
    const book = freezeManuscript({ title: 'Short', chapters: [{ title: 'One', paragraphs: ['The town was a beacon of hope.', 'Mara left.'] }] });
    const findings = [cleanFinding({ id: 'CRIT-0001', paragraphId: 'ch1-p1', evidence: 'The town was a beacon of hope.', requiredChange: 'Change it.' })];
    const initial = applyWriterRevision({
      frozen: book, findings,
      revision: { edits: [{ findingId: 'CRIT-0001', paragraphId: 'ch1-p1', newText: 'The town smelled of tar.' }] },
      lockedParagraphIds: ['ch1-p1'],
    });
    expect(initial.changedParagraphIds).toEqual([]);
    const writer: Writer = async () => ({ edits: [{ findingId: findings[0].id, paragraphId: 'ch1-p1', newText: 'The town smelled of tar.' }] });
    const report = await runFinalEditor({
      original: book, originalFindings: findings, writerResult: initial, writer,
      brief: { genre: 'fiction', lockedPassages: ['The town was a beacon of hope.'] }, maxCorrectionCycles: 0,
    });
    expect(report.status).toBe('needs-review');
    expect(report.unresolvedFindingIds).toEqual(['CRIT-0001']);
    expect(report.manuscript.paragraphs[0].text).toBe('The town was a beacon of hope.');
    expect(report.checks.find((c) => c.id === 'locked-passages')?.ok).toBe(true);
  });
});
