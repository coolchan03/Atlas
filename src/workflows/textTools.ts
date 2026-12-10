/** Small deterministic tools. No network, file access, generated code, or eval. */
export const TEXT_OPERATIONS = ['count', 'dedupe', 'sort', 'trim', 'json-check', 'numbers', 'compare'] as const;
export type TextOperation = typeof TEXT_OPERATIONS[number];
const INPUT_LIMIT = 200_000;
const OUTPUT_LIMIT = 12_000;
const lines = (s: string) => s.replace(/\r\n/g, '\n').split('\n').map(l => l.trim()).filter(Boolean);
function bounded(s: string): string {
  return s.length > OUTPUT_LIMIT ? `${s.slice(0, OUTPUT_LIMIT)}\n[Output limited; process a smaller section for the complete result.]` : s;
}
/** Compare line occurrences rather than sets: an extra duplicate line is an addition. */
function subtract(a: string[], b: string[]): string[] {
  const remaining = new Map<string, number>();
  for (const l of b) remaining.set(l, (remaining.get(l) ?? 0) + 1);
  return a.filter(l => {
    const count = remaining.get(l) ?? 0;
    if (!count) return true;
    remaining.set(l, count - 1);
    return false;
  });
}
export function runTextTool(operation: TextOperation, text: string, after?: string): string {
  if (text.length > INPUT_LIMIT || (after?.length ?? 0) > INPUT_LIMIT) throw new Error('Text tool input is too large. Use a smaller section.');
  switch (operation) {
    case 'count': return `Characters: ${text.length}\nWords: ${text.trim() ? text.trim().split(/\s+/).length : 0}\nNonempty lines: ${lines(text).length}`;
    case 'dedupe': return bounded([...new Set(lines(text))].join('\n'));
    case 'sort': return bounded(lines(text).sort().join('\n'));
    case 'trim': return bounded(lines(text).join('\n'));
    case 'json-check':
      try { JSON.parse(text); } catch { throw new Error('Invalid JSON. Correct the input before continuing.'); }
      return 'Valid JSON syntax (not a schema or factual check).';
    case 'numbers': {
      const values = text.match(/(?<![\w.])[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?/g) ?? [];
      return bounded(`${values.length} number occurrences (not interpreted as amounts):\n${values.join('\n')}`);
    }
    case 'compare': {
      if (after === undefined) throw new Error('Compare requires before and after text.');
      const a = lines(text), b = lines(after);
      const removed = subtract(a, b), added = subtract(b, a);
      return bounded(`Exact nonempty trimmed line comparison (order ignored):\nRemoved: ${removed.length}\n${removed.map(l => '- '.concat(String(l))).join('\n')}\nAdded: ${added.length}\n${added.map(l => '+ '.concat(String(l))).join('\n')}`);
    }
    default: throw new Error('Unknown text tool.');
  }
}
