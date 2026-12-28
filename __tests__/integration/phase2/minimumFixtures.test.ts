/**
 * Phase 2.2 minimum end-to-end fixtures. Every row in the matrix either runs a small real flow here or is listed
 * as blocked with its hardware reason. The matrix also checks that every named Jest suite exists on disk.
 */
import fs from 'node:fs';
import path from 'node:path';
import { MINIMUM_FIXTURES, fixtureById } from '../../../src/phase2/fixtureMatrix';
import { analyzeAtsResume, emptyResumeRoastIntake, validateResumeRoastIntake } from '../../../src/roundtable/resumeRoast';
import { appendResearchEvidence, extractResearchDate, researchQueries, verifyResearchCitations, type ResearchSource } from '../../../src/services/deepResearch';
import { answerReview, categorize, parseBankCsv, type CategoryRule } from '../../../src/accounting/bankImport';
import { applyExactEdits } from '../../../src/coding/exactEdit';
import { diffLines } from '../../../src/coding/lineDiff';
import { studyGuideHtml } from '../../../src/topics/studyGuide';
import { compareDocuments, parseMeaningReview } from '../../../src/study/documentCompare';
import { castLine, speechSpan } from '../../../src/atlasVoice/podcastAudio';
import { validateImageSupportFormat } from '../../../src/utils/imageSupportFormat';
import { parseReminder } from '../../../src/schedule/quickReminder';
import { parseSmsSchedule, validSmsNumber } from '../../../src/schedule/smsPolicy';
import { DEFAULT_LESSON_ID, lessonById } from '../../../src/visualNovel/catalog';
import { answerQuestion, createSession } from '../../../src/visualNovel/engine';

const ROOT = path.resolve(__dirname, '../../..');

describe('Phase 2.2 minimum end-to-end fixtures', () => {
  it('lists twelve unique fixtures, every named suite exists, and hardware blocks stay visible', () => {
    expect(MINIMUM_FIXTURES).toHaveLength(12);
    expect(new Set(MINIMUM_FIXTURES.map((fixture) => fixture.id)).size).toBe(12);
    for (const fixture of MINIMUM_FIXTURES) {
      expect(fixture.automated.length + (fixture.state === 'blocked' ? 1 : 0)).toBeGreaterThan(0);
      expect(fixture.blockedChecks.length).toBeGreaterThan(0);
      expect(fixture.suites.length).toBeGreaterThan(0);
      for (const suite of fixture.suites) expect(fs.existsSync(path.join(ROOT, suite))).toBe(true);
    }
    const blocked = MINIMUM_FIXTURES.filter((fixture) => fixture.state === 'blocked');
    expect(blocked.map((fixture) => fixture.id)).toEqual(['call-camera']);
    expect(fixtureById('call-camera')?.blockedChecks.join(' ')).toMatch(/camera|microphone/i);
    expect(fixtureById('unknown')).toBeUndefined();
  });

  it('runs the Resume Roast fixture', () => {
    const resume = 'Ada Lovelace\nData Analyst\nada@example.com | +1 555 0100\n\nExperience\n- Wrote 3 analyses that cut reporting time by 25%\n- Led 4 analysts on data quality checks\n- Built dashboards that saved 6 hours each week\n\nEducation\nBSc Mathematics\n\nSkills\nPython, SQL, data analysis, reporting, dashboards';
    const posting = 'Data Analyst\nPython, SQL, data analysis, reporting and dashboards.';
    const ats = analyzeAtsResume(resume, posting);
    expect(ats.passed).toBe(ats.total);
    const incomplete = validateResumeRoastIntake(emptyResumeRoastIntake(), { resumeSelected: false, now: Date.UTC(2026, 11, 27) });
    expect(incomplete.length).toBeGreaterThan(0);
  });

  it('runs the Deep research fixture with fixed sources', () => {
    const sources: ResearchSource[] = [{
      id: 1, title: 'Harbor fee report', url: 'https://example.org/report', excerpt: 'The fee is 20 percent.',
      evidenceType: 'webpage', publishedAt: '2026-11-02', retrievedAt: '2026-12-27T10:00:00.000Z',
    }];
    const answer = 'The fee is 20 percent [1].';
    const withEvidence = appendResearchEvidence(answer, sources);
    expect(withEvidence).toContain('Sources and evidence');
    expect(withEvidence).toContain('https://example.org/report');
    expect(verifyResearchCitations(answer, sources)).toMatchObject({ cited: [1], unknown: [], ok: true });
    expect(extractResearchDate('Published 2026-11-02')).toBe('2026-11-02');
    expect(researchQueries('harbor fees', 'quick').length).toBeGreaterThan(0);
  });

  it('runs the Accountant fixture', () => {
    const csv = ['Date,Amount,Description', '2026-12-03,-42.10,ACME HARDWARE #4411', '2026-12-04,-9.00,Quiet Tea Room'].join('\n');
    const lines = parseBankCsv(csv);
    expect(lines).toHaveLength(2);
    let rules: CategoryRule[] = [{ vendor: 'acme hardware', accountId: 'expense:supplies' }];
    const first = categorize(lines, rules);
    expect(first.categorized).toHaveLength(1);
    expect(first.review).toHaveLength(1);
    rules = answerReview(rules, first.review[0], 'expense:meals');
    const second = categorize(lines, rules);
    expect(second.review).toHaveLength(0);
    expect(second.categorized.map((item) => item.accountId).sort()).toEqual(['expense:meals', 'expense:supplies']);
  });

  it('runs the Coding agent fixture', () => {
    const before = 'const rate = 1;\nexport const total = (n: number) => n * rate;\n';
    const edited = applyExactEdits(before, [{ old: 'n * rate', new: 'n * rate + 1' }]);
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.text).toContain('n * rate + 1');
    const diff = diffLines(before, edited.text);
    expect(diff.added).toBe(1);
    expect(diff.removed).toBe(1);
    expect(diff.lines.join('\n')).toContain('+ export const total');
    expect(applyExactEdits(before, [{ old: 'missing', new: 'x' }]).ok).toBe(false);
  });

  it('runs the Study fixture', () => {
    const html = studyGuideHtml({
      id: 'c', title: 'Tax basics', summary: 'Learn it', theme: '', style: '', topic: 'Tax', request: {}, sources: [], createdAt: 1, progress: {},
      squares: [{ key: 's1', format: 'lesson', title: 'Basis', focus: 'x', unit: 'Property' }, { key: 's2', format: 'quiz', title: 'Basis quiz', focus: 'x', unit: 'Property' }],
      content: {
        s1: { kind: 'lesson', sections: [{ heading: 'What basis is', text: 'Your cost.', example: 'Buy for 10' }], keyPoints: ['Cost plus improvements'] },
        s2: { kind: 'quiz', questions: [{ q: 'Basis is?', options: ['Cost', 'Price list'], answer: 0, why: 'It is your investment' }] },
      },
    } as never);
    expect(html).toContain('What basis is');
    expect(html).toContain('Answer: A. It is your investment');
  });

  it('runs the Document analysis fixture', () => {
    const compared = compareDocuments('Payment is due in 30 days.\nSame clause.', 'Payment is due in 60 days.\nSame clause.');
    expect(compared.changes[0].kind).toBe('possible conflict');
    expect(compared.unchanged).toBe(1);
    const review = JSON.stringify({ relation: 'changed', beforeQuote: 'Payment is due in 30 days.', afterQuote: 'Payment is due in 60 days.', explanation: 'The period doubled.' });
    expect(parseMeaningReview(review, 'Payment is due in 30 days.', 'Payment is due in 60 days.').relation).toBe('changed');
    expect(() => parseMeaningReview(review, 'Payment is due in 20 days.', 'Payment is due in 60 days.')).toThrow('valid quotes');
  });

  it('runs the Podcast and voice fixture', () => {
    const cast = castLine('Host', 2, [{ name: 'Voice A' }, { name: 'Voice B' }]);
    expect(cast.voice).toBeTruthy();
    const samples = Float32Array.from({ length: 16000 }, (_, index) => Math.sin(index / 8) * 0.5);
    const span = speechSpan(samples, 16000);
    expect(span.duration).toBeGreaterThan(0.5);
  });

  it('runs the Image fixture', () => {
    expect(validateImageSupportFormat('harbor-vae.safetensors', 'vae')).toBeNull();
    expect(validateImageSupportFormat('bad.pth', 'lora')).toMatch(/cannot be loaded/);
    expect(validateImageSupportFormat('settings.json', 'config')).toBeNull();
  });

  it('runs the Scheduled jobs fixture', () => {
    const now = new Date(2026, 11, 27, 9, 0, 0).getTime();
    const reminder = parseReminder('Remind me to call Sam at 9am tomorrow', now);
    expect(reminder.ok).toBe(true);
    if (reminder.ok) expect(reminder.reminder.text).toMatch(/call Sam/i);
    expect(parseSmsSchedule('2026-12-28 14:30', now)).toBe(new Date(2026, 11, 28, 14, 30).getTime());
    expect(parseSmsSchedule('2026-12-32 14:30', now)).toBeNull();
    expect(validSmsNumber('+15551234567')).toBe(true);
    expect(validSmsNumber('5551234567')).toBe(false);
  });

  it('runs the Dating sim (Visual Novel) fixture', () => {
    const lesson = lessonById(DEFAULT_LESSON_ID);
    const started = createSession({
      lessonId: lesson.id, characterId: 'maya', difficulty: 'standard', length: 3, skipStory: true, romance: false, now: Date.UTC(2026, 11, 27),
    });
    expect(started.phase).toBe('question');
    const question = lesson.questions.find((item) => item.id === started.questionIds[0]);
    expect(question).toBeTruthy();
    const answered = answerQuestion(started, lesson, { choiceIndex: question!.answer, nextReviewAt: Date.UTC(2026, 11, 28) });
    expect(answered.phase).toBe('feedback');
    expect(answered.answers[0].correct).toBe(true);
    expect(answered.dialogue[0]).toBeTruthy();
  });
});
