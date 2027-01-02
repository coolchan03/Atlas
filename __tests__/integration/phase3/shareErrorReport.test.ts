/** Sharing one error includes redacted support logs and never puts raw secrets in the report. */
import { installNativeBoundary } from '../../harness/nativeBoundary';

it('writes an error report with the support logs, then opens the share sheet', async () => {
  installNativeBoundary({ fs: true });
  const RNFS = require('react-native-fs');
  RNFS.writeFile = jest.fn(async () => undefined);
  const shareItemModule = require('../../../src/utils/shareItem');
  const shareSpy = jest.spyOn(shareItemModule, 'shareItem').mockResolvedValue(true);
  const { shareErrorReport } = require('../../../src/atlasTools/supportReport');
  const err = new Error('disk full for sam@example.com at /home/sam/notes.txt token=abc12345');
  const ok = await shareErrorReport('Import failed', err);
  expect(ok).toBe(true);
  expect(RNFS.writeFile).toHaveBeenCalledTimes(1);
  const [path, report, encoding] = (RNFS.writeFile as jest.Mock).mock.calls[0] as [string, string, string];
  expect(path).toMatch(/atlas-error\.txt$/);
  expect(encoding).toBe('utf8');
  expect(report).toContain('What failed: Import failed');
  expect(report).toContain('Atlantis logs');
  expect(report).not.toContain('sam@example.com');
  expect(report).not.toContain('/home/sam');
  expect(report).not.toContain('abc12345');
  expect(shareSpy).toHaveBeenCalledWith({ file: path, title: 'Atlantis error details' });
});
