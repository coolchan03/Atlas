/** Reject invalid single-line ledger text without matching individual UTF-16 surrogates in a valid pair. */
export function hasInvalidLedgerText(value: string): boolean {
  for (const char of value) {
    const cp = char.codePointAt(0)!;
    if (cp < 32 || (cp >= 0xd800 && cp <= 0xdfff) || cp === 0xfffe || cp === 0xffff) return true;
  }
  return false;
}
/** Replace controls and optional delimiters while preserving all ordinary Unicode text. */
export function replaceUnsafeText(value: string, options: {collapseRuns?: boolean; delimiters?: string} = {}): string {
  let out = '', previous = false;
  for (const char of value) {
    const cp = char.codePointAt(0)!;
    const unsafe = cp < 32 || cp === 127 || !!options.delimiters?.includes(char);
    if (unsafe) {
      if (!previous || !options.collapseRuns) out += ' ';
    } else out += char;
    previous = unsafe;
  }
  return out;
}
