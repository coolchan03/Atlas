import { formatErrorReport } from '../../src/atlasTools/supportReport';

it('puts the plain error explanation before the redacted support logs', () => {
  const err = new Error('disk full for sam@example.com at /home/sam/notes.txt token=abc12345');
  const text = formatErrorReport('Import failed', err, 'Atlantis logs\nPROBLEMS (none)');
  expect(text).toContain('What failed: Import failed');
  expect(text).toContain('Likely cause: The phone is out of storage.');
  expect(text).toContain('Next step:');
  expect(text).toContain('Atlantis logs\nPROBLEMS (none)');
  expect(text).not.toContain('sam@example.com');
  expect(text).not.toContain('/home/sam');
  expect(text).not.toContain('abc12345');
  expect(formatErrorReport('Import failed', err)).not.toContain('Atlantis logs');
});
