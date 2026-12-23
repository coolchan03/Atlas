/** A stalled model reply stops the coding task with a recoverable message and a run report, keeping written files (E02, H22). */
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { runCodingTask } from '../../../src/coding/codingTool';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/coding/stallGuard', () => {
  const actual = jest.requireActual('../../../src/coding/stallGuard');
  return { ...actual, MODEL_STALL_MS: 20 };
});
jest.mock('../../../src/atlasTools/deviceTools', () => ({
  readFile: jest.fn(),
  readWholeText: jest.fn(),
  writeFile: jest.fn(),
  readBudget: () => 6000,
}));

const files = new Map<string, string>();
const model = completeSmallTask as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  files.clear();
  (DT.readFile as jest.Mock).mockImplementation(async (p: string) => files.get(p) ?? `File not found: ${p}`);
  (DT.readWholeText as jest.Mock).mockImplementation(async (p: string) => files.get(p) ?? null);
  (DT.writeFile as jest.Mock).mockImplementation(async (p: string, c: string) => { files.set(p, c); return `Wrote ${p}`; });
});

describe('a stalled coding task stops with a clear recoverable error', () => {
  it('reports the stall, the files already written and a run report after a bounded retry', async () => {
    model
      .mockResolvedValueOnce(JSON.stringify({ files: [{ path: 'src/a.ts', content: 'export function f() {\n  return 1;\n', summary: 'Adds f.' }] }))
      .mockImplementation(() => new Promise(() => undefined));
    const reply = await runCodingTask('Add f to src/a.ts');
    expect(model).toHaveBeenCalledTimes(3); // first draft, then two attempts for the fix after the check
    expect(reply).toMatch(/Stopped: The model reply (\(retry\) )?(for the code change )?stalled/);
    expect(reply).toContain('Files written before the stop: src/a.ts.');
    expect(reply).toContain('Run report:');
    expect(reply).toMatch(/Stopped by: The model reply.*stalled/);
    expect(reply).toContain('Changed paths: src/a.ts');
    expect(files.get('src/a.ts')).toContain('export function f()');
  }, 10_000);

  it('keeps the normal run report after a successful task', async () => {
    model.mockResolvedValue(JSON.stringify({ files: [{ path: 'src/b.ts', content: 'export const b = 2;\n', summary: 'Adds b.' }] }));
    const reply = await runCodingTask('Add b in src/b.ts');
    expect(reply).toContain('Run report:');
    expect(reply).toContain('Changed paths: src/b.ts: +1 -0 (new file).');
    expect(reply).toContain('Tests: no tests were run in this task.');
    expect(reply).not.toContain('Stopped by');
  });
});
