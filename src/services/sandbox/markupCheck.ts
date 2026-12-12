/**
 * Structure checks without running: HTML tags that never close or close in the wrong order, and CSS braces that do not balance.
 * Each finding names its line. Pure. Void elements (br, img, input...) never need a closing tag.
 */
import type { CodeIssue } from './pythonCheck';

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/** A tag's attributes may hold a ">" inside quotes, so quoted values are read as a unit. */
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b(?:"[^"]*"|'[^']*'|[^'">])*?(\/?)>/g;

export function checkHtml(source: string): CodeIssue[] {
  const issues: CodeIssue[] = [];
  const stack: { name: string; line: number }[] = [];
  // Comments and script or style blocks hold code, not markup: their '<' signs are blanked before the tags are read.
  const stripped = source
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, (m) => m.replace(/[^\n]/g, ' '));
  let match: RegExpExecArray | null;
  TAG.lastIndex = 0; // a global regex remembers where it stopped
  while ((match = TAG.exec(stripped)) !== null) {
    const line = stripped.slice(0, match.index).split('\n').length;
    const [, closing, rawName, selfClose] = match;
    const name = rawName.toLowerCase();
    if (VOID.has(name) || selfClose) continue;
    if (!closing) { stack.push({ name, line }); continue; }
    const open = stack.pop();
    if (!open) { issues.push({ line, message: `</${name}> closes a tag that was never opened.` }); continue; }
    if (open.name !== name) issues.push({ line, message: `</${name}> does not match <${open.name}> opened on line ${open.line}.` });
  }
  for (const open of stack) issues.push({ line: open.line, message: `<${open.name}> is never closed.` });
  return issues;
}

export function checkCss(source: string): CodeIssue[] {
  const issues: CodeIssue[] = [];
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const opens: number[] = [];
  stripped.split('\n').forEach((text, index) => {
    for (const ch of text) {
      if (ch === '{') opens.push(index + 1);
      if (ch === '}') {
        if (!opens.length) issues.push({ line: index + 1, message: 'A "}" has no matching "{".' });
        else opens.pop();
      }
    }
  });
  for (const line of opens) issues.push({ line, message: 'This "{" is never closed.' });
  return issues;
}

export function markupReport(kind: 'html' | 'css', source: string): string {
  const issues = kind === 'html' ? checkHtml(source) : checkCss(source);
  const label = kind.toUpperCase();
  if (!issues.length) return `${label} check: no structure problems found. The code was not shown.`;
  const word = issues.length === 1 ? 'problem' : 'problems';
  return [`${label} check: ${issues.length} ${word}.`, ...issues.map((i) => `line ${i.line}: ${i.message}`)].join('\n');
}
