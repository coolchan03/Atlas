/**
 * The report that "Share all logs" and "Copy all logs" produce must not carry tokens, emails, file paths or
 * coordinates from the app's own log lines.
 */
import { gatherSupportReport } from '../../src/atlasTools/supportReport';
import { clearAppLog, noteAppLog } from '../../src/utils/appLog';

beforeEach(() => clearAppLog());

it('the shared report leaves out a token, an email, a file path and a location', async () => {
  noteAppLog('log', ['sync with token sk-abcdef123456789 for jordan@example.com at /storage/emulated/0/Docs/notes.txt near 51.50735, -0.12776']);
  const report = await gatherSupportReport();
  expect(report).not.toContain('sk-abcdef123456789');
  expect(report).not.toContain('jordan@example.com');
  expect(report).not.toContain('/storage/emulated');
  expect(report).not.toContain('51.50735');
  expect(report).toContain('[redacted]');
});
