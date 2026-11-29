/**
 * A long court case is studied from a checked summary, a summary that invents a number is not trusted, and the audit re-reads the
 * ORIGINAL text strictly: findings are approved only when the quote and numbers are in the original and two reads agree.
 * Fakes only the device boundary (file system, native PDF reader) and the model's replies.
 */
import { installNativeBoundary, GB } from '../../harness/nativeBoundary';

const sentence = (page: number, k: number) => `The court held in part ${page}.${k} that the penalty of $${1000 + page * 7 + k} was owed for the year 20${10 + (page % 9)}.`;
const casePages = (n: number): string[] => Array.from({ length: n }, (_page, i) => Array.from({ length: 18 }, (_line, k) => sentence(i + 1, k)).join(' '));

async function setup(pages: string[]) {
  installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } }).fs!.seedFile('/picked/case.pdf', 2 * 1024 * 1024);
  const { NativeModules } = require('react-native');
  NativeModules.PDFExtractorModule = { pageCount: jest.fn(async () => pages.length), extractPages: jest.fn(async (_p: string, start: number, count: number) => pages.slice(start, start + count)) };
}
const mods = () => ({
  docs: require('../../../src/knowledge/documents'), study: require('../../../src/knowledge/study'), cycles: require('../../../src/knowledge/cycles'),
  summary: require('../../../src/knowledge/caseSummary'), audit: require('../../../src/knowledge/audit'),
});
const firstSentence = (t: string) => (t.match(/The court held in part [\d.]+ that the penalty of \$\d+ was owed for the year 20\d\d\./) ?? [''])[0];

/** The model: summarises (inventing a number for the first group, and a paraphrase in the third), studies, and reviews. */
function fakeModel(log: string[]) {
  let summaries = 0;
  return async (system: string, user: string): Promise<string> => {
    const passage = (user.match(/"""\n([\s\S]*?)\n"""/) ?? [])[1] ?? '';
    if (system.startsWith('You summarise one passage')) {
      const s = firstSentence(passage);
      const invented = summaries === 0;
      const paraphrase = summaries === 2;
      summaries++;
      return `HOLDING: ${s}\n${paraphrase ? 'REASONING: Taxpayers lose when penalties are willful and documented badly.\n' : ''}NUMBERS: ${invented ? '987654' : (s.match(/\$\d+/) ?? [''])[0]}\nQUOTES:\n- ${s.slice(0, 90)}`;
    }
    if (system.startsWith('You are studying')) {
      if (/Taxpayers lose when penalties are willful/.test(passage)) return JSON.stringify([{ question: 'When do taxpayers lose?', finding: 'Taxpayers lose when penalties are willful and documented badly.', quote: 'Taxpayers lose when penalties are willful', uncertainty: '', confidence: 0.9, basis: 'observed' }]);
      const s = firstSentence(passage);
      return s ? JSON.stringify([{ question: 'What was owed?', finding: s, quote: s.slice(0, 80), uncertainty: '', confidence: 0.8, basis: 'observed' }]) : '[]';
    }
    log.push('review');
    return /willful/.test(user) ? 'VERDICT: UNSUPPORTED\nREASON: not in the original.' : 'VERDICT: SUPPORTED\nREASON: matches the original.';
  };
}

beforeEach(() => jest.resetModules());

it('studies a long case from a checked summary, falls back to the original where a summary invents a number, and audits strictly against the original', async () => {
  await setup(casePages(120));
  const { docs, study, cycles, summary, audit } = mods();
  const { doc } = await docs.importPdf({ uri: 'file:///picked/case.pdf', name: 'Tax Court Cases.pdf' });
  const log: string[] = []; const phases: string[] = [];
  const outcome = await study.studyDocument(doc.sourceId, { ask: fakeModel(log), audit: false, onProgress: (p: any) => phases.push(p.phase) });
  expect(outcome.status).toBe('completed');
  expect(phases).toContain('summarising'); // long: studied from a summary

  const done = await docs.getDocument(doc.sourceId);
  const first = await summary.readSummary(done.hash, 0);
  expect(first.verified).toBe(false); // it invented 987654, which is not in the case
  expect(first.problems.join(' ')).toMatch(/987654/);
  expect((await summary.readSummary(done.hash, 3)).verified).toBe(true);

  const findings = await cycles.searchFindings({ agentId: outcome.agentId, limit: 500 });
  const fromSummary = findings.filter((f: any) => f.evidence[0].fromSummary);
  expect(fromSummary.length).toBeGreaterThan(5);
  expect(fromSummary[0].evidence[0].rawChunkIds.length).toBeGreaterThan(0); // the way back to the original
  expect(findings.some((f: any) => !f.evidence[0].fromSummary)).toBe(true); // group 0: its summary was not trusted, the original was studied
  const loose = findings.find((f: any) => /Taxpayers lose/.test(f.finding));
  expect(loose.review.judge).toBe('needs-review'); // its quote is only in the summary's wording, not in the case
  expect(loose.confidence).toBeLessThanOrEqual(0.6);

  // The audit: everything picked (1 in 1), strictly, against the original.
  log.length = 0;
  const result = await audit.runAudit(outcome.agentId, { ask: fakeModel(log), limit: 500, oneIn: 1 });
  expect(result.checked).toBeGreaterThan(10);
  expect(log.filter((l) => l === 'review').length).toBeGreaterThanOrEqual(result.approved * 2); // strict: two reads for each approval
  const after = await cycles.searchFindings({ agentId: outcome.agentId, limit: 500, status: ['approved', 'provisional', 'needs-review', 'rejected'] });
  expect(after.some((f: any) => f.status === 'approved' && f.review.judge === 'approved' && f.review.manager === 'approved')).toBe(true);
  expect(after.find((f: any) => /Taxpayers lose/.test(f.finding)).status).not.toBe('approved'); // its quote is not in the case
  expect(await audit.backlogSize(outcome.agentId)).toBeLessThan(findings.length);
}, 120000);

it('picks about one finding in 50 for a deep review, more of the risky ones, repeatably', () => {
  const { audit } = mods();
  const ids = Array.from({ length: 5000 }, (_, i) => `rec-${i}`);
  const plain = ids.filter((recordId) => audit.pickedForDeepReview({ recordId, basis: 'observed', confidence: 0.9, evidence: [{ sourceHash: 'h' }] }));
  const risky = ids.filter((recordId) => audit.pickedForDeepReview({ recordId, basis: 'observed', confidence: 0.9, evidence: [{ sourceHash: 'h', fromSummary: true }] }));
  expect(plain.length).toBeGreaterThan(60); expect(plain.length).toBeLessThan(150); // about 100
  expect(risky.length).toBeGreaterThan(plain.length * 3); // about 500
  expect(ids.filter((recordId) => audit.pickedForDeepReview({ recordId, basis: 'observed', confidence: 0.9, evidence: [{ sourceHash: 'h' }] }))).toEqual(plain);
});
