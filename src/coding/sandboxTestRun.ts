/**
 * The Test in sandbox button: runs the files the last coding task wrote through the sandbox and says what happened. JavaScript, TypeScript,
 * Python and JSON are run; HTML is loaded as a page; CSS and Java are checked for structure. Anything else is listed as not testable.
 * It writes nothing and needs no model, so it works even while the model is busy.
 */
import { runCheckPageTool, runSandboxTool } from '../services/sandbox/sandboxTools';
import { buildSitePreview } from './sitePreview';
import { verifyWebsiteFiles } from './websitePreview';

export interface TestableFile { path: string; content: string }
export interface FileTestResult { path: string; kind: 'passed' | 'failed' | 'skipped'; detail: string }

const LANGUAGE_BY_EXTENSION: Record<string, string> = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', py: 'python', json: 'json', css: 'css', java: 'java',
};
/** The most files one press tests, so a big project does not hold the phone for minutes. */
export const MAX_TEST_FILES = 8;

const extensionOf = (path: string): string => (path.split('.').pop() ?? '').toLowerCase();
const firstLines = (text: string, count: number): string => text.trim().split('\n').slice(0, count).join('\n').slice(0, 400);

/** Whether a sandbox answer means the file has a problem. */
export function isFailure(result: string): boolean {
  const head = result.trimStart();
  if (/^(The code failed\.|The page reported problems)/.test(head)) return true;
  const first = head.split('\n')[0];
  if (/ check:/.test(first)) return !/no (structure|syntax) problems found/.test(first);
  return /^TypeScript\b.*\b(error|problem)/i.test(first);
}

/** Tests one file. A thrown error from the sandbox is reported as a failure, never lost. */
export async function testFile(file: TestableFile): Promise<FileTestResult> {
  const ext = extensionOf(file.path);
  if (!file.content.trim()) return { path: file.path, kind: 'skipped', detail: 'The file is empty.' };
  try {
    const result = ext === 'html' || ext === 'htm'
      ? await runCheckPageTool({ html: file.content })
      : LANGUAGE_BY_EXTENSION[ext] ? await runSandboxTool({ code: file.content, language: LANGUAGE_BY_EXTENSION[ext] }) : null;
    if (result === null) return { path: file.path, kind: 'skipped', detail: `The sandbox cannot test .${ext || 'this kind of'} files.` };
    return { path: file.path, kind: isFailure(result) ? 'failed' : 'passed', detail: firstLines(result, 4) };
  } catch (e) {
    return { path: file.path, kind: 'failed', detail: String((e as Error)?.message || e) };
  }
}

/** The chat text for a sandbox test of these files: one block per file, then one verdict line. */
export async function testWrittenFiles(files: ReadonlyArray<TestableFile>): Promise<string> {
  if (!files.length) return 'There is nothing to test yet. Ask for some code first, then press Test in sandbox.';
  // A website is tested as one page: its local CSS and JS are inlined, its scripts run, and each visible control is
  // pressed or changed. Testing the HTML alone would miss linked scripts and wrongly fail scripts that use the page.
  const page = files.find((file) => /\.html?$/i.test(file.path));
  if (page) {
    const built = buildSitePreview([...files], page.path);
    if (built.entryPath && built.document) {
      const check = await verifyWebsiteFiles([...files], built.entryPath);
      const detail = check.ok ? check.message : (check.problems.length ? check.problems.map((p) => `- ${p}`).join('\n') : check.message);
      const head = `${check.ok ? 'PASS' : 'FAIL'} ${built.entryPath}`;
      const verdict = check.ok
        ? `The website passed the preview check (${check.checkedBy === 'sandbox' ? 'page sandbox' : 'static check only'}).`
        : 'The website has problems.';
      return `Sandbox test of the last coding run:\n\n${head}\n${detail}\n\n${verdict}`;
    }
  }
  const picked = files.slice(0, MAX_TEST_FILES);
  const results: FileTestResult[] = [];
  for (const file of picked) results.push(await testFile(file));
  const blocks = results.map((r) => `${r.kind === 'passed' ? 'PASS' : r.kind === 'failed' ? 'FAIL' : 'SKIP'} ${r.path}\n${r.detail}`);
  const failed = results.filter((r) => r.kind === 'failed').length;
  const tested = results.filter((r) => r.kind !== 'skipped').length;
  const more = files.length > picked.length ? `\n${files.length - picked.length} more files were not tested. Press the button again after fixing these.` : '';
  const verdict = !tested ? 'Nothing here can run in the sandbox.' : failed ? `${failed} of ${tested} tested files have problems.` : `All ${tested} tested files passed.`;
  return `Sandbox test of the last coding run:\n\n${blocks.join('\n\n')}${more}\n\n${verdict}`;
}
