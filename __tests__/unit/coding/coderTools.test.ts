/** The Coder's newer tools: code search, its tool list, tests that run in the shell, and a work plan that counts as a plan. */
import { searchFiles, matcherFor, MAX_HITS } from '../../../src/coding/searchCode';
import { gateCodingTools, CODER_AGENT_ID } from '../../../src/coding/codingChat';
import { runCodingTests } from '../../../src/coding/sandboxTestRunner';
import { answerApprovalPrompt } from '../../helpers/answerApprovalPrompt';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { useToolKillSwitch } from '../../../src/services/tools/killSwitch';
import { useShellPolicy } from '../../../src/services/tools/shellPolicy';
import { runWorkPlanTool } from '../../../src/plans/workPlan';
import { hasPlan } from '../../../src/coding/bigTaskPlan';

const repo = [
  { path: 'src/cart.ts', text: 'export function total(xs: number[]) {\n  return xs.reduce((a, b) => a + b, 0);\n}\n' },
  { path: 'src/view.tsx', text: 'import { total } from "./cart";\nconst label = `Total: ${total(items)}`;\n' },
  { path: 'README.md', text: 'Call Total() to sum.\n' },
];

describe('search_code', () => {
  it('lists each matching line as path:line: text', () => {
    const out = searchFiles(repo, 'total(');
    expect(out).toContain('3 matches for "total("');
    expect(out).toContain('src/cart.ts:1: export function total(xs: number[]) {');
    expect(out).toContain('src/view.tsx:2:');
    expect(out).toContain('README.md:1:');
  });

  it('narrows by case and by path, and takes regular expressions', () => {
    expect(searchFiles(repo, 'Total', { caseSensitive: true })).toContain('2 matches');
    expect(searchFiles(repo, 'total', { pathFilter: '.tsx' })).toContain('2 matches');
    expect(searchFiles(repo, '^export\\s+function', { regex: true })).toContain('1 match for');
    expect(searchFiles(repo, 'nothing like this')).toBe('No line in 3 files matches "nothing like this".');
  });

  it('treats text as text unless asked, refuses a broken pattern and an empty query', () => {
    expect(matcherFor('a.b').test('axb')).toBe(false);
    expect(() => matcherFor('(', { regex: true })).toThrow('not a valid regular expression');
    expect(() => searchFiles(repo, '  ')).toThrow('Say what text');
  });

  it('shows at most MAX_HITS lines and says how many more there are', () => {
    const big = [{ path: 'a.txt', text: Array.from({ length: MAX_HITS + 5 }, () => 'hit').join('\n') }];
    const out = searchFiles(big, 'hit');
    expect(out.split('\n').filter((l) => l.startsWith('a.txt:')).length).toBe(MAX_HITS);
    expect(out).toContain('5 more matches not shown');
  });
});

it('gives the Coder code search and the shell, and keeps coding tools from other agents', () => {
  const coder = gateCodingTools([], { agentId: CODER_AGENT_ID });
  expect(coder).toEqual(expect.arrayContaining(['search_code', 'run_shell', 'coding_task', 'manage_document', 'create_web_page', 'reverse_engineer', 'capture_api']));
  expect(coder).not.toContain('read_file');
  expect(gateCodingTools(['coding_task', 'calculator'], { agentId: 'writer' })).toEqual(['calculator']);
  // run_shell and capture_api are coding tools too: a non-Coder chat with the Computer commands group does not get them.
  expect(gateCodingTools(['run_shell', 'capture_api', 'calculator'], { agentId: 'writer' })).toEqual(['calculator']);
  expect(gateCodingTools(['run_shell', 'capture_api'], null)).toEqual([]);
});

describe('tests a coding task runs', () => {
  const g = globalThis as { atlasHost?: unknown };
  const run = jest.fn();
  beforeEach(() => {
    run.mockReset();
    g.atlasHost = { shell: { run } };
    useToolApprovals.setState({ allowedByChat: { chat: ['run_shell'] } });
    useToolKillSwitch.setState({ engaged: false } as never);
    useShellPolicy.setState({ mode: 'ask' });
  });
  afterEach(() => { delete g.atlasHost; });

  it('passes when the project\'s own test command exits with code 0, and fails otherwise', async () => {
    run.mockResolvedValueOnce({ code: 0, output: '3 passed' });
    await expect(runCodingTests('npm test', 'chat')).resolves.toEqual({ passed: true, output: 'Exit code 0.\n3 passed' });
    run.mockResolvedValueOnce({ code: 1, output: 'FAIL cart.test.ts' });
    const failed = await runCodingTests('npm test', 'chat');
    expect(failed.passed).toBe(false);
    expect(failed.output).toContain('FAIL cart.test.ts');
  });

  it('runs no command in a chat where commands were not allowed, or with the kill switch on', async () => {
    await Promise.all([expect(runCodingTests('npm test', 'other')).rejects.toThrow('did not run'), answerApprovalPrompt('deny')]);
    await Promise.all([expect(runCodingTests('npm test', undefined)).rejects.toThrow('did not run'), answerApprovalPrompt('deny')]);
    useToolKillSwitch.setState({ engaged: true } as never);
    await expect(runCodingTests('npm test', 'chat')).rejects.toThrow('kill switch');
    expect(run).not.toHaveBeenCalled();
  });

  it('keeps the shell policy: turned off means the test fails without running', async () => {
    useShellPolicy.setState({ mode: 'deny' });
    const out = await runCodingTests('npm test', 'chat');
    expect(out.passed).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });
});

it('counts a saved work plan as the plan a big coding job needs', async () => {
  expect(hasPlan('plan-chat')).toBe(false);
  await runWorkPlanTool({ action: 'set', goal: 'Build the shop site', steps: 'Pages\nCart\nCheckout' }, { conversationId: 'plan-chat' });
  expect(hasPlan('plan-chat')).toBe(true);
});

it('still counts a saved work plan after a restart, but not one whose steps are all done', () => {
  const { usePlanStore } = require('../../../src/plans/workPlan');
  usePlanStore.setState({ plans: {
    open: { goal: 'Shop', steps: [{ text: 'Cart', done: false }], notes: [], updatedAt: 1 },
    finished: { goal: 'Blog', steps: [{ text: 'Posts', done: true }], notes: [], updatedAt: 1 },
  } });
  expect(hasPlan('open')).toBe(true);
  expect(hasPlan('finished')).toBe(false);
  expect(hasPlan('none')).toBe(false);
});
