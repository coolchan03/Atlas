import { runLongJob } from '../../../src/longrun/engine';
import type { LongJob, LongUnit, RunDeps } from '../../../src/longrun/types';

const units: LongUnit[] = [
  { id: 'u1', name: 'policy.txt', path: '/tmp/policy.txt', chars: 120 },
  { id: 'u2', name: 'notes.txt', path: '/tmp/notes.txt', chars: 120 },
];

const job: LongJob = {
  id: 'job-steering', instruction: 'Summarise the documents', units, results: {}, posted: [],
  status: 'running', conversationId: '', progressMessageId: '', startedAt: 0,
};

describe('long run steering', () => {
  it('queues instructions and applies them at the next safe checkpoint, snapshotting them in the job', async () => {
    const prompts: string[] = [];
    let checkpointCalls = 0;
    const deps: RunDeps = {
      budget: 4000,
      shouldStop: () => false,
      takeSteering: () => {
        checkpointCalls += 1;
        return checkpointCalls === 2 ? ['Use British spelling', 'Keep dates in ISO form'] : [];
      },
      readText: async (unit) => `This is the full text of ${unit.name}, with enough characters to summarise.`,
      ask: async (_system, user) => {
        if (user.includes('Document:')) prompts.push(user);
        return user.includes('Document:')
          ? 'The document was reviewed and the key duty is recorded.'
          : 'Combined summary of all the documents with the main duties recorded.';
      },
      save: () => {},
    };
    const ended = await runLongJob(job, deps);
    expect(ended.status).toBe('done');
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).not.toContain('Use British spelling');
    expect(prompts[1]).toContain('Use British spelling');
    expect(prompts[1]).toContain('Keep dates in ISO form');
    expect(ended.appliedSteering).toEqual(['Use British spelling', 'Keep dates in ISO form']);
    expect(ended.context?.milestones?.some((m) => m.kind === 'steering')).toBe(true);
  });

  it('keeps a paused run resumable and stops when shouldStop says so', async () => {
    let stop = false;
    const deps: RunDeps = {
      budget: 4000,
      shouldStop: () => stop,
      readText: async (unit) => `This is the full text of ${unit.name}, with enough characters to summarise.`,
      ask: async () => 'The document was reviewed and the key duty is recorded.',
      save: () => {},
    };
    const first = await runLongJob(job, { ...deps, onReceipt: (r) => { if (r.tool === 'model_summary' && r.ok) stop = true; } });
    expect(first.status).toBe('paused');
    expect(first.results.u1?.summary).toBeTruthy();
    expect(first.results.u2).toBeUndefined();
  });
});
