/**
 * Token saving guards: exact user text, code, legal/tax wording, financial figures, citations, numbers and
 * identifiers must survive compression unchanged. The newest turn and system rules always stay exact.
 */
import {
  compactContextContent,
  compactToolOutput,
  isProtectedText,
  protectedTextReasons,
  reduceOlderContextMessages,
} from '../../../src/services/tokenReduction';

const repeat = (line: string, times = 80): string => Array.from({ length: times }, () => line).join('\n');

describe('protected content stays exact', () => {
  it('marks code, legal/tax, financial text and citations as protected, but not plain log text', () => {
    expect(protectedTextReasons('Here is code:\n```ts\nconst x = 1;\n```')).toContain('fenced-code');
    expect(protectedTextReasons('export function run(input: string) { return input.trim(); }')).toContain('source-code');
    expect(protectedTextReasons('Under Internal Revenue Code section 162 the tax deduction needs a receipt.')).toEqual(expect.arrayContaining(['legal-tax']));
    expect(protectedTextReasons('Invoice 2040: amount due $1,250.50 and balance 980.00 USD.')).toContain('financial-figures');
    expect(protectedTextReasons('The study found a small effect [1] (Smith, 2024). doi:10.1000/abc')).toContain('citations');
    expect(protectedTextReasons('connection waiting for worker')).toEqual([]);
    expect(isProtectedText('connection waiting for worker')).toBe(false);
  });

  it('does not compress a fenced code block, source code, legal/tax text, financial figures or citations', () => {
    const samples = [
      `${repeat('const total = prices.reduce((sum, price) => sum + price, 0);', 40)}`,
      `Intro\n\`\`\`\n${repeat('print("same line")', 60)}\n\`\`\``,
      repeat('Under Internal Revenue Code section 162, a tax deduction needs a receipt. The IRS rule applies.'),
      repeat('Invoice 2041: balance due $1,250.50, tax $100.00, total 1350.50 USD.'),
      repeat('The trial found a small effect [1]. A second study agreed (Smith, 2024). doi:10.1000/example.1'),
      `${repeat('A plain sentence that repeats many times in a legal memo.', 60)}\nSee also [1] and (Jones, 2023).`,
    ];
    for (const sample of samples) {
      const result = compactToolOutput(sample);
      expect(result.changed).toBe(false);
      expect(result.format).toBe('none');
      expect(result.text).toBe(sample);
      expect(compactContextContent(sample, 'assistant')).toBe(sample);
    }
  });

  it('keeps every copy of repeated lines that hold numbers, identifiers or links', () => {
    for (const line of ['2026-01-02', 'user_42', 'INV-00013', 'https://example.test/a/b?x=1', 'status=200', '{ "ok": true }']) {
      const text = repeat(line, 80);
      const result = compactToolOutput(text);
      expect(result.changed).toBe(false);
      expect(result.text).toBe(text);
    }
  });

  it('still folds repeated plain words and removes trailing spaces from safe text', () => {
    const plain = repeat('connection waiting for worker');
    expect(compactToolOutput(plain).format).toBe('repeated-lines');
    const spaced = Array.from({ length: 50 }, (_, i) => `value ${String.fromCharCode(97 + (i % 26))}     `).join('\n');
    expect(compactToolOutput(spaced).format).toBe('whitespace');
  });
});

describe('context reduction guards', () => {
  it('keeps protected older assistant and tool turns exact while compressing plain repeated output', () => {
    const plain = repeat('connection waiting for worker', 60);
    const code = repeat('const total = items.reduce((sum, item) => sum + item.price, 0);', 40);
    const law = repeat('Tax deduction rule under section 162: keep the receipt and the exact amount of $125.00.', 40);
    const messages = [
      { role: 'system', content: plain },
      { role: 'user', content: plain },
      { role: 'tool', content: code },
      { role: 'assistant', content: law },
      { role: 'assistant', content: plain },
      { role: 'user', content: 'newest message stays exact' },
    ];
    const out = reduceOlderContextMessages(messages);
    expect(out[0].content).toBe(plain);
    expect(out[1].content).toBe(plain);
    expect(out[2].content).toBe(code);
    expect(out[3].content).toBe(law);
    expect(out[4].content).toContain('(repeated 60 times)');
    expect(out[4].content.length).toBeLessThan(plain.length);
    expect(out[5].content).toBe('newest message stays exact');
  });

  it('keeps a newest tool turn exact even when it is plain repeated output', () => {
    const plain = repeat('connection waiting for worker', 60);
    const out = reduceOlderContextMessages([{ role: 'user', content: 'older' }, { role: 'tool', content: plain }]);
    expect(out[1].content).toBe(plain);
  });

  it('does not compress user-typed content in any position', () => {
    const plain = repeat('connection waiting for worker', 60);
    expect(compactContextContent(plain, 'tool')).toContain('(repeated 60 times)');
    expect(compactContextContent(plain, 'assistant')).toContain('(repeated 60 times)');
    expect(compactContextContent(plain, 'user')).toBe(plain);
    expect(compactContextContent(plain, 'system')).toBe(plain);
  });
});
