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

interface Scan {
  issues: CodeIssue[];
  stack: { ch: string; line: number }[];
  inBlock: boolean;
  /** Inside the text of a template string. */
  inTemplate: boolean;
  /** For each "${" open inside a template string, the stack depth its "{" sits at, so its "}" goes back into the template. */
  templateDepth: number[];
  line: number;
  /** The code read so far on this line, with strings and regexes left out, to tell a regex "/" from a division. */
  code: string;
}

const PAIRS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

/** Inside a template string: returns the index to go on from. */
function scanTemplate(s: Scan, raw: string, i: number): number {
  if (raw[i] === '\\') return i + 1;
  if (raw[i] === '`') s.inTemplate = false;
  else if (raw.startsWith('${', i)) {
    s.inTemplate = false;
    s.templateDepth.push(s.stack.length);
    s.stack.push({ ch: '{', line: s.line });
    return i + 1;
  }
  return i;
}

/** A quoted string: the index of its closing quote, or i itself when the quote is plain text. */
function skipQuote(raw: string, i: number): number {
  // A quote right after a letter or digit is an apostrophe in JSX text ("Couldn't"); code never puts one there.
  if (/[A-Za-z0-9]/.test(raw[i - 1] ?? '')) return i;
  let k = i + 1;
  while (k < raw.length && raw[k] !== raw[i]) k += raw[k] === '\\' ? 2 : 1;
  // No closing quote on this line: plain text, such as an apostrophe in JSX.
  return k < raw.length ? k : i;
}

/** A regular expression starting at i: the index of its closing "/", or -1 when it does not close on this line. */
function skipRegex(raw: string, i: number): number {
  let k = i + 1; let inClass = false;
  while (k < raw.length && (inClass || raw[k] !== '/')) {
    if (raw[k] === '\\') k++; else if (raw[k] === '[') inClass = true; else if (raw[k] === ']') inClass = false;
    k++;
  }
  return k < raw.length ? k : -1;
}

function bracket(s: Scan, ch: string): void {
  if ('([{'.includes(ch)) { s.stack.push({ ch, line: s.line }); return; }
  if (!(ch in PAIRS)) return;
  const open = s.stack.pop();
  if (!open || open.ch !== PAIRS[ch]) {
    s.issues.push({ line: s.line, message: `"${ch}" does not match an earlier "${open ? open.ch : ch}".` });
    if (open) s.stack.push(open);
  } else if (ch === '}' && s.templateDepth.length && s.templateDepth[s.templateDepth.length - 1] === s.stack.length) {
    s.templateDepth.pop();
    s.inTemplate = true;
  }
}

/** One character of code outside comments and template text: returns the index to go on from, or -1 at a line comment. */
function scanCode(s: Scan, raw: string, i: number): number {
  const ch = raw[i];
  if (raw.startsWith('//', i)) return -1;
  if (raw.startsWith('/*', i)) { s.inBlock = true; return i + 1; }
  if (ch === '`') { s.inTemplate = true; return i; }
  if (ch === '"' || ch === "'") return skipQuote(raw, i);
  if (ch === '/' && BEFORE_REGEX.test(s.code.trimEnd() || '(')) {
    const end = skipRegex(raw, i);
    if (end >= 0) { s.code += ' '; return end; }
  }
  s.code += ch;
  bracket(s, ch);
  return i;
}

function scanLine(s: Scan, raw: string): void {
  s.code = '';
  for (let i = 0; i < raw.length; i++) {
    if (s.inBlock) { if (raw.startsWith('*/', i)) { s.inBlock = false; i++; } continue; }
    if (s.inTemplate) { i = scanTemplate(s, raw, i); continue; }
    i = scanCode(s, raw, i);
    if (i < 0) return;
  }
}

/**
 * Brackets in JavaScript and TypeScript, ignoring comments, strings, template text and regular expressions. A quote starts a
 * string only when the string closes on the same line, so an apostrophe in JSX text ("Don't") is not read as one.
 */
export function checkJsBrackets(source: string): CodeIssue[] {
  const s: Scan = { issues: [], stack: [], inBlock: false, inTemplate: false, templateDepth: [], line: 0, code: '' };
  const lines = source.split('\n');
  lines.forEach((raw, index) => { s.line = index + 1; scanLine(s, raw); });
  for (const open of s.stack) s.issues.push({ line: open.line, message: `"${open.ch}" is never closed.` });
  if (s.inBlock) s.issues.push({ line: lines.length, message: 'A /* comment is never closed.' });
  if (s.inTemplate) s.issues.push({ line: lines.length, message: 'A ` template string is never closed.' });
  return s.issues;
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
