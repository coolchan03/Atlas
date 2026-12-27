/** S2-03: tool steps folded in chat stay readable in the Work center as short, plain lines. */
import React from 'react';
import { render } from '@testing-library/react-native';
import { WorkItemCard } from '../../../src/workcenter/WorkItemCard';
import { aggregateWorkItems, toolStepLine } from '../../../src/workcenter/aggregate';
import { makeJob } from '../../../src/execution/ledgerCore';
import type { DurableJob, JobStep } from '../../../src/execution/types';

const NOW = 2_000_000;

function step(over: Partial<JobStep> & Pick<JobStep, 'id' | 'title' | 'status'>): JobStep {
  return { attempts: 1, ...over };
}

function jobWithSteps(steps: JobStep[]): DurableJob {
  const job = makeJob({ id: 'j1', kind: 'chat', title: 'What is 2 + 2?' }, NOW - 5000);
  job.status = 'done';
  job.updatedAt = NOW - 1000;
  job.steps = steps;
  return job;
}

describe('Work center tool steps', () => {
  it('formats a tool step with its status, verification and short result or error', () => {
    const done = step({
      id: 's1', title: 'calculator', tool: 'calculator', status: 'done',
      receipt: { stepId: 's1', idempotencyKey: 'k1', committedAt: NOW, digest: 'd', summary: 'The result is 4.', ok: true, verification: 'verified' },
    });
    const failed = step({ id: 's2', title: 'write_file', tool: 'write_file', status: 'failed', error: 'Outside the project folder' });
    const review = step({ id: 's3', title: 'run_shell', tool: 'run_shell', status: 'pending_reconciliation', pendingReason: 'Check first' });
    expect(toolStepLine(done)).toBe('calculator: done, verified - The result is 4.');
    expect(toolStepLine(failed)).toBe('write_file: failed - Outside the project folder');
    expect(toolStepLine(review)).toBe('run_shell: needs review');
  });

  it('shows the folded chat tool steps on the Work center card, capped at eight lines', () => {
    const steps = Array.from({ length: 10 }, (_, index) => step({
      id: `s${index}`, title: `step ${index}`, tool: `tool_${index}`, status: 'done',
      receipt: { stepId: `s${index}`, idempotencyKey: `k${index}`, committedAt: NOW, digest: 'd', summary: `result ${index}`, ok: true, verification: 'unverified' },
    }));
    const item = aggregateWorkItems({ jobs: [jobWithSteps(steps)], now: NOW })[0];
    expect(item.toolSteps).toHaveLength(10);
    expect(item.toolSteps?.[0]).toBe('tool_0: done - result 0');

    const view = render(<WorkItemCard item={item} busyKey={null} onAction={jest.fn()} />);
    expect(view.getByTestId('work-tool-steps-job-j1')).toBeTruthy();
    expect(view.getByTestId('work-tool-step-job-j1-0')).toHaveTextContent('tool_0: done - result 0');
    expect(view.getByTestId('work-tool-step-job-j1-7')).toHaveTextContent('tool_7: done - result 7');
    expect(view.queryByTestId('work-tool-step-job-j1-8')).toBeNull();
  });

  it('leaves the section off a job with no tool steps', () => {
    const item = aggregateWorkItems({ jobs: [jobWithSteps([])], now: NOW })[0];
    expect(item.toolSteps).toBeUndefined();
    const view = render(<WorkItemCard item={item} busyKey={null} onAction={jest.fn()} />);
    expect(view.queryByTestId('work-tool-steps-job-j1')).toBeNull();
  });
});
