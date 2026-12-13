/** The Test in sandbox report. Java and CSS are check-only languages, so they run without a JavaScript engine. */
import { isFailure, MAX_TEST_FILES, testWrittenFiles } from '../../../src/coding/sandboxTestRun';

const GOOD_JAVA = 'public class A {\n  public static void main(String[] args) {\n    System.out.println("hi");\n  }\n}\n';
const BAD_JAVA = 'public class A {\n  public static void main(String[] args) {\n    System.out.println("hi");\n';

it('says there is nothing to test when no files were written', async () => {
  expect(await testWrittenFiles([])).toMatch(/nothing to test yet/);
});

it('passes good Java, fails broken Java, skips a file it cannot test, and ends with a verdict', async () => {
  const text = await testWrittenFiles([
    { path: 'A.java', content: GOOD_JAVA },
    { path: 'B.java', content: BAD_JAVA },
    { path: 'notes.md', content: '# notes' },
  ]);
  expect(text).toMatch(/PASS A\.java/);
  expect(text).toMatch(/FAIL B\.java/);
  expect(text).toMatch(/SKIP notes\.md/);
  expect(text).toMatch(/1 of 2 tested files have problems\./);
});

it('tests only the first files and says how many were left', async () => {
  const files = Array.from({ length: MAX_TEST_FILES + 2 }, (_, i) => ({ path: `F${i}.java`, content: GOOD_JAVA }));
  const text = await testWrittenFiles(files);
  expect(text).toMatch(/2 more files were not tested/);
  expect(text).toMatch(new RegExp(`All ${MAX_TEST_FILES} tested files passed\\.`));
});

it('reads sandbox answers: a run failure and a clean structure check', () => {
  expect(isFailure('The code failed.\nboom')).toBe(true);
  expect(isFailure('Java check: no structure problems found.')).toBe(false);
});
