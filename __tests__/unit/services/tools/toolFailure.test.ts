/** AG-012: tool outcomes are classified, retries are capped and failed/unverified results block completion claims. */
import {
  classifyFailureMessage, classifyToolOutcome, completionClaimNote, createFailureRetryGuard, isBlockingOutcome,
  isFailureOutcome, outcomeModelNote,
} from '../../../../src/services/tools/toolFailure';
import { toolErrorResult } from '../../../../src/services/tools/toolResult';

describe('tool outcome classification (AG-012)', () => {
  it('maps error text to each distinct outcome class', () => {
    expect(classifyFailureMessage('The "write_file" tool is not enabled for this chat.')).toBe('tool_disabled');
    expect(classifyFailureMessage('The "x" tool does not exist.')).toBe('tool_disabled');
    expect(classifyFailureMessage('The person did not allow the "email" tool, so it was not run.')).toBe('permission_denied');
    expect(classifyFailureMessage('The input looks like it would send a secret outside the device.')).toBe('permission_denied');
    expect(classifyFailureMessage('request timed out')).toBe('timed_out');
    expect(classifyFailureMessage('The command reached the time limit and was stopped.')).toBe('timed_out');
    expect(classifyFailureMessage('File not found: report.md')).toBe('not_found');
    expect(classifyFailureMessage('The person did not answer, because the task was cancelled.')).toBe('needs_user');
    expect(classifyFailureMessage('The action ran, but its outcome is not confirmed (No independent verification was recorded for this action.).')).toBe('unverified');
    expect(classifyFailureMessage('boom')).toBe('failed');
  });

  it('classifies ok, empty and reported-success-only results', () => {
    expect(classifyToolOutcome('web_search', { status: 'ok', content: 'results' })).toBe('verified');
    expect(classifyToolOutcome('web_search', { status: 'empty', content: '' })).toBe('incomplete');
    expect(classifyToolOutcome('write_file', { status: 'ok', content: 'Saved a.txt.' })).toBe('unverified');
    expect(classifyToolOutcome('email', { status: 'ok', content: 'Sent.' })).toBe('unverified');
    expect(classifyToolOutcome('write_file', { status: 'ok', content: 'Saved.', verified: true })).toBe('verified');
    expect(classifyToolOutcome('ask_person', { status: 'ok', content: 'The person did not answer, because the task was cancelled.' })).toBe('needs_user');
    expect(isFailureOutcome('timed_out')).toBe(true);
    expect(isFailureOutcome('unverified')).toBe(false);
    expect(isBlockingOutcome('unverified')).toBe(true);
    expect(isBlockingOutcome('verified')).toBe(false);
  });

  it('error results carry the outcome class and tell the model not to assume success', () => {
    const denied = toolErrorResult({ id: 'c1', name: 'email', arguments: {} }, new Error('The person did not allow the "email" tool.'), Date.now());
    expect(denied.outcome).toBe('permission_denied');
    const timedOut = toolErrorResult({ id: 'c2', name: 'run_shell', arguments: {} }, new Error('request timed out'), Date.now());
    expect(timedOut.outcome).toBe('timed_out');
    expect(outcomeModelNote('write_file', { status: 'ok', content: 'Saved.' })).toMatch(/Outcome: unverified/);
    expect(outcomeModelNote('web_search', { status: 'ok', content: 'results' })).toBe('');
    expect(outcomeModelNote('ask_person', { status: 'ok', content: 'The person did not answer.' })).toMatch(/needs_user/);
  });
});

describe('failing-call retry cap', () => {
  it('refuses a third identical attempt after two failures and allows a different call', () => {
    const guard = createFailureRetryGuard(2);
    const call = { name: 'web_search', arguments: { query: 'vat rate' } };
    guard.record(call, 'timed_out');
    expect(guard.check(call)).toBeUndefined();
    guard.record(call, 'timed_out');
    expect(guard.check(call)).toMatch(/already failed 2 times/);
    expect(guard.check(call)).toMatch(/not run again/);
    expect(guard.check({ name: 'web_search', arguments: { query: 'vat rate 2026' } })).toBeUndefined();
    expect(guard.check({ name: 'read_url', arguments: { url: 'https://example.com' } })).toBeUndefined();
  });

  it('does not count successful or unverified results as failed attempts', () => {
    const guard = createFailureRetryGuard(1);
    const call = { name: 'write_file', arguments: { path: 'a.txt', content: 'x' } };
    guard.record(call, 'unverified');
    guard.record(call, 'verified');
    expect(guard.check(call)).toBeUndefined();
  });
});

describe('completion honesty note', () => {
  const failed = [{ outcome: 'permission_denied' as const }];
  it('adds a note when a final answer claims success after a failure or unverified result', () => {
    const note = completionClaimNote('Done. I sent the email and saved the file.', failed);
    expect(note).toMatch(/Honesty check/);
    expect(note).toMatch(/permission denied/);
    expect(completionClaimNote('All finished!', [{ outcome: 'unverified' }])).toMatch(/unverified/);
  });

  it('stays quiet for honest failure reports and plain non-completion answers', () => {
    expect(completionClaimNote('I could not send the email because permission was denied.', failed)).toBe('');
    expect(completionClaimNote('Here is what the error says.', failed)).toBe('');
    expect(completionClaimNote('Done.', [{ outcome: 'verified' }])).toBe('');
  });
});
