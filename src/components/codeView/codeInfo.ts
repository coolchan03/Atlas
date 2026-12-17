/**
 * What a fenced code block says about itself, and the pieces of a line for colouring. Pure, so the viewer and its tests share it.
 */
export interface CodeInfo { language: string; fileName?: string }

const EXT_LANG: Record<string, string> = {
  ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', py: 'python',
  json: 'json', md: 'markdown', html: 'html', css: 'css', sh: 'shell', ps1: 'powershell', kt: 'kotlin', java: 'java', sql: 'sql',
  yml: 'yaml', yaml: 'yaml', rs: 'rust', go: 'go', cs: 'csharp', cpp: 'cpp', c: 'c', rb: 'ruby', php: 'php', swift: 'swift',
};
const LANG_ALIAS: Record<string, string> = { ts: 'typescript', js: 'javascript', py: 'python', sh: 'shell', bash: 'shell', zsh: 'shell', yml: 'yaml' };
const FILE_PATTERN = /^[\w./\\-]+\.[A-Za-z0-9]{1,6}$/;

/** Reads "ts", "ts title=src/cart.ts", "ts:src/cart.ts" or "src/cart.ts". A name is kept to its last 80 characters. */
export function parseCodeInfo(info: string | undefined): CodeInfo {
  const raw = (info ?? '').trim();
  if (!raw) return { language: 'text' };
  const titled = /(?:title|file|filename)=["']?([^"'\s]+)/i.exec(raw)?.[1];
  const [head, ...rest] = raw.split(/\s+/);
  const [langPart, pathPart] = head.includes(':') ? head.split(/:(.+)/) : [head, undefined];
  const candidate = titled ?? pathPart ?? (FILE_PATTERN.test(langPart) && langPart.includes('.') ? langPart : rest.find((r) => FILE_PATTERN.test(r)));
  const fileName = candidate && FILE_PATTERN.test(candidate) ? candidate.slice(-80) : undefined;
  const fromName = fileName ? EXT_LANG[fileName.split('.').pop()!.toLowerCase()] : undefined;
  const lang = langPart && !(fileName && langPart === fileName) ? langPart.toLowerCase() : '';
  return { language: LANG_ALIAS[lang] ?? (lang || fromName || 'text'), fileName };
}

export type TokenKind = 'plain' | 'keyword' | 'string' | 'comment' | 'number';
export interface Token { kind: TokenKind; text: string }

const KEYWORDS = new Set(('const let var function return if else for while do switch case break continue new class extends import from export default ' +
  'async await try catch finally throw typeof instanceof in of interface type enum public private protected static readonly ' +
  'def lambda pass elif with as yield None True False null undefined true false and or not is fn mut pub struct impl use match ' +
  'package func go defer select SELECT FROM WHERE INSERT UPDATE DELETE JOIN val fun object when').split(' '));
const HASH_COMMENT = new Set(['python', 'shell', 'yaml', 'ruby', 'powershell']);
const TOKEN = /(\/\/.*$|#.*$|--.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d[\d_.]*\b|\b[A-Za-z_]\w*\b)/g;

/** One line split for colouring. Comments start with // (or # in hash languages, -- in SQL); nothing here runs the code. */
export function tokenizeLine(line: string, language: string): Token[] {
  const out: Token[] = [];
  let last = 0;
  const push = (kind: TokenKind, text: string) => { if (text) out.push({ kind, text }); };
  for (const m of line.matchAll(TOKEN)) {
    const text = m[0];
    const at = m.index ?? 0;
    const isComment = (text.startsWith('//') && !HASH_COMMENT.has(language)) || (text.startsWith('#') && HASH_COMMENT.has(language)) || (text.startsWith('--') && language === 'sql');
    if (!isComment && (text.startsWith('//') || text.startsWith('#') || text.startsWith('--'))) continue;
    push('plain', line.slice(last, at));
    if (isComment) { push('comment', line.slice(at)); return out; }
    push(/^["'`]/.test(text) ? 'string' : /^\d/.test(text) ? 'number' : KEYWORDS.has(text) ? 'keyword' : 'plain', text);
    last = at + text.length;
  }
  push('plain', line.slice(last));
  return out;
}

/** Line numbers (from 1) whose text contains the search, ignoring case. */
export function matchingLines(lines: string[], query: string): number[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return lines.flatMap((l, i) => (l.toLowerCase().includes(q) ? [i + 1] : []));
}

export const COLLAPSED_LINES = 12;
export const COLLAPSE_OVER = 16;
