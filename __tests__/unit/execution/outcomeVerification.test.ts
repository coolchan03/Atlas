/** Post-state checks: an API "ok" is not proof the task happened; unknown mutating results stay unverified. */
import { describeTargets, registerToolOutcomeVerifier, rollbackHintFor, verifyToolOutcome } from '../../../src/execution/outcomeVerification';

describe('tool outcome verification', () => {
  it('treats read-only lookups as not needing a postcondition check', () => {
    const check = verifyToolOutcome('web_search', { query: 'vat rate' }, { status: 'ok', content: 'Results for vat rate' });
    expect(check).toMatchObject({ checked: false, verified: true, source: 'read-only' });
    expect(check.observedEffect).toContain('Results for vat rate');
    expect(check.rollback).toBe('No change was made.');
    expect(check.detail).toBeUndefined();
  });

  it('verifies an email send only when the mail tool reports a sent message', () => {
    const args = { action: 'send', to: 'client@example.test', body: 'Invoice 7' };
    const sent = verifyToolOutcome('email', args, { status: 'ok', content: 'Sent "Invoice 7" to client@example.test.' });
    expect(sent).toMatchObject({ checked: true, verified: true, source: 'postcondition' });
    expect(sent.observedEffect).toContain('mailto:client@example.test');
    expect(sent.observedEffect).toContain('Sent "Invoice 7"');
    expect(sent.rollback).toContain('sent items');

    const notConnected = verifyToolOutcome('email', args, {
      status: 'ok', content: 'No email account is connected yet. Open Coding rules, then Email account.',
    });
    expect(notConnected).toMatchObject({ checked: true, verified: false, source: 'postcondition' });
    expect(notConnected.detail).toContain('No email account is connected');
    expect(notConnected.observedEffect).toContain('No email account is connected');
    expect(verifyToolOutcome('email', { action: 'list' }, { status: 'ok', content: 'Inbox messages' })).toMatchObject({ source: 'read-only' });
  });

  it('verifies write_file and schedule_task success text and flags declined or empty writes', () => {
    const saved = verifyToolOutcome('write_file', { path: '/notes/a.txt' }, { status: 'ok', content: 'Saved /notes/a.txt (5 characters).' });
    expect(saved).toMatchObject({ checked: true, verified: true });
    expect(saved.observedEffect).toContain('/notes/a.txt');
    expect(saved.rollback).toContain('checkpoints');

    const declined = verifyToolOutcome('write_file', { path: '/notes/a.txt' }, { status: 'ok', content: 'The user declined, or did not answer in time. Nothing was written.' });
    expect(declined).toMatchObject({ checked: true, verified: false });
    expect(declined.detail).toContain('Nothing was written');

    expect(verifyToolOutcome('schedule_task', { title: 'Call' }, { status: 'ok', content: 'Saved the schedule for tomorrow.' })).toMatchObject({ checked: true, verified: true });
    expect(verifyToolOutcome('schedule_task', { title: 'Call' }, { status: 'ok', content: 'Nothing was saved: the date was missing.' })).toMatchObject({ checked: true, verified: false });
  });

  it('leaves mutating tools without a check unverified and records what they targeted', () => {
    const unknown = verifyToolOutcome('manage_document', { action: 'write', file: 'report.docx' }, { status: 'ok', content: 'Updated the document.' });
    expect(unknown).toMatchObject({ checked: false, verified: false, source: 'none' });
    expect(unknown.observedEffect).toContain('report.docx');
    expect(unknown.observedEffect).toContain('Updated the document.');
    expect(unknown.rollback).toContain('checkpoints');

    const negative = verifyToolOutcome('manage_document', { action: 'write', file: 'report.docx' }, { status: 'ok', content: 'Could not reach the storage folder.' });
    expect(negative).toMatchObject({ checked: true, verified: false, source: 'result-text' });

    const errored = verifyToolOutcome('payment', { amount: 50, to: 'vendor@example.test' }, { status: 'error', error: 'card declined' });
    expect(errored).toMatchObject({ checked: true, verified: false, source: 'result-text' });
    expect(errored.detail).toBe('card declined');
  });

  it('lets a tool family register and remove its own postcondition check', () => {
    const cleanup = registerToolOutcomeVerifier('manage_document', ({ args, content }) => ({
      verified: content.includes('verified'), observedEffect: `Checked ${String(args.file)}: ${content}`,
    }));
    try {
      const good = verifyToolOutcome('manage_document', { action: 'write', file: 'report.docx' }, { status: 'ok', content: 'Saved and verified in the project folder.' });
      expect(good).toMatchObject({ checked: true, verified: true, source: 'postcondition' });
      expect(good.observedEffect).toContain('Checked report.docx');
      const bad = verifyToolOutcome('manage_document', { action: 'write', file: 'report.docx' }, { status: 'ok', content: 'Saved, but read-back failed.' });
      expect(bad).toMatchObject({ checked: true, verified: false, source: 'postcondition' });
    } finally {
      cleanup();
    }
    expect(verifyToolOutcome('manage_document', { action: 'write', file: 'report.docx' }, { status: 'ok', content: 'Saved and verified.' })).toMatchObject({ source: 'none' });
  });

  it('describes targets without leaking unrelated values and gives sensible rollback hints', () => {
    expect(describeTargets({ to: 'a@example.test, b@example.test', api_key: 'secret' })).toBe('Targets: mailto:a@example.test, mailto:b@example.test.');
    expect(describeTargets({ api_key: 'secret' })).toBe('');
    expect(rollbackHintFor('run_shell')).toContain('system state');
    expect(rollbackHintFor('delete_file')).toContain('Recently deleted');
    expect(rollbackHintFor('other_tool')).toContain('Check the result');
  });
});
