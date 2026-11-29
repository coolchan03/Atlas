/**
 * "Learn this big task" from a chat in one step: the AI calls learn_task, the person is asked, and on yes Atlas makes a subject, sets the
 * task and starts the real learning cycle. The model is the device boundary: here none is loaded, so the cycle starts and stops with a
 * readable problem, which is how we know it started.
 */
import { Alert } from 'react-native';
import { installRealSqlite } from '../../harness/sqliteFake';

jest.mock('../../../src/services/llm', () => ({
  llmService: {
    isModelLoaded: () => true, isCurrentlyGenerating: () => false, getPerformanceSettings: () => ({ contextLength: 8192 }),
    generateResponse: async () => { throw new Error('No model is loaded'); },
  },
}));
jest.mock('../../../src/services/activeModelService', () => ({ activeModelService: { loadTextModel: jest.fn() } }));
jest.mock('../../../src/services/rag', () => ({ ragService: { searchProject: jest.fn(async () => ({ chunks: [] })), indexDocument: jest.fn() } }));

const answer = (button: string) => jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.find((b) => b.text === button)?.onPress?.(); });
const TASK = 'Learn federal tax research for the REG exam so you can answer my questions with citations';

function load() {
  installRealSqlite();
  return { tools: require('../../../src/services/tools'), store: require('../../../src/learning/store').useLearningStore, engine: require('../../../src/learning/engine') };
}
const run = (tools: any, args: Record<string, unknown>, projectId?: string) => tools.executeToolCall({ name: 'learn_task', arguments: args, context: { projectId } });

beforeEach(() => { jest.resetModules(); jest.restoreAllMocks(); });

it('asks first, and does nothing when the person says no', async () => {
  const { tools, store } = load();
  const alert = answer('Deny');
  const r = await run(tools, { task: TASK });
  expect(alert).toHaveBeenCalledWith('Start learning this?', expect.stringContaining('federal tax research'), expect.anything(), expect.anything());
  expect(r.error).toBeUndefined();
  expect(r.content).toMatch(/chose not to start it/);
  expect(store.getState().experts).toHaveLength(0);
});

it('on yes, makes a subject from the task, sets it and starts the real learning cycle', async () => {
  const { tools, store, engine } = load();
  answer('Start');
  const r = await run(tools, { task: TASK }, 'project-7');
  expect(r.error).toBeUndefined();
  expect(r.content).toMatch(/Learning started on "Federal tax research REG"/);
  const [subject] = store.getState().experts;
  expect(subject.name).toBe('Federal tax research REG');
  expect(store.getState().getConfig(subject.id)).toMatchObject({ topic: TASK, projectId: 'project-7', mode: 'keep' });
  await new Promise((resolve) => setTimeout(resolve, 50)); // the cycle runs on after the tool returns
  expect(store.getState().events.some((e: any) => e.agentId === subject.id && e.title === 'Learning started')).toBe(true);
  expect(engine.isLearning()).toBe(false); // it stopped, with the problem written to its log
});

it('refuses a task that is too vague to learn', async () => {
  const { tools, store } = load();
  const alert = answer('Start');
  const r = await run(tools, { task: 'tax stuff' });
  expect(r.error).toMatch(/Describe the task/);
  expect(alert).not.toHaveBeenCalled();
  expect(store.getState().experts).toHaveLength(0);
});
