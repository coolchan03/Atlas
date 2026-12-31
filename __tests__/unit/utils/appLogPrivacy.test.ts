import { appLogLines, clearAppLog, noteAppLog, sanitizeAppLogHistory } from '../../../src/utils/appLog';

describe('persistent app log privacy', () => {
  beforeEach(() => clearAppLog());

  it('redacts secrets, emails, Windows paths and long numeric identifiers before keeping a line', () => {
    noteAppLog('error', ['failed for jordan@example.com at C:\\Users\\Jordan Smith\\Documents\\Bank Statement.pdf token=sk-abcdef123456789 request 123456789']);
    const message = appLogLines()[0].message;
    for (const privateValue of ['jordan@example.com', 'C:\\Users', 'Bank Statement.pdf', 'sk-abcdef123456789', '123456789']) {
      expect(message).not.toContain(privateValue);
    }
    expect(message).toContain('[path]');
    expect(message).toContain('[email]');
    expect(message).toContain('[number]');
  });

  it('migrates old persisted log lines through the same redaction before exposing them', () => {
    const old = '2026-12-16T10:00:00.000Z [warn] could not read C:\\Users\\Jordan Smith\\Taxes\\return.pdf for jordan@example.com';
    const safe = sanitizeAppLogHistory(old);
    expect(safe).not.toContain('C:\\Users');
    expect(safe).not.toContain('return.pdf');
    expect(safe).not.toContain('jordan@example.com');
    expect(safe).toContain('[path]');
  });

  it('keeps useful short diagnostic numbers', () => {
    noteAppLog('log', ['loaded 8 GB model in 21 seconds at 17.5 tokens/sec']);
    expect(appLogLines()[0].message).toContain('8 GB');
    expect(appLogLines()[0].message).toContain('21 seconds');
    expect(appLogLines()[0].message).toContain('17.5 tokens/sec');
  });
});
