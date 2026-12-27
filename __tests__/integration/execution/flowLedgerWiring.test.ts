/**
 * A01: teams, roles and coding runs all write to the one shared durable execution ledger.
 * Roles and coding are checked end to end here; the team run is checked in teamLedgerWiring.test.ts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LEDGER_STORAGE_KEY, executionLedger, getDurableJob, listDurableJobs } from '../../../src/execution';
import { RoleRunner } from '../../../src/roles/roleRunner';
import { makeRoleProfile } from '../../../src/roles/roleProfile';
import { roleLedger } from '../../../src/roles/roleStore';
import { getActiveRoleJobId } from '../../../src/roles/roleJobContext';
import { runCodingTask } from '../../../src/coding/codingTool';
import { beginCodingJob } from '../../../src/coding/codingLedger';
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { resetStores } from '../../utils/testHelpers';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => ({
  readFile: jest.fn(),
  readWholeText: jest.fn(),
  writeFile: jest.fn(),
  readBudget: () => 6000,
}));

const profile = () => {
  const made = makeRoleProfile({ id: 'helper', name: 'Helper', limits: { maxMinutes: 30, maxActions: 20, maxSpendCents: 100 }, tools: ['calculator'] });
  if (!made.ok) throw new Error(made.error);
  return made.profile;
};

beforeEach(async () => {
  resetStores();
  jest.clearAllMocks();
  await AsyncStorage.removeItem(LEDGER_STORAGE_KEY);
  await executionLedger.reload();
  (DT.readFile as jest.Mock).mockResolvedValue('File not found: CODING_RULES.md');
  (DT.readWholeText as jest.Mock).mockResolvedValue(null);
  (DT.writeFile as jest.Mock).mockResolvedValue('Wrote src/a.ts');
});

it('mirrors a role run into the shared ledger and gives its step the job id', async () => {
  const seen: Array<string | undefined> = [];
  let saved = '';
  const runner = new RoleRunner({
    storage: { load: async () => saved || null, save: async (v) => { saved = v; } },
    execute: async () => {
      seen.push(getActiveRoleJobId());
      return { outcome: { kind: 'done' }, result: 'Role finished the work.' };
    },
    now: () => 1000,
    ledger: roleLedger,
  });

  const started = await runner.start(profile(), ['Do the work']);
  expect(started.jobId).toMatch(/^role:helper:/);
  expect((await getDurableJob(started.jobId as string))?.kind).toBe('role');
  const finished = await runner.run();

  expect(seen).toEqual([started.jobId]);
  expect(getActiveRoleJobId()).toBeUndefined();
  const job = await getDurableJob(started.jobId as string);
  expect(job?.title).toContain('Role: Helper');
  expect(job?.status).toBe('done');
  expect(job?.result).toContain('Role finished the work.');
  expect(job?.usage.steps).toBe(1);
  expect(finished.queue.tasks[0].status).toBe('done');
});

it('records a coding run, its result and its steps in the shared ledger', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValue(JSON.stringify({
    files: [{ path: 'src/a.ts', content: 'export const a = 1;\n', summary: 'Adds a.' }],
  }));

  const reply = await runCodingTask('Add a constant', { conversationId: 'chat-a01' });
  const jobs = await listDurableJobs({ kind: 'coding' });
  const job = jobs.find((j) => j.owner?.chatId === 'chat-a01');

  expect(reply).toContain('src/a.ts');
  expect(job).toBeDefined();
  expect(job?.title).toBe('Coding: Add a constant');
  expect(job?.status).toBe('done');
  expect(job?.result).toContain('src/a.ts');
  expect(job?.checkpoint?.filesChanged).toBe(1);
  expect(job?.steps.some((s) => s.tool === 'coding')).toBe(true);
});

it('refuses role and coding ledger creation when durable storage is full', async () => {
  (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('QuotaExceededError'));
  await expect(roleLedger.begin(profile(), ['Do the work'])).rejects.toMatchObject({ code: 'LEDGER_WRITE_FAILED' });
  (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('QuotaExceededError'));
  await expect(beginCodingJob('Add a constant', { conversationId: 'chat-quota' }, 2000)).rejects.toMatchObject({ code: 'LEDGER_WRITE_FAILED' });
});
