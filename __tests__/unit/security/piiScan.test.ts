import path from 'path';

const { scanText, scanRepo } = require('../../../scripts/security/pii-scan.cjs');

const rules = (file: string, text: string) => scanText(file, text).map((f: { rule: string }) => f.rule);

it('flags personal paths, mailboxes, team ids and device addresses', () => {
  expect(rules('docs/a.md', 'worktree `C:\\Users\\jdoe42\\work`')).toEqual(['windows-user-path']);
  expect(rules('docs/a.md', 'use `D:\\AI Projects\\App`')).toEqual(['named-drive-folder']);
  expect(rules('docs/a.md', 'mail jdoe+git@icloud.com')).toEqual(['personal-mailbox']);
  expect(rules('a.pbxproj', 'DEVELOPMENT_TEAM = AB12CD34EF;')).toEqual(['apple-team-id']);
  expect(rules('__tests__/x.ts', 'adb -s 192.168.43.7:46187 shell')).toEqual(['device-address']);
});

it('leaves placeholders alone', () => {
  expect(rules('docs/a.md', 'C:\\Users\\me\\.ssh\\id and you@icloud.com and DEVELOPMENT_TEAM = "";')).toEqual([]);
});

it('finds nothing in the tracked repository', () => {
  expect(scanRepo(path.resolve(__dirname, '../../..'))).toEqual([]);
});
