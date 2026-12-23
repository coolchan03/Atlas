/**
 * Audit D05: the tool audit keeps the proposal, approval, execution, output, resources and verification separate.
 * These are the pure builders plus the store keeping the fields.
 */
import {
  auditDetails, changedResourcesFor, defaultVerification, isReadOnlyTool, redactAuditText, summarizeToolOutput,
  useToolAudit, type ToolAuditApproval,
} from '../../../../src/services/tools/toolAudit';

beforeEach(() => { useToolAudit.setState({ entries: [] }); });

describe('auditDetails', () => {
  it('records the proposal, approval, execution, resources and unverified state for a write tool', () => {
    const details = auditDetails({
      tool: 'write_file', args: { path: 'reports/q4.csv', content: 'secret body' },
      status: 'ok', content: 'Saved reports/q4.csv', approval: 'person-approved', executed: true,
    });
    expect(details.proposedAction).toBe('write_file(path=reports/q4.csv, content=secret body)');
    expect(details.approval).toBe('person-approved');
    expect(details.executed).toBe(true);
    expect(details.outputSummary).toBe('Saved reports/q4.csv');
    expect(details.changedResources).toEqual(['reports/q4.csv']);
    expect(details.verification).toBe('unverified');
    expect(details.verificationNote).toMatch(/no separate postcondition check/);
  });

  it('marks read-only tools as nothing to check and failures as failed', () => {
    const read = auditDetails({ tool: 'read_file', args: { path: 'notes.txt' }, status: 'ok', content: 'hello', approval: 'not-needed', executed: true });
    expect(read.verification).toBe('not-applicable');
    expect(isReadOnlyTool('read_file')).toBe(true);
    expect(isReadOnlyTool('write_file')).toBe(false);

    const failed = auditDetails({ tool: 'run_shell', args: { command: 'npm test' }, status: 'error', error: 'Exit code 1', approval: 'person-approved', executed: true });
    expect(failed.verification).toBe('failed');
    expect(failed.outputSummary).toBe('Exit code 1');
    expect(failed.verificationNote).toMatch(/reported an error/);
  });

  it('clears resources and execution when the person denied or the call was refused', () => {
    for (const approval of ['person-denied', 'refused'] as ToolAuditApproval[]) {
      const details = auditDetails({
        tool: 'write_file', args: { path: 'secret.txt' }, status: 'refused', error: 'The person did not allow the "write_file" tool.',
        approval, executed: true,
      });
      expect(details.executed).toBe(false);
      expect(details.changedResources).toEqual([]);
      expect(details.verification).toBe('not-applicable');
      expect(details.outputSummary).toMatch(/did not allow/);
    }
  });

  it('accepts an explicit verification result without guessing', () => {
    const details = auditDetails({
      tool: 'write_file', args: { path: 'a.txt' }, status: 'ok', content: 'saved', approval: 'person-approved', executed: true,
      verification: 'verified', verificationNote: 'Read back the saved text and it matched.',
    });
    expect(details.verification).toBe('verified');
    expect(details.verificationNote).toBe('Read back the saved text and it matched.');
  });

  it('separates resources by tool arguments, including mail recipients and urls', () => {
    expect(changedResourcesFor({ path: 'docs/invoice.pdf', url: 'https://example.test/a', to: ['client@example.test'], cc: 'boss@example.test' }))
      .toEqual(['docs/invoice.pdf', 'mailto:client@example.test', 'mailto:boss@example.test', 'https://example.test/a']);
    expect(changedResourcesFor({ to: 'C:\\work\\copy.txt', from: 'C:\\work\\src.txt' })).toEqual(['C:\\work\\src.txt', 'C:\\work\\copy.txt']);
    expect(changedResourcesFor({})).toEqual([]);
  });

  it('redacts credentials from output summaries and resource names', () => {
    expect(redactAuditText('Authorization: Bearer abcdef123456 and token=topsecret')).not.toContain('abcdef123456');
    expect(redactAuditText('token=topsecret1')).toBe('token=[redacted]');
    expect(redactAuditText('key sk-1234567890abcdef')).toBe('key [redacted]');
    const details = auditDetails({
      tool: 'write_file', args: { path: 'a.txt' }, status: 'error', error: 'Failed with api_key=sk-1234567890abcdef',
      approval: 'person-approved', executed: true,
    });
    expect(details.outputSummary).not.toContain('sk-1234567890abcdef');
    expect(details.outputSummary).toContain('[redacted]');
    expect(summarizeToolOutput('ok', 'x'.repeat(500))).toHaveLength(180);
    expect(summarizeToolOutput('empty')).toBe('');
  });

  it('keeps the fields when the store records an entry, and older entries stay valid', () => {
    const store = useToolAudit.getState();
    store.record({ tool: 'calculator', risk: 'read', inputSummary: 'expression=2+2', status: 'ok', at: 1, durationMs: 2 });
    store.record({
      tool: 'write_file', risk: 'write', inputSummary: 'path=notes.txt', status: 'ok', at: 2, durationMs: 3,
      ...auditDetails({ tool: 'write_file', args: { path: 'notes.txt' }, status: 'ok', content: 'saved', approval: 'person-approved', executed: true }),
    });
    const [entry, old] = useToolAudit.getState().entries;
    expect(entry.proposedAction).toBe('write_file(path=notes.txt)');
    expect(entry.approval).toBe('person-approved');
    expect(entry.executed).toBe(true);
    expect(entry.changedResources).toEqual(['notes.txt']);
    expect(old.verification).toBeUndefined();
    expect(old.tool).toBe('calculator');
  });

  it('classifies default verification for errors without execution', () => {
    expect(defaultVerification('write_file', 'error', true).verification).toBe('failed');
    expect(defaultVerification('write_file', 'refused', false).verification).toBe('not-applicable');
    expect(defaultVerification('write_file', 'ok', false).verification).toBe('not-applicable');
  });
});
