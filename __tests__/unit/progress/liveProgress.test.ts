/** The plain lines for tool calls, and the live record of a run that the chat shows while Atlas works. */
import { describeToolCall, describeToolResult } from '../../../src/services/progress/toolLines';
import * as live from '../../../src/services/progress/liveProgress';
import { liteRTToolCallLimit } from '../../../src/services/generationToolLoop';

describe('plain lines for tool calls', () => {
  it('says what a call is doing in everyday words, without a file path or the full arguments', () => {
    expect(describeToolCall('web_search', { query: 'train times to Austin' })).toBe('Searching the web for "train times to Austin"');
    expect(describeToolCall('read_file', { path: 'src/deep/cart.ts' })).toBe('Reading cart.ts');
    expect(describeToolCall('write_file', { path: 'notes/plan.md', content: 'secret text' })).not.toContain('secret');
    expect(describeToolCall('read_url', { url: 'https://www.example.com/a/b?c=1' })).toBe('Reading example.com');
    expect(describeToolCall('some_new_tool', {})).toBe('Using some new tool');
    expect(describeToolCall('create_web_page', { name: 'demo' })).toBe('Building the web page "demo"');
    expect(describeToolCall('check_page', {})).toBe('Checking the web page');
  });

  it('says how it went, with a count the result states', () => {
    expect(describeToolResult('web_search', { query: 'x' }, { status: 'ok', content: 'Found 6 results for x.' })).toEqual({ ok: true, text: 'Searched the web for "x": 6 results' });
    expect(describeToolResult('read_file', { path: 'a.ts' }, { status: 'empty', content: '' }).text).toBe('Read a.ts: nothing came back');
  });

  it('says a failure and why, including a result whose text reports a failure', () => {
    expect(describeToolResult('run_shell', { command: 'npm test' }, { status: 'error', error: 'Timed out after 10 minutes. The run was stopped.', content: '' }))
      .toEqual({ ok: false, text: 'Could not finish running "npm test"', why: 'Timed out after 10 minutes.' });
    const tests = describeToolResult('run_code', { suite: 'cart' }, { status: 'ok', content: '2 failed, 5 passed. cart total: expected 3' });
    expect(tests.ok).toBe(false);
    expect(describeToolResult('run_code', { suite: 'cart' }, { status: 'ok', content: '0 failed, 5 passed' }).ok).toBe(true);
  });
});

describe('a run, step by step', () => {
  beforeEach(() => live.useLiveProgress.setState({ runs: {} }));

  it('keeps each step with its outcome, notes on partial progress, and a checklist that moves on', () => {
    live.beginRun('chat-1');
    expect(live.useLiveProgress.getState().runs['chat-1'].phase).toBe('Reading your message');
    const a = live.startStep('chat-1', 'Reading cart.ts');
    live.endStep('chat-1', a, { ok: true });
    live.note('chat-1', '1 of 2 files done; now total.ts.');
    live.setChecklist('chat-1', 'This coding step', ['Write the change', 'Check the files']);
    live.markChecklist('chat-1', 0, { state: 'done' });
    const run = live.useLiveProgress.getState().runs['chat-1'];
    expect(run.steps.map((s) => s.outcome)).toEqual(['ok', 'note']);
    expect(run.checklist?.items.map((i) => i.state)).toEqual(['done', 'running']);
  });

  it('ends with a summary of what worked, what did not and why, the files and what is left', () => {
    live.beginRun('chat-2');
    live.endStep('chat-2', live.startStep('chat-2', 'Writing a.ts'), { ok: true });
    live.endStep('chat-2', live.startStep('chat-2', 'Running the tests'), { ok: false, why: 'cart total: expected 3 but got 2' });
    live.fileChanged('chat-2', 'a.ts');
    const unfinished = live.startStep('chat-2', 'Reviewing the change');
    live.setChecklist('chat-2', 'Steps', ['Write', 'Test']);
    live.markChecklist('chat-2', 0, { state: 'done' });
    const run = live.endRun('chat-2', { left: ['Update the README'] })!;
    expect(run.steps.find((s) => s.id === unfinished)?.outcome).toBe('failed');
    expect(live.summaryLine(run)).toBe('3 steps: 1 worked, 2 did not, changed 1 file, 2 things left.');
    const text = live.summaryText(run);
    expect(text).toContain('Did not work: Running the tests. cart total: expected 3 but got 2');
    expect(text).toContain('Files changed: a.ts');
    expect(text).toContain('Left to do: Update the README; Test');
  });

  it('says a run that was stopped was stopped', () => {
    live.beginRun('chat-3');
    live.startStep('chat-3', 'Searching the web');
    const run = live.endRun('chat-3', { stopped: 'You stopped it.' })!;
    expect(run.steps[0]).toMatchObject({ outcome: 'failed', why: 'You stopped it.' });
    expect(live.summaryLine(run)).toContain('stopped early');
  });

  it('shows live model output under a running step and warns when it goes quiet', () => {
    live.beginRun('chat-4');
    const id = live.startStep('chat-4', 'Asking the model for the change');
    live.setStepDetail('chat-4', id, 'Writing src/app.ts · 120 characters');
    const step = live.useLiveProgress.getState().runs['chat-4'].steps[0];
    expect(step.detail).toBe('Writing src/app.ts · 120 characters');
    expect(live.stepStuckHint(step, (step.lastActivityAt ?? 0) + 5_000)).toBe('');
    expect(live.stepStuckHint(step, (step.lastActivityAt ?? 0) + 25_000)).toBe('No new output for 25 s. Stop it if it stays like this.');
    live.endStep('chat-4', id, { ok: true });
    live.setStepDetail('chat-4', id, 'Late text');
    expect(live.useLiveProgress.getState().runs['chat-4'].steps[0].detail).toBe('Writing src/app.ts · 120 characters');
  });

  it('shows live phase output and warns when the phase goes quiet', () => {
    live.beginRun('chat-5');
    live.setPhase('chat-5', 'Writing');
    live.setPhaseDetail('chat-5', 'Writing · 1,240 characters');
    const run = live.useLiveProgress.getState().runs['chat-5'];
    expect(run.detail).toBe('Writing · 1,240 characters');
    expect(live.phaseStuckHint(run, (run.lastActivityAt ?? 0) + 25_000)).toMatch(/No new output for/);
    live.setPhase('chat-5', 'Reading what the last step found');
    expect(live.useLiveProgress.getState().runs['chat-5'].detail).toBeUndefined();
  });
});

it('lets a LiteRT coding chat make more than 3 tool calls in one answer, and keeps 3 elsewhere', () => {
  expect(liteRTToolCallLimit(['web_search'])).toBe(3);
  expect(liteRTToolCallLimit(['web_search', 'coding_task'])).toBe(8);
});
