import { buildTeamDeliverable, isExecutedTest } from '../../../src/teams/deliverable';
import type { TeamArtifact, TeamCheck } from '../../../src/teams/types';

const base = {
  teamName: 'Truth Team', task: 'Write a note', status: 'clean' as const,
  findings: [], checks: [] as TeamCheck[],
};
const banned: TeamCheck = { id: 'c1', kind: 'banned', name: 'Banned words', words: ['utilize'] };

describe('N02 deliverable verification truth', () => {
  it('never marks an empty test list or a model claim as verified', () => {
    const empty = buildTeamDeliverable({ ...base, draft: 'A draft.' });
    expect(empty.status).toBe('draft');
    expect(empty.verifiedBy).toBe('none');
    expect(empty.tests).toEqual([]);

    const claimed = buildTeamDeliverable({
      ...base, draft: 'A file.', artifacts: [{ path: 'a.md', content: 'A file.' }] as TeamArtifact[],
      workerTests: [{ name: 'unit test', passed: true }],
    });
    expect(claimed.status).toBe('unverified');
    expect(claimed.verifiedBy).toBe('none');
    expect(claimed.tests[0]).toMatchObject({ name: 'unit test', provenance: 'model-claim', executed: false });
    expect(isExecutedTest(claimed.tests[0])).toBe(false);
  });

  it('marks a reviewer-only result as reviewed, not verified', () => {
    const reviewed = buildTeamDeliverable({ ...base, draft: 'Reviewed text.', reviewerUsed: true });
    expect(reviewed.status).toBe('reviewed');
    expect(reviewed.verifiedBy).toBe('reviewer');

    const reviewedFiles = buildTeamDeliverable({
      ...base, draft: 'File text.', reviewerUsed: true, artifacts: [{ path: 'a.md', content: 'File text.' }],
      workerTests: [{ name: 'claimed', passed: true, provenance: 'worker-claim', executed: false }],
    });
    expect(reviewedFiles.status).toBe('reviewed');
    expect(reviewedFiles.verifiedBy).toBe('reviewer');
  });

  it('verifies only with real deterministic checks or executor receipts and no failed check', () => {
    const checked = buildTeamDeliverable({ ...base, draft: 'We run the pump.', checks: [banned] });
    expect(checked.status).toBe('verified');
    expect(checked.verifiedBy).toBe('checks');
    expect(checked.tests[0]).toMatchObject({ name: 'Banned words', passed: true, provenance: 'check', executed: true });

    const failed = buildTeamDeliverable({ ...base, draft: 'We utilize the pump.', checks: [banned], workerTests: [{ name: 'claim', passed: true }] });
    expect(failed.status).toBe('partial');
    expect(failed.verifiedBy).toBe('none');

    // A model-claimed passed test next to a failed real check cannot hide the failure.
    expect(failed.tests.some((t) => t.passed === false && t.provenance === 'check')).toBe(true);
  });

  it('accepts an executor receipt only when it ran and captured evidence', () => {
    const receipt = { name: 'npm test', passed: true, provenance: 'executor' as const, executed: true, evidence: 'log:run-42' };
    const real = buildTeamDeliverable({ ...base, draft: 'Code done.', workerTests: [receipt] });
    expect(real.status).toBe('verified');
    expect(real.verifiedBy).toBe('checks');

    const noEvidence = buildTeamDeliverable({ ...base, draft: 'Code done.', workerTests: [{ ...receipt, evidence: '' }] });
    expect(noEvidence.status).toBe('unverified');
    expect(noEvidence.verifiedBy).toBe('none');
    expect(noEvidence.tests[0]).toMatchObject({ provenance: 'model-claim', executed: false });
  });
});
