/**
 * Control characters (U+0000 to U+001F) checked and removed in code, not with regular expressions: a regex literal that names them
 * is hard to read and is flagged by the linter. Tab, line feed and carriage return are control characters too; callers keep the ones
 * they need with `keep`.
 */
const MAX_CONTROL = 0x1f;
const FORMULA_TRIGGERS = '=+@-';

/** True when the text contains any control character. */
export function hasControlCharacter(text: string): boolean {
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) <= MAX_CONTROL) return true;
  return false;
}

/** The text with control characters removed, except the codes listed in `keep` (for example 9, 10, 13 keeps tab and line breaks). */
export function stripControlCharacters(text: string, keep: readonly number[] = []): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code > MAX_CONTROL || keep.includes(code)) out += text[i];
  }
  return out;
}

/** True when, after any leading whitespace or control characters, the text starts with a character that spreadsheets read as a formula. */
export function startsLikeFormula(text: string): boolean {
  let i = 0;
  while (i < text.length && (text.charCodeAt(i) <= MAX_CONTROL || /\s/.test(text[i]))) i++;
  return i < text.length && FORMULA_TRIGGERS.includes(text[i]);
}

/** Each control character replaced with `replacement`, everything else unchanged. */
export function replaceControlCharacters(text: string, replacement: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) out += text.charCodeAt(i) <= MAX_CONTROL ? replacement : text[i];
  return out;
}
