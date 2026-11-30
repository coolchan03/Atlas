/**
 * The skill that fits a learning task becomes the learner's method and the judge's checklist. Real learning cycle and database; only
 * the model and the document search are faked, at their boundaries, and the fake records what each role was told.
 */
import { installRealSqlite } from '../../harness/sqliteFake';

const MANUAL = 'Section 6662 sets an accuracy-related penalty of 20 percent of the underpayment. The penalty does not apply when there was reasonable cause.';
let mockTold: { learner: string[]; judge: string[] };
jest.mock('../../../src/services/llm', () => ({
  llmService: {
    isModelLoaded: () => true, isCurrentlyGenerating: () => false, getPerformanceSettings: () => ({ contextLength: 8192 }),
    generateResponse: async (messages: Array<{ role: string; content: string }>) => mockReply(messages[0].content, messages[1].content),
  },
}));
jest.mock('../../../src/services/activeModelService', () => ({ activeModelService: { loadTextModel: jest.fn() } }));
jest.mock('../../../src/services/rag', () => ({
  ragService: { searchProject: jest.fn(async () => ({ chunks: [{ name: 'Penalty guide', content: MANUAL, doc_id: 1 }] })), indexDocument: jest.fn() },
}));

const AGENT = '__no-agent__';
const reportCount = (user: string) => (user.match(/^REPORT \d+/gm) ?? []).length;
function mockReply(system: string, user: string): string {
  if (system.startsWith('You plan how to become an expert')) return 'Q: What is the accuracy-related penalty rate?\nQ: When does the penalty not apply?';
  if (system.startsWith('You are the judge. You check that study questions')) return '1: APPROVE\n2: APPROVE';
  if (/You are (a strict but fair|a fair) judge/.test(system)) { mockTold.judge.push(system); return Array.from({ length: reportCount(user) }, (_, i) => `${i + 1}: PASS 8/10 | FACTS 9 | CITES 9 | COMPLETE 7 | RELEVANT 9 | LOGIC 8 | CLEAR 8 - matches the guide`).join('\n'); }
  if (system.startsWith('You answer only from the notes')) return 'The penalty is 20 percent of the underpayment.';
  if (system.startsWith('You are the manager')) return 'STATUS: ON TRACK\nDIRECTION: keep going\nJUDGE NOTE: fine\nDROP: none\nADD: none\nLESSON: Cite the section.';
  mockTold.learner.push(system);
  return 'ANSWER: The penalty is 20 percent of the underpayment. [1]\nKEY POINTS:\n- It does not apply with reasonable cause. [1]';
}

function run(topic: string) {
  installRealSqlite();
  mockTold = { learner: [], judge: [] };
  const engine = require('../../../src/learning/engine');
  const { useLearningStore } = require('../../../src/learning/store');
  useLearningStore.getState().setConfig(AGENT, { topic, projectId: 'p1', mode: 'keep', continuous: false, useLibrary: false, useWeb: false, bankSize: 2, reportsPerJudge: 2, judgesPerManager: 1 });
  return engine.startLearning(AGENT).then(() => useLearningStore.getState().events.filter((e: any) => e.agentId === AGENT).map((e: any) => e.title));
}

beforeEach(() => jest.resetModules());

it('a tax research task is studied by the tax-research method, and the judge also checks the citations against the sources', async () => {
  const titles = await run('Federal tax research for the REG exam');
  expect(titles).toContain('Working by the method "cpa-tax-research"');
  expect(mockTold.learner.length).toBeGreaterThan(0);
  for (const system of mockTold.learner) {
    expect(system).toMatch(/METHOD for this kind of task \(the skill "cpa-tax-research"\)/);
    expect(system).toMatch(/authority in this order of weight|order of weight/);
    expect(system).toMatch(/the sources decide what is true/);
  }
  expect(mockTold.judge.length).toBeGreaterThan(0);
  for (const system of mockTold.judge) {
    expect(system).toMatch(/told to follow the skill "cpa-tax-research"/);
    expect(system).toMatch(/Check every case, section, ruling or citation the report names against the sources it had/);
  }
});

it('a task no skill fits is studied as before, with no method added', async () => {
  const titles = await run('Safe drinking water');
  expect(titles.some((t: string) => t.startsWith('Working by the method'))).toBe(false);
  for (const system of [...mockTold.learner, ...mockTold.judge]) expect(system).not.toMatch(/METHOD for this kind of task|told to follow the skill/);
});
