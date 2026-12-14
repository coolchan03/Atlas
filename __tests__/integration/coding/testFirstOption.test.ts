/**
 * With test_first on, coding_task runs the test-first loop: it runs the test command after each try, and when the loop
 * stops it reports the last failure. Fakes sit at the device boundary only: the model call, the file calls and the test runner.
 */
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { runCodingTask, TEST_FIRST_ATTEMPTS } from '../../../src/coding/codingTool';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => {
  const readFile = jest.fn();
  // The coding tool reads whole files through readWholeText; here it reads the same fake files as readFile.
  const readWholeText = async (path: string) => { const text = String(await readFile(path)); return text.startsWith('File not found') ? null : text; };
  return { readFile, readWholeText, writeFile: jest.fn() };
});

beforeEach(() => {
  jest.clearAllMocks();
  (DT.readFile as jest.Mock).mockResolvedValue('File not found: CODING_RULES.md');
  (DT.writeFile as jest.Mock).mockResolvedValue('Wrote');
  (completeSmallTask as jest.Mock).mockResolvedValue(
    JSON.stringify({ files: [{ path: 'src/totals.ts', content: 'export const total = 0;', summary: 'Totals stub.' }] }),
  );
});

it('runs the test command after each try and reports the last failure when the loop stops', async () => {
  let runs = 0;
  const runTests = jest.fn(async (command: string) => {
    runs += 1;
    return { passed: false, output: `FAIL ${command} (run ${runs})` };
  });

  const reply = await runCodingTask('Add a totals helper', {
    testFirst: { command: 'npx jest __tests__/unit/totals', runTests },
  });

  expect(runTests).toHaveBeenCalledTimes(TEST_FIRST_ATTEMPTS);
  expect(runTests).toHaveBeenCalledWith('npx jest __tests__/unit/totals');
  expect(reply).toContain(`Tests still fail after ${TEST_FIRST_ATTEMPTS} attempts`);
  expect(reply).toContain(`FAIL npx jest __tests__/unit/totals (run ${TEST_FIRST_ATTEMPTS})`);
});
