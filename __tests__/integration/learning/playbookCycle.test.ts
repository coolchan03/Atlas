/**
 * The playbook in the running cycle: the judge's and manager's lessons are kept as scored bullets, the learner is shown them on the
 * next run, and the judge's verdict credits the lessons that report used. Only the model and the search are faked.
 */
import { installRealSqlite } from '../../harness/sqliteFake';

const MANUAL = 'Boil water for one minute to make it safe. Let boiled water cool before drinking it.';

/** The scripted model: answers each role the way a small model would, keyed by what the prompt asks of it. */
let mockReplies: (system: string, user: string) => string;
jest.mock('../../../src/services/llm', () => ({
  llmService: {
    isModelLoaded: () => true,
    isCurrentlyGenerating: () => false,
    getPerformanceSettings: () => ({ contextLength: 8192 }),
    generateResponse: async (messages: Array<{ role: string; content: string }>) => mockReplies(messages[0].content, messages[1].content),
  },
}));
jest.mock('../../../src/services/activeModelService', () => ({ activeModelService: { loadTextModel: jest.fn() } }));
jest.mock('../../../src/services/rag', () => ({
  ragService: { searchProject: jest.fn(async () => ({ chunks: [{ name: 'Water manual', content: MANUAL, doc_id: 1 }] })), indexDocument: jest.fn() },
}));

const AGENT = '__no-agent__';
const reportCount = (user: string) => (user.match(/^REPORT \d+/gm) ?? []).length;

const happyModel = (judgeDims = 'FACTS 9 | CITES 9 | COMPLETE 7 | RELEVANT 9 | LOGIC 8 | CLEAR 8'): typeof mockReplies => (system, user) => {
  if (system.startsWith('You plan how to become an expert')) return 'Q: How long should water be boiled to make it safe?\nQ: What should you do with boiled water before drinking it?';
  if (system.startsWith('You are the judge. You check that study questions')) return '1: APPROVE\n2: APPROVE';
  if (/You are (a strict but fair|a fair) judge/.test(system)) {
    return `${Array.from({ length: reportCount(user) }, (_, i) => `${i + 1}: PASS 8/10 | ${judgeDims} - matches the manual`).join('\n')}\nLESSON: Check every number against the cited passage.`;
  }
  if (system.startsWith('You answer only from the notes')) return 'Boil the water for one minute to make it safe, then let it cool before drinking it.';
  if (system.startsWith('You are the manager')) return 'STATUS: ON TRACK\nDIRECTION: keep going\nJUDGE NOTE: fine\nDROP: none\nADD: none\nLESSON: Check every number against the cited passage.';
  // The learner's report, written from the numbered source it was given.
  return 'ANSWER: Boil the water for one minute to make it safe. [1]\nKEY POINTS:\n- Let boiled water cool before drinking it. [1]';
};

function load() {
  installRealSqlite();
  const engine = require('../../../src/learning/engine');
  const store = require('../../../src/learning/store');
  const ledger = require('../../../src/learning/knowledgeDb');
  const { MasteryStore } = require('../../../src/learning/masteryStore');
  const { MemoryLedger } = require('../../../src/learning/memoryLedger');
  store.useLearningStore.getState().setConfig(AGENT, { topic: 'Safe drinking water', projectId: 'p1', mode: 'keep', continuous: false, useLibrary: false, useWeb: false, bankSize: 2, reportsPerJudge: 2, judgesPerManager: 1 });
  return { engine, store: store.useLearningStore, db: ledger.learningKnowledgeDb, mastery: new MasteryStore(ledger.learningKnowledgeDb), memory: new MemoryLedger(ledger.learningKnowledgeDb) };
}

it('keeps lessons as a scored playbook, shows them to the learner next time and credits them from the verdict', async () => {
  const prompts: string[] = [];
  mockReplies = (system, user) => { prompts.push(user); return happyModel()(system, user); };
  const { engine, db } = load();
  const { Playbook } = require('../../../src/learning/playbook');
  const book = new Playbook(db);
  await engine.startLearning(AGENT);
  const kept = book.list('Safe drinking water', { subjectId: AGENT });
  // The judge and the manager said the same lesson: it is kept once, with the repeat counted as a vote.
  expect(kept.filter((b: any) => /Check every number/.test(b.text))).toHaveLength(1);
  const lesson = kept.find((b: any) => /Check every number/.test(b.text));
  expect(lesson.helpful).toBeGreaterThanOrEqual(1);

  // The next run shows the learner the lesson, and the passing verdict credits it.
  prompts.length = 0;
  const before = book.get(lesson.id, AGENT).helpful;
  const store = require('../../../src/learning/store').useLearningStore;
  store.getState().patch(AGENT, { bank: store.getState().get(AGENT).bank.map((b: any) => ({ ...b, status: 'approved', tries: 0 })) });
  await engine.startLearning(AGENT);
  expect(prompts.some((p) => p.includes('PLAYBOOK') && p.includes('Check every number'))).toBe(true);
  expect(book.get(lesson.id, AGENT).helpful).toBeGreaterThan(before);
  expect(book.get(lesson.id, AGENT).uses).toBeGreaterThan(0);
});

it('keeps a failed report\'s reason as a mistake to avoid', async () => {
  mockReplies = (system, user) => {
    if (/You are (a strict but fair|a fair) judge/.test(system)) return Array.from({ length: reportCount(user) }, (_, i) => `${i + 1}: FAIL 3/10 | FACTS 2 | CITES 3 | COMPLETE 5 | RELEVANT 8 | LOGIC 5 | CLEAR 7 - the boiling time is wrong, the manual says one minute`).join('\n');
    return happyModel()(system, user);
  };
  const { engine, db } = load();
  const { Playbook } = require('../../../src/learning/playbook');
  await engine.startLearning(AGENT);
  const pitfalls = new Playbook(db).list('Safe drinking water', { subjectId: AGENT }).filter((b: any) => b.kind === 'pitfall');
  expect(pitfalls.length).toBeGreaterThanOrEqual(1);
  expect(pitfalls[0]).toMatchObject({ source: 'failure' });
});

it('credits the lessons a report used when the person says it worked in real life, once, without verifying any fact', async () => {
  mockReplies = happyModel();
  const { engine, db, store, memory } = load();
  const { Playbook } = require('../../../src/learning/playbook');
  const { recordReportOutcome } = require('../../../src/learning/reportOutcome');
  const book = new Playbook(db);
  await engine.startLearning(AGENT);
  store.getState().patch(AGENT, { bank: store.getState().get(AGENT).bank.map((b: any) => ({ ...b, status: 'approved', tries: 0 })) });
  await engine.startLearning(AGENT);
  const report = store.getState().get(AGENT).reportLog.find((r: any) => r.playbookIds?.length);
  expect(report).toBeDefined();
  const [lessonId] = report.playbookIds;
  const before = book.get(lessonId, AGENT).helpful;
  const statusesBefore = JSON.stringify(db.sql('SELECT id, status FROM atlas_claims ORDER BY id').rows);

  expect(recordReportOutcome(AGENT, report.id, { topic: 'Safe drinking water', worked: true, note: 'Used it on the camping trip.' })).toBe(true);
  expect(book.get(lessonId, AGENT).helpful).toBe(before + 1);
  expect(memory.recentExperience('Safe drinking water', 10, AGENT).some((e: any) => e.outcome === 'worked in practice')).toBe(true);
  expect(store.getState().get(AGENT).reportLog.find((r: any) => r.id === report.id).outcome).toMatchObject({ worked: true });
  // One outcome per report, and the facts stay exactly as reviewed.
  expect(recordReportOutcome(AGENT, report.id, { topic: 'Safe drinking water', worked: true })).toBe(false);
  expect(book.get(lessonId, AGENT).helpful).toBe(before + 1);
  expect(JSON.stringify(db.sql('SELECT id, status FROM atlas_claims ORDER BY id').rows)).toBe(statusesBefore);
});

it('studies a question the manager adds only after the judge approves it, as Example Advisory requires', async () => {
  const questionReviews: string[] = [];
  mockReplies = (system, user) => {
    if (system.startsWith('You are the manager')) return 'STATUS: ON TRACK\nDIRECTION: keep going\nJUDGE NOTE: fine\nDROP: none\nADD: How long should boiled water cool before drinking it safely?\nADD: How long should water be boiled at high altitude to be safe?\nLESSON: none';
    if (system.startsWith('You are the judge. You check that study questions')) {
      questionReviews.push(user);
      if (user.includes('The manager wants to add')) return '1: APPROVE\n2: REJECT - the manual says nothing about altitude';
    }
    return happyModel()(system, user);
  };
  const { engine, store } = load();
  await engine.startLearning(AGENT);
  const bank = store.getState().get(AGENT).bank;
  expect(questionReviews.some((u) => u.includes('The manager wants to add'))).toBe(true);
  expect(bank.find((b: any) => /cool before drinking/.test(b.q)).status).toMatch(/approved|answered|uncertain/);
  expect(bank.find((b: any) => /high altitude/.test(b.q))).toMatchObject({ status: 'rejected', reason: expect.stringMatching(/altitude/) });
});
