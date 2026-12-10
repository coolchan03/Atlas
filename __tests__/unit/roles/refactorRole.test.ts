/**
 * A refactor role, started and run through the role runner: it plans the rename from the files it reads, reviews the
 * plan (a file that already has the new name is left out), and records the result. Nothing is written.
 * Fakes only the device file reader.
 */
const mockFiles: Record<string, string> = {};
jest.mock('../../../src/atlasTools/deviceTools', () => ({
  readFile: async (path: string) => (path in mockFiles ? mockFiles[path] : `File not found: ${path}`),
}));

import { RoleRunner, type RoleRunState } from '../../../src/roles/roleRunner';
import { makeStepExecutor } from '../../../src/roles/roleStep';
import { REFACTOR_ROLE_ID } from '../../../src/roles/refactorStep';
import { makeRoleProfile } from '../../../src/roles/roleProfile';

const profile = () => {
  const r = makeRoleProfile({ id: REFACTOR_ROLE_ID, name: 'Refactor', limits: { maxMinutes: 30, maxActions: 20, maxSpendCents: 100 }, tools: ['read_file'] });
  if (!r.ok) throw new Error(r.error);
  return r.profile;
};

function runnerWithMemory() {
  let saved: string | null = null;
  return new RoleRunner({
    storage: { load: async () => saved, save: async (v) => { saved = v; } },
    execute: makeStepExecutor(),
    now: () => Date.now(),
  });
}

const goal = (from: string, to: string, files: string[]) => JSON.stringify({ op: 'rename', from, to, files });

beforeEach(() => { for (const k of Object.keys(mockFiles)) delete mockFiles[k]; });

it('plans a rename across the named files and records the reviewed edits as the task result', async () => {
  mockFiles['src/a.ts'] = 'const oldName = 1;\nexport { oldName };';
  mockFiles['src/b.ts'] = 'import { oldName } from "./a";';
  const runner = runnerWithMemory();
  await runner.start(profile(), [goal('oldName', 'newName', ['src/a.ts', 'src/b.ts'])]);
  const state: RoleRunState = await runner.run();
  const task = state.queue.tasks[0];
  expect(task.status).toBe('done');
  const result = state.results[task.id];
  expect(result).toMatch(/3 edits in 2 files\. Not applied yet\./);
  expect(result).toContain('src/a.ts:1  const newName = 1;');
});

it('leaves out a file that already has the new name, and says so in the result', async () => {
  mockFiles['src/a.ts'] = 'const oldName = 1;';
  mockFiles['src/c.ts'] = 'const newName = 2; const oldName = 3;';
  const runner = runnerWithMemory();
  await runner.start(profile(), [goal('oldName', 'newName', ['src/a.ts', 'src/c.ts'])]);
  const state = await runner.run();
  const result = state.results[state.queue.tasks[0].id];
  expect(result).toContain('1 edit in 1 file');
  expect(result).toContain('Left out: "newName" already appears in src/c.ts');
  expect(result).not.toContain('src/c.ts:1');
});

it('fails the task when a named file cannot be read', async () => {
  const runner = runnerWithMemory();
  await runner.start(profile(), [goal('oldName', 'newName', ['src/missing.ts'])]);
  const state = await runner.run();
  expect(state.queue.tasks[0].status).toBe('failed');
});
