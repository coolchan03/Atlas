/** AG-024: Pause/Resume/Stop/Retry for a long-run ledger job controls the real long run, not only its ledger copy. */
jest.mock('../../../src/execution', () => ({
  getDurableJob: jest.fn(),
  pauseDurableJob: jest.fn(),
  resumeDurableJob: jest.fn(),
  retryDurableJob: jest.fn(),
  stopDurableJob: jest.fn(),
}));
jest.mock('../../../src/longrun/service', () => ({ runLongRunControl: jest.fn() }));

import { getDurableJob, pauseDurableJob } from '../../../src/execution';
import { runLongRunControl } from '../../../src/longrun/service';
import { runWorkItemAction } from '../../../src/workcenter/actions';
import type { WorkItem } from '../../../src/workcenter/types';

const getJob = getDurableJob as jest.MockedFunction<typeof getDurableJob>;
const runLong = runLongRunControl as jest.MockedFunction<typeof runLongRunControl>;
const pauseJob = pauseDurableJob as jest.MockedFunction<typeof pauseDurableJob>;
const item = { id: 'job-longrun:lr-1', source: 'execution' } as WorkItem;

beforeEach(() => jest.clearAllMocks());

it('routes pause, resume, stop and retry for a long-run job to the long-run service', async () => {
  getJob.mockResolvedValue({ id: 'longrun:lr-1', meta: { longRunId: 'lr-1' } } as any);
  for (const kind of ['pause', 'resume', 'stop', 'retry'] as const) {
    await runWorkItemAction(item, kind);
    expect(runLong).toHaveBeenLastCalledWith('lr-1', kind);
  }
  expect(pauseJob).not.toHaveBeenCalled();
});

it('keeps ordinary execution jobs on the shared ledger controls', async () => {
  getJob.mockResolvedValue({ id: 'chat:1', meta: {} } as any);
  await runWorkItemAction(item, 'pause');
  expect(pauseJob).toHaveBeenCalledWith('longrun:lr-1');
  expect(runLong).not.toHaveBeenCalled();
});
