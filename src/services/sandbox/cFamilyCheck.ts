/**
 * Checks C, C++ and Java code without compiling: brackets that do not balance, strings and character literals left open, and
 * statement lines that do not end with a semicolon. Each finding names its line. It cannot judge types or names, which need a
 * compiler. Pure.
 */
import type { CodeIssue } from './pythonCheck';

const NO_SEMI = /^(#|\/\/|\*|\/\*|\}|\{|$|if\b|else\b|for\b|while\b|do\b|switch\b|case\b|default\b|try\b|catch\b|finally\b|class\b|interface\b|struct\b|enum\b|namespace\b|public\s+class|public\s+interface|private\s+class|template\b|@)/;
const ENDS_OK = /[;{}:,(\\]$|\)$/;
/** A method header whose exceptions are listed after the parameters: it is followed by its body, not a semicolon. */
const THROWS_CLAUSE = /\)\s*throws\s+[\w.,\s]+$/;

/** Removes comments and blanks string and character literals, so their brackets and semicolons are ignored. */
function scrub(source: string): string[] {
  const out: string[] = [];
  let inBlock = false;
  for (const raw of source.split('\n')) {
    let text = '';
    let quote: string | null = null;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (inBlock) { if (raw.startsWith('*/', i)) { inBlock = false; i++; } continue; }
      if (quote) { if (ch === '\\') i++; else if (ch === quote) { quote = null; text += ' '; } continue; }
      if (raw.startsWith('//', i)) break;
      if (raw.startsWith('/*', i)) { inBlock = true; i++; continue; }
      if (ch === '"' || ch === "'") { quote = ch; continue; }
      text += ch;
    }
    out.push(text);
  }
  return out;
}

export function checkCFamily(source: string): CodeIssue[] {
  const issues: CodeIssue[] = [];
  const stack: { ch: string; line: number }[] = [];
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  const lines = scrub(source);
  lines.forEach((text, index) => {
    const lineNo = index + 1;
    for (const ch of text) {
      if ('([{'.includes(ch)) stack.push({ ch, line: lineNo });
      else if (ch in pairs) {
        const open = stack.pop();
        if (!open || open.ch !== pairs[ch]) issues.push({ line: lineNo, message: `"${ch}" does not match an earlier "${open ? open.ch : ch}".` });
      }
    }
    const trimmed = text.trim();
    if (trimmed && !NO_SEMI.test(trimmed) && !ENDS_OK.test(trimmed) && !THROWS_CLAUSE.test(trimmed)) {
      issues.push({ line: lineNo, message: 'This line is missing a semicolon at the end.' });
    }
  });
  for (const open of stack) issues.push({ line: open.line, message: `"${open.ch}" is never closed.` });
  return issues;
}

export function cFamilyReport(language: string, source: string): string {
  const issues = checkCFamily(source);
  if (!issues.length) return `${language} check: no syntax problems found. The code was not compiled.`;
  const word = issues.length === 1 ? 'problem' : 'problems';
  return [`${language} check: ${issues.length} ${word}.`, ...issues.map((i) => `line ${i.line}: ${i.message}`)].join('\n');
}
