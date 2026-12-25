/** Post-state checks: tool success text is a claim, not proof; only an independent verifier can mark verified. */
import {
  classifyToolFailure, describeTargets, registerToolOutcomeVerifier, rollbackHintFor, verifyToolOutcome, verifyToolOutcomeIn,
} from '../../../src/execution/outcomeVerification';

describe('tool outcome verification', () => {
  it('treats read-only lookups as not needing a postcondition check', () => {
    const check = verifyToolOutcome('web_search', { query: 'vat rate' }, { status: 'ok', content: 'Results for vat rate' });
    expect(check).toMatchObject({ checked: false, verified: true, status: 'not-applicable', source: 'read-only' });
    expect(check.observedEffect).toContain('Results for vat rate');
    expect(check.rollback).toBe('No change was made.');
    expect(check.detail).toBeUndefined();
  });

  it('keeps an email Sent message as reported-success, not verified', () => {
    const args = { action: 'send', to: 'client@example.test', body: 'Invoice 7' };
    const sent = verifyToolOutcome('email', args, { status: 'ok', content: 'Sent "Invoice 7" to client@example.test.' });
    expect(sent).toMatchObject({
      checked: false, verified: false, status: 'reported-success', reportedSuccess: true, source: 'reported-success',
    });
    expect(sent.detail).toContain('no independent mailbox readback');
    expect(sent.observedEffect).toContain('mailto:client@example.test');
    expect(sent.observedEffect).toContain('Sent "Invoice 7"');
    expect(sent.rollback).toContain('sent items');

    const notConnected = verifyToolOutcome('email', args, {
      status: 'ok', content: 'No email account is connected yet. Open Coding rules, then Email account.',
    });
    expect(notConnected).toMatchObject({ checked: true, verified: false, status: 'failed', source: 'result-text' });
    expect(notConnected.detail).toContain('No email account is connected');
    expect(notConnected.observedEffect).toContain('No email account is connected');
    expect(verifyToolOutcome('email', { action: 'list' }, { status: 'ok', content: 'Inbox messages' })).toMatchObject({ source: 'read-only' });
  });

  it('fails an email send when an independent mailbox read is empty and binds the run context', () => {
    let seen: unknown;
    const cleanup = registerToolOutcomeVerifier('email', ({ context }) => {
      seen = context;
      return { verified: false, detail: 'Mailbox readback shows no sent item.' };
    });
    try {
      const check = verifyToolOutcomeIn({
        tool: 'email', args: { action: 'send', to: 'client@example.test' },
        result: { status: 'ok', content: 'Sent "Invoice 7" to client@example.test.' },
        context: { jobId: 'job-7', stepId: 'step-2', idempotencyKey: 'op-key', expectedVersion: 3 },
      });
      expect(seen).toEqual({ jobId: 'job-7', stepId: 'step-2', idempotencyKey: 'op-key', expectedVersion: 3 });
      expect(check).toMatchObject({ checked: true, verified: false, status: 'failed', source: 'postcondition' });
      expect(check.detail).toBe('Mailbox readback shows no sent item.');
      expect(check.observedEffect).toContain('mailto:client@example.test');
    } finally {
      cleanup();
    }
  });

  it('marks the outcome unknown when the verification provider is unavailable', () => {
    const cleanup = registerToolOutcomeVerifier('payment', () => { throw new Error('Readback provider offline'); });
    try {
      const check = verifyToolOutcome('payment', { amount: 50, to: 'vendor@example.test' }, { status: 'ok', content: 'Payment sent.' });
      expect(check).toMatchObject({ checked: true, verified: false, status: 'unknown', source: 'postcondition' });
      expect(check.detail).toContain('could not run');
      expect(check.detail).toContain('Readback provider offline');
    } finally {
      cleanup();
    }
  });

  it('keeps write_file and schedule_task success text as reported-success and flags declines', () => {
    const saved = verifyToolOutcome('write_file', { path: '/notes/a.txt' }, { status: 'ok', content: 'Saved /notes/a.txt (5 characters).' });
    expect(saved).toMatchObject({
      checked: false, verified: false, status: 'reported-success', reportedSuccess: true, source: 'reported-success',
    });
    expect(saved.detail).toContain('no independent file read or hash');
    expect(saved.observedEffect).toContain('/notes/a.txt');
    expect(saved.rollback).toContain('checkpoints');

    const cleanup = registerToolOutcomeVerifier('write_file', () => ({
      verified: false, detail: 'The saved file hash differs from the written bytes.',
    }));
    try {
      const mismatch = verifyToolOutcome('write_file', { path: '/notes/a.txt' }, { status: 'ok', content: 'Saved /notes/a.txt (5 characters).' });
      expect(mismatch).toMatchObject({ checked: true, verified: false, status: 'failed', source: 'postcondition' });
      expect(mismatch.detail).toContain('hash differs');
    } finally {
      cleanup();
    }

    const declined = verifyToolOutcome('write_file', { path: '/notes/a.txt' }, { status: 'ok', content: 'The user declined, or did not answer in time. Nothing was written.' });
    expect(declined).toMatchObject({ checked: true, verified: false, status: 'failed', source: 'result-text' });
    expect(declined.detail).toContain('Nothing was written');

    const schedule = verifyToolOutcome('schedule_task', { title: 'Call' }, { status: 'ok', content: 'Saved the schedule for tomorrow.' });
    expect(schedule).toMatchObject({ checked: false, verified: false, status: 'reported-success', source: 'reported-success' });
    expect(schedule.detail).toContain('no independent schedule-store read');
    expect(verifyToolOutcome('schedule_task', { title: 'Call' }, { status: 'ok', content: 'Nothing was saved: the date was missing.' }))
      .toMatchObject({ checked: true, verified: false, status: 'failed', source: 'result-text' });
  });

  it('leaves mutating tools without a check unverified and records what they targeted', () => {
    const unknown = verifyToolOutcome('manage_document', { action: 'write', file: 'report.docx' }, { status: 'ok', content: 'Updated the document.' });
    expect(unknown).toMatchObject({ checked: false, verified: false, status: 'unverified', source: 'none' });
    expect(unknown.observedEffect).toContain('report.docx');
    expect(unknown.observedEffect).toContain('Updated the document.');
    expect(unknown.rollback).toContain('checkpoints');

    const negative = verifyToolOutcome('manage_document', { action: 'write', file: 'report.docx' }, { status: 'ok', content: 'Could not reach the storage folder.' });
    expect(negative).toMatchObject({ checked: true, verified: false, status: 'failed', source: 'result-text' });

    const errored = verifyToolOutcome('payment', { amount: 50, to: 'vendor@example.test' }, { status: 'error', error: 'card declined' });
    expect(errored).toMatchObject({ checked: true, verified: false, status: 'failed', source: 'result-text' });
    expect(errored.detail).toBe('card declined');
  });

  it('lets a tool family register and remove its own postcondition check', () => {
    const cleanup = registerToolOutcomeVerifier('manage_document', ({ args, content }) => ({
      verified: content.includes('verified'), observedEffect: `Checked ${String(args.file)}: ${content}`,
    }));
    try {
      const good = verifyToolOutcome('manage_document', { action: 'write', file: 'report.docx' }, { status: 'ok', content: 'Saved and verified in the project folder.' });
      expect(good).toMatchObject({ checked: true, verified: true, status: 'verified', source: 'postcondition' });
      expect(good.observedEffect).toContain('Checked report.docx');
      const bad = verifyToolOutcome('manage_document', { action: 'write', file: 'report.docx' }, { status: 'ok', content: 'Saved, but read-back failed.' });
      expect(bad).toMatchObject({ checked: true, verified: false, status: 'failed', source: 'postcondition' });
    } finally {
      cleanup();
    }
    expect(verifyToolOutcome('manage_document', { action: 'write', file: 'report.docx' }, { status: 'ok', content: 'Saved and verified.' }))
      .toMatchObject({ source: 'none', status: 'unverified', verified: false });
  });

  it('classifies external tool failures distinctly instead of treating them as completion', () => {
    expect(classifyToolFailure({ status: 'error', content: 'Tool disabled for this chat.' })).toBe('tool_disabled');
    expect(classifyToolFailure({ status: 'error', errorCode: 'TOOL_DISABLED', error: 'Not available.' })).toBe('tool_disabled');
    expect(classifyToolFailure({ status: 'error', error: 'Permission denied by the person.' })).toBe('permission_denied');
    expect(classifyToolFailure({ status: 'error', error: 'Request timed out.' })).toBe('timed_out');
    expect(classifyToolFailure({ status: 'error', error: 'File not found.' })).toBe('not_found');
    expect(classifyToolFailure({ status: 'error', error: 'SMTP server rejected the message.' })).toBe('failed');
    expect(classifyToolFailure({ status: 'ok', content: 'Partially completed: 2 of 4 files were saved.' })).toBe('incomplete');
    expect(classifyToolFailure({ status: 'ok', content: 'Waiting for the person to approve this action.' })).toBe('needs_user');
    expect(classifyToolFailure({ status: 'ok', content: 'Needs user confirmation before continuing.' })).toBe('needs_user');
    expect(classifyToolFailure({ status: 'ok', content: 'No email account is connected yet.' })).toBe('failed');
    expect(classifyToolFailure({ status: 'ok', content: 'Sent "Invoice 7" to client@example.test.' })).toBeNull();
    expect(classifyToolFailure({ status: 'ok', content: 'All good.' })).toBeNull();
  });

  it('describes targets without leaking unrelated values and gives sensible rollback hints', () => {
    expect(describeTargets({ to: 'a@example.test, b@example.test', api_key: 'secret' })).toBe('Targets: mailto:a@example.test, mailto:b@example.test.');
    expect(describeTargets({ api_key: 'secret' })).toBe('');
    expect(rollbackHintFor('run_shell')).toContain('system state');
    expect(rollbackHintFor('delete_file')).toContain('Recently deleted');
    expect(rollbackHintFor('other_tool')).toContain('Check the result');
  });
});
