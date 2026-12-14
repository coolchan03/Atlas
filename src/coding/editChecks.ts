/**
 * Checks each file a coding run writes, right after it is written, without running it: JSON that does not parse, brackets
 * that do not balance in JavaScript and TypeScript, and the Python, C-family and CSS checks the sandbox already has. HTML is
 * left out, since a page may leave tags such as <p> and <li> open on purpose.
 * The coding run gets one try to fix what is found, and anything left is said in the chat. A check that cannot judge a file
 * type says nothing about it. Pure.
 */
import { checkPython, type CodeIssue } from '../services/sandbox/pythonCheck';
import { checkCFamily } from '../services/sandbox/cFamilyCheck';
import { checkCss } from '../services/sandbox/markupCheck';

const JS_FILE = /\.(m?js|cjs|jsx|ts|tsx|mts|cts)$/i;

/**
 * Where a "/" can start a regular expression rather than divide: after these characters, after "=>" or a keyword such as
 * return, or at the start of a line. Not after "<", ">" or "}", where it is the end of a JSX tag.
 */
const BEFORE_REGEX = /(?:[(,=:[!&|?{;+\-*%~^]|=>|\b(?:return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await))$/;

/**
 * Brackets in JavaScript and TypeScript, ignoring comments, strings, template text and regular expressions. A quote starts a
 * string only when the string closes on the same line, so an apostrophe in JSX text ("Don't") is not read as one.
 */
export function checkJsBrackets(source: string): CodeIssue[] {
  const issues: CodeIssue[] = [];
  const stack: { ch: string; line: number }[] = [];
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  const lines = source.split('\n');
  let inBlock = false;
  // Each entry is a template string open at that depth; "${" inside it pushes a "{" that closes back into the template.
  let inTemplate = false;
  const templateDepth: number[] = [];
  lines.forEach((raw, index) => {
    const lineNo = index + 1;
    let code = '';
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (inBlock) { if (raw.startsWith('*/', i)) { inBlock = false; i++; } continue; }
      if (inTemplate) {
        if (ch === '\\') { i++; continue; }
        if (ch === '`') { inTemplate = false; continue; }
        if (raw.startsWith('${', i)) { inTemplate = false; templateDepth.push(stack.length); stack.push({ ch: '{', line: lineNo }); i++; }
        continue;
      }
      if (raw.startsWith('//', i)) break;
      if (raw.startsWith('/*', i)) { inBlock = true; i++; continue; }
      if (ch === '`') { inTemplate = true; continue; }
      if (ch === '"' || ch === "'") {
        // A quote right after a letter or digit is an apostrophe in JSX text ("Couldn't"); code never puts one there.
        if (/[A-Za-z0-9]/.test(raw[i - 1] ?? '')) continue;
        let k = i + 1;
        while (k < raw.length && raw[k] !== ch) k += raw[k] === '\\' ? 2 : 1;
        if (k < raw.length) { i = k; continue; }
        // No closing quote on this line: plain text, such as an apostrophe in JSX.
        continue;
      }
      if (ch === '/' && BEFORE_REGEX.test(code.trimEnd() || '(')) {
        let k = i + 1; let inClass = false;
        while (k < raw.length && (inClass || raw[k] !== '/')) {
          if (raw[k] === '\\') k++; else if (raw[k] === '[') inClass = true; else if (raw[k] === ']') inClass = false;
          k++;
        }
        if (k < raw.length) { i = k; code += ' '; continue; }
      }
      code += ch;
      if ('([{'.includes(ch)) stack.push({ ch, line: lineNo });
      else if (ch in pairs) {
        const open = stack.pop();
        if (!open || open.ch !== pairs[ch]) {
          issues.push({ line: lineNo, message: `"${ch}" does not match an earlier "${open ? open.ch : ch}".` });
          if (open) stack.push(open);
        } else if (ch === '}' && templateDepth.length && templateDepth[templateDepth.length - 1] === stack.length) {
          templateDepth.pop();
          inTemplate = true;
        }
      }
    }
  });
  for (const open of stack) issues.push({ line: open.line, message: `"${open.ch}" is never closed.` });
  if (inBlock) issues.push({ line: lines.length, message: 'A /* comment is never closed.' });
  if (inTemplate) issues.push({ line: lines.length, message: 'A ` template string is never closed.' });
  return issues;
}

function checkJson(text: string): CodeIssue[] {
  try { JSON.parse(text); return []; } catch (error) {
    const at = /position (\d+)/.exec(String((error as Error)?.message));
    const line = at ? text.slice(0, Number(at[1])).split('\n').length : 1;
    return [{ line, message: `This is not valid JSON: ${(error as Error).message}` }];
  }
}

/** The problems found in one file, or [] when the file looks fine or its type has no check. */
export function checkFile(path: string, text: string): CodeIssue[] {
  if (/\.json$/i.test(path) && !/tsconfig.*\.json$|jsconfig.*\.json$|\.vscode\//i.test(path)) return checkJson(text);
  if (JS_FILE.test(path)) return checkJsBrackets(text);
  if (/\.py$/i.test(path)) return checkPython(text);
  // Only the bracket findings: the semicolon rule cannot tell a statement that goes on to the next line.
  if (/\.(c|cc|cpp|h|hpp|java)$/i.test(path)) return checkCFamily(text).filter((i) => !/semicolon/.test(i.message));
  if (/\.css$/i.test(path)) return checkCss(text);
  return [];
}

/** One line per problem, as path:line: message, at most `max` lines; empty when every file is fine. */
export function editCheckReport(files: { path: string; text: string }[], max = 12): string {
  const lines: string[] = [];
  for (const file of files) for (const issue of checkFile(file.path, file.text)) lines.push(`${file.path}:${issue.line}: ${issue.message}`);
  if (!lines.length) return '';
  return [...lines.slice(0, max), ...(lines.length > max ? [`${lines.length - max} more problems not shown.`] : [])].join('\n');
}
