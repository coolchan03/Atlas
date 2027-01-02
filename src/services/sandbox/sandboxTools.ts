/**
 * The playground tools the model calls:
 * - run_code: runs a program and returns its output, or runs test cases (new, or a saved suite) one by one.
 * - check_page: loads a web page it wrote with network access and reports its errors, visible text and control check.
 */
import { sandboxLanguage, sandboxModeText, type SandboxLanguage } from './languages';
import { pythonReport } from './pythonCheck';
import { markupReport } from './markupCheck';
import { cFamilyReport } from './cFamilyCheck';
import { pythonSandbox } from './pythonSandbox';
import { typescriptCompiler, typescriptReport } from './typescriptCompiler';
import { codeSandbox, SandboxResult } from './codeSandbox';
import type { SandboxControlReport } from './sandboxPage';
import { MAX_TEST_CASES } from './limits';
import { SuiteCase, findSuite, saveSuite, useTestSuites } from './testSuites';
import { withActivity } from '../agentActivity';
import { runOnSandboxBackend, selectedSandboxBackend, useSandboxBackends } from './sandboxBackends';
import { isEngineLanguage, runEngine } from './runEngine';
import { ONLINE_OFF, runOnline, type OnlineLanguageId } from './onlineCompilers';

interface TestCase { name?: string; code?: string; input?: string }

/** Whether a tool result is a failure the model is told about. Used for the activity log. */
const isRunFailure = (r: string): boolean => r.startsWith('The code failed.') || r.startsWith('FAIL ') || r.includes('\nFAIL ');
const isPageFailure = (r: string): boolean => r.startsWith('The page reported problems');

/** One line for the activity log: the first line of the program, or how many test cases. */
function codeSummary(args: Record<string, unknown>): string {
  if (args.suite) return `suite "${String(args.suite)}"`;
  if (args.tests !== undefined && args.tests !== '') {
    try { const n = (JSON.parse(String(args.tests)) as unknown[]).length; return `${n} test case${n === 1 ? '' : 's'}`; } catch { return 'test cases'; }
  }
  const first = String(args.code ?? '').split('\n').find((l) => l.trim()) ?? '';
  return first.trim().slice(0, 120) || '(empty program)';
}

/** One program's result as the model reads it. */
function describeRun(result: SandboxResult): string {
  if (result.ok) return result.output || 'The code ran and printed nothing.';
  const before = result.output ? `\nOutput before the error:\n${result.output}` : '';
  return `The code failed.\n${result.error ?? 'Unknown error.'}${before}`;
}

/** Runs each case on its own, so one failure does not hide the rest. */
async function runTestCases(cases: SuiteCase[]): Promise<string> {
  if (cases.length === 0) throw new Error('The suite has no test cases, so there is nothing to check.');
  const lines: string[] = [];
  let passed = 0;
  for (const [i, c] of cases.entries()) {
    const name = c.name || `test ${i + 1}`;
    const result = await codeSandbox.run(c.code, c.input).catch((e: Error) => ({ ok: false, output: '', error: e.message }));
    if (result.ok) { passed++; lines.push(`PASS ${name}`); }
    else lines.push(`FAIL ${name}: ${result.error ?? 'unknown error'}`);
  }
  lines.push(`${passed} of ${cases.length} passed.`);
  return lines.join('\n');
}

function parseCases(raw: unknown): SuiteCase[] {
  let parsed: TestCase[];
  try { parsed = JSON.parse(String(raw)) as TestCase[]; } catch { throw new Error('tests must be a JSON list of {"name", "code", "input"} objects.'); }
  if (!Array.isArray(parsed) || parsed.length === 0) throw new Error('tests must be a non-empty JSON list.');
  if (parsed.length > MAX_TEST_CASES) throw new Error(`Run at most ${MAX_TEST_CASES} test cases in one call.`);
  return parsed.map((c, i) => ({ name: c.name || `test ${i + 1}`, code: String(c.code ?? ''), input: String(c.input ?? '') }));
}

/** The text a program reads as input: the file it names (read the way read_file reads it), else the input given. */
async function inputFor(args: Record<string, unknown>): Promise<string> {
  if (args.file === undefined || args.file === '') return String(args.input ?? '');
  const { readFile } = require('../../atlasTools/deviceTools') as typeof import('../../atlasTools/deviceTools');
  const text = await readFile(String(args.file));
  if (/^(File not found|Could not read this file)/.test(text)) throw new Error(text);
  return text;
}

/** A compiled language with online compilers off: checked for mistakes where the phone can, never run. */
function checkOffline(lang: SandboxLanguage, code: string): string {
  if (['java', 'c', 'cpp', 'csharp'].includes(lang.id)) return `${cFamilyReport(lang.name, code)}\n${ONLINE_OFF}`;
  return `Not run. ${ONLINE_OFF}`;
}

/** The report for a language the phone checks but does not run, or null for a language that runs. */
function checkWithoutRunning(lang: SandboxLanguage, code: string): string | null {
  if (lang.id === 'html' || lang.id === 'css') return markupReport(lang.id, code);
  if (lang.mode === 'online') return useSandboxBackends.getState().onlineCompilers ? null : checkOffline(lang, code);
  if (lang.mode !== 'run') return `Not run. ${sandboxModeText(lang)}`;
  return null;
}

/** Test cases always run in the JavaScript playground. Refuse another language rather than run it as JavaScript. */
function refuseNonJavaScriptCases(args: Record<string, unknown>): void {
  const hasLanguage = args.language !== undefined && args.language !== '';
  const hasCases = (args.suite !== undefined && args.suite !== '') || (args.tests !== undefined && args.tests !== '');
  if (hasLanguage && hasCases && sandboxLanguage(String(args.language))?.id !== 'javascript') {
    throw new Error('Test cases run as JavaScript only. Set language to javascript, or run one program at a time with run_code.');
  }
}

/** Compiles TypeScript on the phone, then runs the JavaScript it produces. A syntax error is reported by line and not run. */
async function runTypeScript(code: string, args: Record<string, unknown>): Promise<string> {
  const compiled = await typescriptCompiler.compile(code);
  if (!compiled.ok) return compiled.problems.length ? typescriptReport(compiled.problems) : `The TypeScript compile failed.\n${compiled.error ?? 'Unknown error.'}`;
  return describeRun(await codeSandbox.run(compiled.js, await inputFor(args)));
}

async function dispatchRunCode(args: Record<string, unknown>): Promise<string> {
  refuseNonJavaScriptCases(args);
  if (args.suite !== undefined && args.suite !== '') {
    const name = String(args.suite);
    const cases = findSuite(name);
    if (!cases) {
      const saved = Object.keys(useTestSuites.getState().suites);
      throw new Error(`There is no saved suite called "${name}".${saved.length ? ' Saved suites: '.concat(String(saved.join(', ')), '.') : ' No suites are saved yet.'}`);
    }
    return runTestCases(cases);
  }
  if (args.tests !== undefined && args.tests !== '') {
    const cases = parseCases(args.tests);
    if (args.save_as !== undefined && args.save_as !== '') {
      const problem = saveSuite(String(args.save_as), cases);
      if (problem) throw new Error(problem);
    }
    return runTestCases(cases);
  }
  const code = String(args.code ?? '');
  if (!code.trim()) throw new Error('Missing required parameter: code');
  const lang = args.language !== undefined && args.language !== '' ? sandboxLanguage(String(args.language)) : sandboxLanguage('javascript');
  if (!lang) throw new Error(`The sandbox does not know the language "${String(args.language)}".`);
  const checked = checkWithoutRunning(lang, code);
  if (checked !== null) return checked;
  return runProgramWith(lang, code, args);
}

/** Runs a program the sandbox knows how to run: on the chosen docker or SSH backend when one is picked, else locally. */
async function runProgramWith(lang: SandboxLanguage, code: string, args: Record<string, unknown>): Promise<string> {
  // A chosen docker or SSH backend runs JavaScript and Python off this device; JSON stays local, and a language those
  // backends do not know comes back with a clear reason instead of quietly running in the phone's sandbox.
  if (selectedSandboxBackend() !== 'local' && lang.id !== 'json') {
    const result = await runOnSandboxBackend(lang.id, code, { input: await inputFor(args) });
    return describeRun(result ?? { ok: false, output: '', error: 'The chosen backend did not run the program.' });
  }
  if (lang.id === 'typescript') return runTypeScript(code, args);
  if (lang.id === 'python') {
    const syntax = pythonReport(code);
    if (!syntax.startsWith('Python check: no syntax problems')) return syntax;
    return describeRun(await pythonSandbox.run(code, await inputFor(args)));
  }
  if (isEngineLanguage(lang.id)) return describeRun(await runEngine(lang.id, code, await inputFor(args)));
  if (lang.mode === 'online') return describeRun(await runOnline(lang.id as OnlineLanguageId, code, await inputFor(args)));
  return describeRun(await codeSandbox.run(code, await inputFor(args)));
}

export function runSandboxTool(args: Record<string, unknown>): Promise<string> {
  return withActivity({ area: 'code', tool: 'run_code', summary: codeSummary(args), run: () => dispatchRunCode(args), failed: isRunFailure });
}

/** The page's title for the activity log, else its size. */
function pageSummary(html: string): string {
  const title = /<title>([^<]{0,80})/i.exec(html)?.[1]?.trim();
  return title ? `page "${title}"` : `page (${html.length} characters)`;
}

/** One line about the controls the page check pressed, or '' when the page has none. */
function controlsLine(controls: SandboxControlReport | undefined): string {
  if (!controls || controls.total === 0) return '';
  const inactive = controls.inactive.length ? ` No visible change: ${controls.inactive.join(', ')}.` : ' Every control changed the page.';
  return `\nControls: ${controls.exercised} of ${controls.total} pressed or changed.${inactive}`;
}

async function dispatchCheckPage(html: string): Promise<string> {
  // Press every control the page shows, so a dead button, switch or slider is reported instead of hidden.
  const result = await codeSandbox.checkPage(html, { exerciseControls: true });
  const text = result.output ? `\nVisible text:\n${result.output}` : '\nVisible text: (none)';
  const controls = controlsLine(result.controls);
  if (result.ok) return `The page loaded with no errors.${controls}${text}`;
  return `The page reported problems:\n${result.error ?? 'Unknown error.'}${controls}${text}`;
}

export function runCheckPageTool(args: Record<string, unknown>): Promise<string> {
  const html = String(args.html ?? '');
  if (!html.trim()) return Promise.reject(new Error('Missing required parameter: html'));
  return withActivity({ area: 'code', tool: 'check_page', summary: pageSummary(html), run: () => dispatchCheckPage(html), failed: isPageFailure });
}

/**
 * run_checks: a build or test check for code the model wrote. It runs a saved suite or a list of cases in the same
 * playground (network access, a time limit per case, output captured) and ends with one verdict line the model acts on.
 */
export function runChecksTool(args: Record<string, unknown>): Promise<string> {
  const hasSuite = args.suite !== undefined && args.suite !== '';
  const hasTests = args.tests !== undefined && args.tests !== '';
  if (!hasSuite && !hasTests) return Promise.reject(new Error('Give a saved suite name, or a JSON list of tests.'));
  return withActivity({
    area: 'code', tool: 'run_checks', summary: codeSummary(args),
    run: async () => {
      const body = await dispatchRunCode(args);
      const counted = /(\d+) of (\d+) passed\.$/.exec(body.trim());
      const verdict = counted && counted[1] === counted[2] ? 'CHECKS PASSED' : 'CHECKS FAILED';
      return `${body}\n${verdict}`;
    },
    failed: (r) => r.endsWith('CHECKS FAILED'),
  });
}

/** Runs a saved suite by name, as run_code does. The activity screen uses it for its Run button. */
export function runSavedSuite(name: string): Promise<string> {
  return runSandboxTool({ suite: name });
}
