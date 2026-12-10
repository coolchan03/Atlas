/**
 * Checks Python code on the phone without running it: brackets that never close, strings left open, block lines (if, def,
 * for...) missing their colon, and a block body that is not indented. Each finding names the line. It does not judge logic;
 * it finds the mistakes that stop a Python file from even starting. Pure.
 */

export interface CodeIssue { line: number; message: string }

const BLOCK_START = /^(if|elif|else|for|while|def|class|try|except|finally|with|async\s+def|async\s+for|async\s+with)\b/;
const PAIRS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

/** The code with each line's comment removed (a # outside a string starts one). Strings are blanked so their brackets are ignored. */
function stripLine(line: string, state: { quote: string | null }): { code: string; openString: boolean } {
  let out = '';
  let quote = state.quote;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (line.startsWith(quote, i)) { i += quote.length - 1; quote = null; out += ' '; }
      continue;
    }
    if (ch === '#') break;
    if (ch === '"' || ch === "'") {
      const triple = line.startsWith(ch.repeat(3), i);
      quote = triple ? ch.repeat(3) : ch;
      i += quote.length - 1;
      out += ' ';
      continue;
    }
    out += ch;
  }
  state.quote = quote;
  return { code: out, openString: quote !== null && quote.length === 1 };
}

/** Pushes opening brackets and pops closing ones, recording a finding for each closing bracket that does not match. */
function checkBrackets(code: string, at: { line: number; stack: { ch: string; line: number }[]; issues: CodeIssue[] }): void {
  const { line: lineNo, stack, issues } = at;
  for (const ch of code) {
    if ('([{'.includes(ch)) {
      stack.push({ ch, line: lineNo });
    } else if (ch in PAIRS) {
      const open = stack.pop();
      if (!open || open.ch !== PAIRS[ch]) {
        const against = open ? open.ch : ch;
        issues.push({ line: lineNo, message: `"${ch}" does not match an earlier "${against}".` });
      }
    }
  }
}

/**
 * A block header with no colon at its end. A header whose brackets are still open continues on the next line, a line ending in a
 * backslash continues too, and a line with its own colon is a one-line block: none of those is missing anything.
 */
function headerMissingColon(trimmed: string, code: string, openBrackets: number): boolean {
  if (!BLOCK_START.test(trimmed) || trimmed.endsWith(':')) return false;
  return openBrackets === 0 && !code.trimEnd().endsWith('\\') && !trimmed.includes(':');
}

export function checkPython(source: string): CodeIssue[] {
  const issues: CodeIssue[] = [];
  const lines = source.split(/\r?\n/);
  const stack: { ch: string; line: number }[] = [];
  const state = { quote: null as string | null };
  let sawTab = false;
  let sawSpace = false;
  let pendingBlockLine = 0;
  let pendingBlockIndent = 0;

  lines.forEach((raw, index) => {
    const lineNo = index + 1;
    const indentText = /^[ \t]*/.exec(raw)?.[0] ?? '';
    if (indentText.includes('\t')) sawTab = true;
    if (indentText.includes(' ')) sawSpace = true;
    const wasInString = state.quote !== null;
    const { code, openString } = stripLine(raw, state);
    if (openString && !wasInString) issues.push({ line: lineNo, message: 'A string is not closed on this line.' });
    const trimmed = code.trim();
    if (!trimmed && !wasInString) return;
    const indent = indentText.length;

    if (pendingBlockLine && !wasInString) {
      if (!trimmed) return;
      if (indent <= pendingBlockIndent) issues.push({ line: pendingBlockLine, message: 'This block has no indented body below it.' });
      pendingBlockLine = 0;
    }

    checkBrackets(code, { line: lineNo, stack, issues });

    if (!wasInString && headerMissingColon(trimmed, code, stack.length)) {
      issues.push({ line: lineNo, message: `This ${trimmed.split(/\s/)[0]} line is missing its colon at the end.` });
    }
    if (!wasInString && BLOCK_START.test(trimmed) && trimmed.endsWith(':')) {
      pendingBlockLine = lineNo;
      pendingBlockIndent = indent;
    }
  });

  for (const open of stack) issues.push({ line: open.line, message: `"${open.ch}" is never closed.` });
  if (sawTab && sawSpace) issues.push({ line: 1, message: 'The file mixes tabs and spaces for indentation.' });
  if (state.quote !== null && state.quote.length === 3) issues.push({ line: lines.length, message: 'A triple-quoted string is never closed.' });
  return issues;
}

/** The report the sandbox shows: the issues by line, or a clean result. */
export function pythonReport(source: string): string {
  const issues = checkPython(source);
  if (!issues.length) return 'Python check: no syntax problems found. The code was not run.';
  const word = issues.length === 1 ? 'problem' : 'problems';
  const lines = issues.map((i) => `line ${i.line}: ${i.message}`);
  return [`Python check: ${issues.length} ${word}.`, ...lines].join('\n');
}
