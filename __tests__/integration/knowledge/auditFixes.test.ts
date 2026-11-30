/**
 * Fixes found in review of the audit: the reviewers see the passage around the quote (never an arbitrary first slice), a finding that could
 * not be checked keeps its status and is not retried for ever, "25%" and "25 percent" are the same number, and a reviewer that cannot be
 * read is asked again and then left out, not counted as a failed review. Real stores and file system; the model is the only fake.
 */
import { installNativeBoundary, GB } from '../../harness/nativeBoundary';

beforeEach(() => { jest.resetModules(); });

const SUPPORTED = 'VERDICT: SUPPORTED\nREASON: ok\nMISSING: none\nCONFIDENCE: 0.9';
const UNSUPPORTED = 'VERDICT: UNSUPPORTED\nREASON: not in the text\nMISSING: none\nCONFIDENCE: 0.9';
const filler = (n: number, tag: string) => `${tag} `.repeat(Math.ceil(n / (tag.length + 1))).slice(0, n);

describe('what the reviewers are shown', () => {
  const judge = (finding: string, quote: string | undefined, passages: any[], ask: any, room = 6000) =>
    require('../../../src/knowledge/audit').judgeFinding({ finding, uncertainty: '', evidence: quote ? [{ quote }] : [] }, passages, { ask, strict: false, room });
  const QUOTE = 'the late-filing penalty is five percent each month';
  const long = [
    { text: filler(5000, 'alpha'), page: 1, pageEnd: 1 }, { text: filler(5000, 'beta'), page: 2, pageEnd: 2 },
    { text: `${filler(2500, 'gamma')} ${QUOTE} ${filler(2500, 'delta')}`, page: 3, pageEnd: 3 },
  ];

  it('shows the passage around the quote when the original is too long, says it is an excerpt, and never rejects on an excerpt alone', async () => {
    installNativeBoundary({ fs: true });
    const seen: string[] = [];
    const out = await require('../../../src/knowledge/audit').judgeFinding(
      { finding: 'The late-filing penalty is five percent each month.', uncertainty: '', evidence: [{ quote: QUOTE }] }, long,
      { ask: async (_s: string, user: string) => { seen.push(user); return UNSUPPORTED; }, strict: true, room: 6000 },
    );
    expect(seen.length).toBeGreaterThanOrEqual(3);
    for (const user of seen) { expect(user).toContain(QUOTE); expect(user).toContain('excerpts only'); expect(user.length).toBeLessThan(8500); }
    expect(out.decision).toBe('needs-review'); // all three said unsupported, but they saw an excerpt
    expect(out.reason).toMatch(/Only an excerpt of the original could be read/);
  });

  it('shows the whole original, unlabelled, when it fits', async () => {
    installNativeBoundary({ fs: true });
    const seen: string[] = [];
    const out = await judge('The late-filing penalty is five percent each month.', QUOTE, [long[2]], async (_s: string, user: string) => { seen.push(user); return SUPPORTED; }, 9000);
    expect(seen[0]).toMatch(/\nORIGINAL:\n/);
    expect(seen[0]).not.toContain('excerpts only');
    expect(out.decision).toBe('approved');
  });

  it('says it could not check, and asks nothing, when the original is too long and there is no quote to find its place', async () => {
    installNativeBoundary({ fs: true });
    let asked = 0;
    const out = await judge('A claim with no quote.', undefined, long, async () => { asked++; return SUPPORTED; });
    expect(out).toMatchObject({ decision: 'deferred', verdict: 'no-answer' });
    expect(out.reason).toMatch(/too long to read at once/);
    expect(asked).toBe(0);
  });
});

describe('numbers', () => {
  it('treats 25% and 25 percent as the same number, and still catches a different one', () => {
    const { numbersMissingFrom } = require('../../../src/knowledge/quote');
    expect(numbersMissingFrom('A 25% penalty applies.', 'The penalty is 25 percent of the tax.')).toEqual([]);
    expect(numbersMissingFrom('The penalty is 25 percent.', 'A 25% penalty applies.')).toEqual([]);
    expect(numbersMissingFrom('A 50% penalty applies.', 'The penalty is 25 percent.')).toEqual(['50']);
  });
});

describe('a reviewer that cannot be read', () => {
  it('is asked once more; if it still cannot be read the finding is left alone, not counted as a failed review', async () => {
    installNativeBoundary({ fs: true });
    const { judgeFinding } = require('../../../src/knowledge/audit');
    const passage = [{ text: 'The Example Act sets a penalty of 5 percent for each month a return is late.', page: 1, pageEnd: 1 }];
    const f = { finding: 'The Example Act sets a penalty of 5 percent for each month a return is late.', uncertainty: '', evidence: [{ quote: 'penalty of 5 percent for each month' }] };
    let skepticAsks = 0;
    const flaky = async (system: string) => { if (!system.includes('skeptical')) return SUPPORTED; skepticAsks++; return skepticAsks === 1 ? 'garbled' : SUPPORTED; };
    expect((await judgeFinding(f, passage, { ask: flaky, strict: true })).decision).toBe('approved'); // the retry worked
    expect(skepticAsks).toBe(2);
    const broken = await judgeFinding(f, passage, { ask: async (system: string) => (system.includes('skeptical') ? 'garbled' : SUPPORTED), strict: true });
    expect(broken).toMatchObject({ decision: 'deferred', verdict: 'no-answer' });
    expect(broken.reason).toMatch(/Only 2 of 3 reviewers/);
  });
});

describe('a finding that cannot be checked', () => {
  const sentence = (page: number, k: number) => `The court held in part ${page}.${k} that the penalty of $${1000 + page * 7 + k} was owed for the year 20${10 + (page % 9)}.`;
  const pages = Array.from({ length: 10 }, (_p, i) => Array.from({ length: 18 }, (_l, k) => sentence(i + 1, k)).join(' '));

  it('keeps its status, is counted as not checkable, and is not queued when the original is gone', async () => {
    const boundary = installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
    boundary.fs!.seedFile('/picked/case.pdf', 2 * 1024 * 1024);
    const { NativeModules } = require('react-native');
    NativeModules.PDFExtractorModule = { pageCount: async () => pages.length, extractPages: async (_p: string, s: number, c: number) => pages.slice(s, s + c) };
    const docs = require('../../../src/knowledge/documents');
    const study = require('../../../src/knowledge/study');
    const cycles = require('../../../src/knowledge/cycles');
    const audit = require('../../../src/knowledge/audit');
    const storage = require('../../../src/knowledge/storage');
    const { doc } = await docs.importPdf({ uri: 'file:///picked/case.pdf', name: 'Tax Court Cases.pdf' });
    const ask = async (system: string, user: string) => {
      if (system.startsWith('You are studying')) { const s = (user.match(/The court held in part [\d.]+ that the penalty of \$\d+ was owed for the year 20\d\d\./) ?? [''])[0]; return s ? JSON.stringify([{ question: 'What was owed?', finding: s, quote: s.slice(0, 60), uncertainty: '', confidence: 0.8, basis: 'observed' }]) : '[]'; }
      return SUPPORTED;
    };
    const outcome = await study.studyDocument(doc.sourceId, { ask, audit: false });
    const before = await cycles.searchFindings({ agentId: outcome.agentId, limit: 500 });
    expect(before.length).toBeGreaterThan(3);
    // The original text is gone from the phone (a removed copy, or an import without the originals).
    await storage.removeTree(storage.P.chunksDir((await docs.getDocument(doc.sourceId)).hash));
    const result = await audit.runAudit(outcome.agentId, { ask, limit: 50, oneIn: 1 });
    expect(result.checked).toBe(0);
    expect(result.deferred).toBe(before.length); // counted, not silently dropped
    const after = await cycles.searchFindings({ agentId: outcome.agentId, limit: 500 });
    expect(after.map((f: any) => `${f.recordId}:${f.status}`).sort()).toEqual(before.map((f: any) => `${f.recordId}:${f.status}`).sort()); // nothing changed
    expect(after.every((f: any) => f.review.manager !== 'deferred')).toBe(true); // and no review was written
  });
});
