/**
 * How coding_task reads and writes the project's files: it shows the model the files the task names, retries an exact edit that
 * did not match, stops when a write is declined, holds an unattended run's files instead of writing them, and writes into the
 * work folder in a Windows coding chat. Fakes sit at the device boundary only: the model call and the file calls.
 */
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { runCodingTask, pathsInTask, currentFilesBlock } from '../../../src/coding/codingTool';
import { listHeldChanges } from '../../../src/coding/dependencyGate';
import { useWorkFolder } from '../../../src/coding/workFolder';
import { useChatStore } from '../../../src/stores/chatStore';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => ({
  readFile: jest.fn(),
  readWholeText: jest.fn(),
  writeFile: jest.fn(),
  readBudget: () => 6000,
}));

const files = new Map<string, string>();
const model = completeSmallTask as jest.Mock;
const promptOf = (call: number): string => model.mock.calls[call][0][0].content;

beforeEach(() => {
  jest.clearAllMocks();
  files.clear();
  (DT.readFile as jest.Mock).mockImplementation(async (p: string) => files.get(p) ?? `File not found: ${p}`);
  (DT.readWholeText as jest.Mock).mockImplementation(async (p: string) => files.get(p) ?? null);
  (DT.writeFile as jest.Mock).mockImplementation(async (p: string, c: string) => { files.set(p, c); return `Wrote ${p}`; });
});

describe('the files a task names', () => {
  it('finds paths in the task text, without links or node_modules', () => {
    expect(pathsInTask('Fix the total in src/cart.ts and update ./README.md, see https://x.io/a.js and node_modules/a/b.js'))
      .toEqual(['src/cart.ts', 'README.md']);
  });

  it('shows each file as it is now, within the budget, and leaves out files that do not exist', async () => {
    const read = async (p: string) => (p === 'a.ts' ? 'x'.repeat(1000) : null);
    const block = await currentFilesBlock(['a.ts', 'missing.ts'], read, 600);
    expect(block).toContain('--- a.ts (as it is now)');
    expect(block).toContain('the rest of the file is not shown');
    expect(block).not.toContain('missing.ts');
    expect(await currentFilesBlock(['missing.ts'], read, 600)).toBe('');
  });

  it('puts the current text of a named file in the coding prompt', async () => {
    files.set('src/cart.ts', 'export const total = (xs: number[]) => xs.length;');
    model.mockResolvedValue(JSON.stringify({ files: [{ path: 'src/cart.ts', content: 'export const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);', summary: 'Sums.' }] }));
    await runCodingTask('Make total in src/cart.ts add the numbers');
    expect(promptOf(0)).toContain('xs.length');
  });
});

it('edits a long file from its whole text, so nothing past the first page is lost', async () => {
  const long = `${'// line\n'.repeat(3000)}export const end = 1;\n`;
  files.set('src/big.ts', long);
  model.mockResolvedValue(JSON.stringify({ files: [{ path: 'src/big.ts', edits: [{ old: 'export const end = 1;', new: 'export const end = 2;' }], summary: 'Bumps end.' }] }));
  await runCodingTask('Set end to 2 in src/big.ts');
  expect(files.get('src/big.ts')).toBe(long.replace('end = 1', 'end = 2'));
});

it('sends an edit that did not match back once with the file as it is, and writes the second try', async () => {
  files.set('src/a.ts', 'const greeting = "hi";\n');
  model
    .mockResolvedValueOnce(JSON.stringify({ files: [{ path: 'src/a.ts', edits: [{ old: 'const greet = "hi";', new: 'const greet = "hello";' }], summary: '' }] }))
    .mockResolvedValueOnce(JSON.stringify({ files: [{ path: 'src/a.ts', edits: [{ old: 'const greeting = "hi";', new: 'const greeting = "hello";' }], summary: 'Says hello.' }] }));
  const reply = await runCodingTask('Say hello');
  expect(model).toHaveBeenCalledTimes(2);
  expect(promptOf(1)).toContain('could not be applied');
  expect(promptOf(1)).toContain('const greeting = "hi";');
  expect(files.get('src/a.ts')).toBe('const greeting = "hello";\n');
  expect(reply).toContain('src/a.ts');
});

it('stops and says so when the person declines a write, instead of reporting it written', async () => {
  (DT.writeFile as jest.Mock).mockImplementation(async (p: string, c: string) => {
    if (p === 'src/b.ts') return 'The user declined writing src/b.ts.';
    files.set(p, c);
    return `Wrote ${p}`;
  });
  model.mockResolvedValue(JSON.stringify({ files: [
    { path: 'src/a.ts', content: 'a', summary: 'A.' },
    { path: 'src/b.ts', content: 'b', summary: 'B.' },
  ] }));
  const reply = await runCodingTask('Write a and b');
  expect(reply).toContain('Stopped: src/b.ts was not written');
  expect(reply).toContain('Written before that: src/a.ts');
  expect(files.has('src/b.ts')).toBe(false);
});

it('holds an unattended run for approval and writes nothing while nobody is there', async () => {
  files.set('src/a.ts', 'old');
  model.mockResolvedValue(JSON.stringify({ files: [{ path: 'src/a.ts', content: 'new', summary: 'Updates a.' }] }));
  const before = listHeldChanges().length;
  const reply = await runCodingTask('Update src/a.ts', { unattended: true });
  expect(DT.writeFile).not.toHaveBeenCalledWith('src/a.ts', expect.anything(), expect.anything());
  expect(files.get('src/a.ts')).toBe('old');
  expect(reply).toContain('Held for your approval');
  const held = listHeldChanges();
  expect(held.length).toBe(before + 1);
  expect(held[held.length - 1].files.map((f: { path: string }) => f.path)).toEqual(['src/a.ts']);
});

describe('in a Windows coding chat with a work folder', () => {
  const g = globalThis as { atlasHost?: unknown };
  beforeEach(() => {
    useWorkFolder.setState({ folder: 'C:\\code\\shop' });
    g.atlasHost = { pickFolder: async () => 'C:\\code\\shop', grantFolder: jest.fn().mockResolvedValue({ ok: true }) };
    useChatStore.setState({ conversations: [{ id: 'code', kind: 'coding', messages: [] } as never] });
  });
  afterEach(() => { delete g.atlasHost; useWorkFolder.setState({ folder: '' }); });

  it('reads and writes the files in the work folder', async () => {
    files.set('/C:/code/shop/src/a.ts', 'export const a = 1;');
    model.mockResolvedValue(JSON.stringify({ files: [{ path: 'src/a.ts', edits: [{ old: 'a = 1', new: 'a = 2' }], summary: 'Bumps a.' }] }));
    await runCodingTask('Set a to 2 in src/a.ts', { conversationId: 'code' });
    expect(promptOf(0)).toContain('export const a = 1;');
    expect(DT.writeFile).toHaveBeenCalledWith('/C:/code/shop/src/a.ts', 'export const a = 2;', false);
  });
});

describe('the check right after an edit', () => {
  it('sends a bracket left open back to the coder once, and says nothing when the fix is clean', async () => {
    model
      .mockResolvedValueOnce(JSON.stringify({ files: [{ path: 'src/b.ts', content: 'export function f() {\n  return 1;\n', summary: 'Adds f.' }] }))
      .mockResolvedValueOnce(JSON.stringify({ files: [{ path: 'src/b.ts', content: 'export function f() {\n  return 1;\n}\n', summary: 'Closes f.' }] }));
    const reply = await runCodingTask('Add f to src/b.ts');
    expect(model).toHaveBeenCalledTimes(2);
    expect(promptOf(1)).toContain('src/b.ts:1:');
    expect(files.get('src/b.ts')).toContain('}\n');
    expect(reply).not.toContain('Possible problems');
    expect(reply).toContain('src/b.ts: +3 -0 (new file)');
  });

  it('tries one fix only, then tells the person what the check still finds', async () => {
    model.mockResolvedValue(JSON.stringify({ files: [{ path: 'src/c.ts', content: 'const x = [1, 2;\n', summary: 'Adds x.' }] }));
    const reply = await runCodingTask('Add x to src/c.ts');
    expect(model).toHaveBeenCalledTimes(2);
    expect(reply).toContain('Possible problems the check after the edit still finds');
    expect(reply).toContain('src/c.ts:1:');
  });
});

describe('live progress of a coding run', () => {
  const live = require('../../../src/services/progress/liveProgress');
  beforeEach(() => live.useLiveProgress.setState({ runs: {} }));

  it('shows each file as it is written, what is done and what comes next, and ticks the checklist', async () => {
    live.beginRun('chat-p');
    model.mockResolvedValue(JSON.stringify({ files: [
      { path: 'src/a.ts', content: 'export const a = 1;\n', summary: 'Adds a.' },
      { path: 'src/b.ts', content: 'export const b = 2;\n', summary: 'Adds b.' },
    ] }));
    await runCodingTask('Add a and b', { progressKey: 'chat-p' });
    const run = live.useLiveProgress.getState().runs['chat-p'];
    expect(run.steps.map((s: any) => s.text)).toEqual([
      'The model sent changes for 2 files',
      'Wrote src/a.ts (1 of 2)',
      '1 of 2 files done; now src/b.ts.',
      'Wrote src/b.ts (2 of 2)',
      'Checked the written files: nothing found',
    ]);
    expect(run.files).toEqual(['src/a.ts', 'src/b.ts']);
    expect(run.checklist.items.map((i: any) => i.state)).toEqual(['done', 'done']);
  });

  it('shows a failed test run as failed, with the failing line, and the checklist says it is still failing', async () => {
    live.beginRun('chat-t');
    model.mockResolvedValue(JSON.stringify({ files: [{ path: 'src/t.ts', content: 'export const t = 1;\n', summary: 'Adds t.' }] }));
    const runTests = jest.fn().mockResolvedValue({ passed: false, output: 'PASS other\nFAIL cart total: expected 3 but got 2' });
    await runCodingTask('Make t pass', { progressKey: 'chat-t', testFirst: { command: 'npm test', runTests } });
    const run = live.useLiveProgress.getState().runs['chat-t'];
    const testSteps = run.steps.filter((s: any) => s.text === 'The tests failed');
    expect(testSteps.length).toBeGreaterThan(0);
    expect(testSteps[0]).toMatchObject({ outcome: 'failed', why: 'FAIL cart total: expected 3 but got 2' });
    expect(run.checklist.items[1]).toMatchObject({ state: 'waiting' });
    expect(run.checklist.items[1].note).toMatch(/^Still failing after \d tries$/);
  });
});

describe('your own check after every edit', () => {
  const runner = require('../../../src/coding/sandboxTestRunner');
  afterEach(() => { useWorkFolder.setState({ afterEdit: '' }); jest.restoreAllMocks(); });

  it('runs the check after the edit, gives the coder one fix when it fails, and says how it ended', async () => {
    useWorkFolder.getState().setAfterEdit('npm run lint');
    const check = jest.spyOn(runner, 'runCodingTests')
      .mockResolvedValueOnce({ passed: false, output: 'Exit code 1.\nsrc/a.ts:1 no-var: Unexpected var' })
      .mockResolvedValueOnce({ passed: true, output: 'Exit code 0.' });
    model
      .mockResolvedValueOnce(JSON.stringify({ files: [{ path: 'src/a.ts', content: 'var a = 1;\n', summary: 'Adds a.' }] }))
      .mockResolvedValueOnce(JSON.stringify({ files: [{ path: 'src/a.ts', content: 'export const a = 1;\n', summary: 'Uses const.' }] }));
    const reply = await runCodingTask('Add a', { conversationId: 'chat-lint' });
    expect(check).toHaveBeenCalledWith('npm run lint', 'chat-lint');
    expect(check).toHaveBeenCalledTimes(2);
    expect(promptOf(1)).toContain('no-var: Unexpected var');
    expect(files.get('src/a.ts')).toBe('export const a = 1;\n');
    expect(reply).toContain('Your check after the edit (npm run lint) failed once; the coder fixed it and it passed.');
  });

  it('runs no check when none is set, and none in an unattended run', async () => {
    const check = jest.spyOn(runner, 'runCodingTests');
    model.mockResolvedValue(JSON.stringify({ files: [{ path: 'src/b.ts', content: 'export const b = 1;\n', summary: 'Adds b.' }] }));
    await runCodingTask('Add b');
    useWorkFolder.getState().setAfterEdit('npm run lint');
    await runCodingTask('Add b', { unattended: true });
    expect(check).not.toHaveBeenCalled();
  });
});
