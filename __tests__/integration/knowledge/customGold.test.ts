/**
 * The person's own approve and reject decisions become test cases for the reviewer, and the scoring counts its progress case by case.
 * Real stores and file system; the model is the only fake.
 */
import { installNativeBoundary, GB } from '../../harness/nativeBoundary';

beforeEach(() => { jest.resetModules(); });

const SUPPORTED = 'VERDICT: SUPPORTED\nREASON: ok\nMISSING: none\nCONFIDENCE: 0.9';
const sentence = (page: number, k: number) => `The court held in part ${page}.${k} that the penalty of $${1000 + page * 7 + k} was owed for the year 20${10 + (page % 9)}.`;
const pages = Array.from({ length: 10 }, (_p, i) => Array.from({ length: 18 }, (_l, k) => sentence(i + 1, k)).join(' '));

async function studied() {
  const boundary = installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
  boundary.fs!.seedFile('/picked/case.pdf', 2 * 1024 * 1024);
  const { NativeModules } = require('react-native');
  NativeModules.PDFExtractorModule = { pageCount: async () => pages.length, extractPages: async (_p: string, s: number, c: number) => pages.slice(s, s + c) };
  const docs = require('../../../src/knowledge/documents');
  const study = require('../../../src/knowledge/study');
  const cycles = require('../../../src/knowledge/cycles');
  const { doc } = await docs.importPdf({ uri: 'file:///picked/case.pdf', name: 'Tax Court Cases.pdf' });
  const ask = async (system: string, user: string) => {
    if (system.startsWith('You are studying')) { const s = (user.match(/The court held in part [\d.]+ that the penalty of \$\d+ was owed for the year 20\d\d\./) ?? [''])[0]; return s ? JSON.stringify([{ question: 'What was owed?', finding: s, quote: s.slice(0, 60), uncertainty: '', confidence: 0.8, basis: 'observed' }]) : '[]'; }
    return SUPPORTED;
  };
  const outcome = await study.studyDocument(doc.sourceId, { ask, audit: false });
  return { findings: await cycles.searchFindings({ agentId: outcome.agentId, limit: 500 }), controller: require('../../../src/knowledge/controller'), gold: require('../../../src/knowledge/goldSet'), custom: require('../../../src/knowledge/customGold') };
}

it('turns an approval into an "approve" case and a rejection into a "send to a person" case, with the passage around the quote', async () => {
  const { findings, controller, gold, custom } = await studied();
  expect(custom.useCustomGold.getState().cases).toHaveLength(0);
  expect(gold.allCases()).toHaveLength(gold.GOLD_CASES.length);
  await controller.decide(findings[0].recordId, 'approved');
  await controller.decide(findings[1].recordId, 'rejected');
  const mine = custom.useCustomGold.getState().cases;
  expect(mine).toHaveLength(2);
  expect(mine[0]).toMatchObject({ id: `mine-${findings[0].recordId}`, expected: 'approve', why: 'you approved this finding', finding: findings[0].finding });
  expect(mine[0].original).toContain(findings[0].evidence[0].quote);
  expect(mine[0].original.length).toBeLessThanOrEqual(2500);
  expect(mine[1]).toMatchObject({ expected: 'review', why: 'you rejected this finding' });
  expect(gold.allCases()).toHaveLength(gold.GOLD_CASES.length + 2);
  // Deciding the same finding again replaces its case instead of adding a second one.
  await controller.decide(findings[0].recordId, 'rejected');
  expect(custom.useCustomGold.getState().cases).toHaveLength(2);
  expect(custom.useCustomGold.getState().cases.find((c: any) => c.id === `mine-${findings[0].recordId}`).expected).toBe('review');
});

it('scores the person\'s own cases with the built-in ones, and counts each case as it is scored', async () => {
  const { findings, controller, gold } = await studied();
  await controller.decide(findings[0].recordId, 'approved');
  const ticks: number[] = [];
  let n = 0;
  const score = await gold.scoreReviewer({ ask: async () => SUPPORTED, onCase: () => ticks.push(++n) });
  expect(ticks).toHaveLength(gold.GOLD_CASES.length + 1);
  expect(score.results.map((r: any) => r.id)).toContain(`mine-${findings[0].recordId}`);
  expect(score.results.find((r: any) => r.id === `mine-${findings[0].recordId}`)).toMatchObject({ expected: 'approve', got: 'approve' }); // a faithful finding, approved
});

it('writes an audit report from what is stored: counts, what failed, what waits for a person, and how good the reviewer has been', async () => {
  const { findings, gold } = await studied();
  const audit = require('../../../src/knowledge/audit');
  const { auditReportMarkdown } = require('../../../src/knowledge/auditReport');
  const agentId = findings[0].agentId;
  const PARTIAL = 'VERDICT: PARTIAL\nREASON: The year is not in the original.\nMISSING: the year\nCONFIDENCE: 0.8';
  await audit.runAudit(agentId, { ask: async () => PARTIAL, limit: 5, oneIn: 1 });
  await gold.measureReviewer({ ask: async () => SUPPORTED, label: 'current', runs: 1 });
  const report = await auditReportMarkdown(agentId);
  expect(report).toMatch(/^# Knowledge audit:/);
  expect(report).toContain(`${findings.length} findings in all`);
  expect(report).toMatch(/Needs a person: 5 \(/);
  expect(report).toMatch(/Re-read against the original text: 5 findings/);
  expect(report).toMatch(/Waiting for a person \(5\)/);
  expect(report).toMatch(/Why: The panel did not agree\./);
  expect(report).toMatch(/Documents that failed a sample\nNone so far\./);
  expect(report).toMatch(/current: right on 5 of 10, 5 wrongly approved/);
  expect(report).toMatch(/no part of this report was written by the AI/);
});

it('says so on screen when the phone has no share sheet, instead of failing silently', async () => {
  const { findings, controller } = await studied();
  jest.spyOn(require('react-native').Share, 'share').mockRejectedValue(new Error('ShareModule should be registered on Android.'));
  await controller.shareAuditReport(findings[0].agentId);
  expect(controller.useKnowledgeStatus.getState().lastError).toMatch(/The report could not be shared: ShareModule should be registered/);
});

