/**
 * Built-in token saving: TOON tables and compact JSON keep the same data; large repeated lines fold with a clear
 * count; short text, person-typed messages and the newest turn are never changed. No network or model call is used.
 */
import {
  compactContextContent,
  compactToolOutput,
  decodeToon,
  describeReduction,
  encodeToon,
  reduceOlderContextMessages,
} from '../../../src/services/tokenReduction';

describe('TOON tables for JSON', () => {
  it('round-trips uniform rows with strings, numbers, booleans and null, and saves characters', () => {
    const data = {
      users: [
        { id: 1, name: 'Alice', active: true, note: 'hello, "world"' },
        { id: 2, name: 'Bob', active: false, note: null },
      ],
      count: 2,
    };
    const pretty = JSON.stringify(data, null, 2);
    const toon = encodeToon(data);
    expect(toon).toContain('users[2]{id,name,active,note}:');
    expect(decodeToon(toon!)).toEqual(data);
    expect(toon!.length).toBeLessThan(pretty.length);
  });

  it('encodes a top-level array of uniform objects as one table', () => {
    const rows = [
      { id: 'a', score: 0.5, date: '2026-01-02' },
      { id: 'b', score: -2, date: '2026-01-03' },
    ];
    const toon = encodeToon(rows)!;
    expect(toon.startsWith('[2]{id,score,date}:')).toBe(true);
    expect(decodeToon(toon)).toEqual(rows);
  });

  it('quotes values that look like numbers, booleans, delimiters or empty strings', () => {
    const rows = [
      { a: '42', b: 'true', c: 'x,y', d: '', e: 'pad ', f: 'a:b' },
      { a: '-1', b: 'null', c: '"q"', d: 'line', e: 'end', f: 'z' },
    ];
    expect(decodeToon(encodeToon(rows)!)).toEqual(rows);
  });

  it('uses compact JSON when a table does not fit the shape, and keeps the data exact', () => {
    const text = JSON.stringify({ a: { b: 1 }, list: [1, 2, 3] }, null, 2);
    const result = compactToolOutput(text, { minChars: 1, minSavedChars: 1, minSavedRatio: 0 });
    expect(result.changed).toBe(true);
    expect(result.format).toBe('json');
    expect(JSON.parse(result.text)).toEqual(JSON.parse(text));
    expect(encodeToon({ a: { b: 1 } })).toBeNull();
    expect(describeReduction(result.format)).toMatch(/JSON/);
  });

  it('leaves non-uniform compact JSON unchanged when there is nothing to save', () => {
    const compact = JSON.stringify({ a: { b: 1 }, list: [1, 2, 3] });
    const result = compactToolOutput(compact, { minChars: 1, minSavedChars: 0, minSavedRatio: 0 });
    expect(result.changed).toBe(false);
    expect(result.text).toBe(compact);
  });
});

describe('repeated lines and whitespace', () => {
  it('folds consecutive identical lines with a count and saves characters', () => {
    const text = Array.from({ length: 80 }, (_, i) => (i === 40 ? 'different line' : 'the same log line every time')).join('\n');
    const result = compactToolOutput(text);
    expect(result.changed).toBe(true);
    expect(result.format).toBe('repeated-lines');
    expect(result.text).toContain('the same log line every time (repeated 40 times)');
    expect(result.text).toContain('the same log line every time (repeated 39 times)');
    expect(result.text).toContain('different line');
    expect(result.text).not.toContain('different line (repeated');
    expect(result.reducedChars).toBeLessThan(result.originalChars);
  });

  it('does not fold a short repeat when the marker would make the text longer', () => {
    const text = ['a', 'a', 'a'].join('\n');
    expect(compactToolOutput(text, { minChars: 1, minSavedChars: 0, minSavedRatio: 0 }).text).toBe(text);
  });

  it('removes trailing spaces from long text and reports the cleanup', () => {
    const text = Array.from({ length: 80 }, (_, i) => `row ${i} value     `).join('\n');
    const result = compactToolOutput(text);
    expect(result.changed).toBe(true);
    expect(result.format).toBe('whitespace');
    expect(result.text).not.toMatch(/ {2,}\n/);
  });

  it('does not touch short tool output or plain text with no savings', () => {
    expect(compactToolOutput('small result').changed).toBe(false);
    const plain = Array.from({ length: 40 }, (_, i) => `unique line ${i}`).join('\n');
    const result = compactToolOutput(plain);
    expect(result.changed).toBe(false);
    expect(result.text).toBe(plain);
  });
});

describe('older chat context', () => {
  const repeated = Array.from({ length: 60 }, () => 'repeated tool output line').join('\n');

  it('compacts older tool and assistant output but never person-typed text, the newest message or system rules', () => {
    const messages = [
      { role: 'system', content: repeated },
      { role: 'user', content: repeated },
      { role: 'tool', content: repeated },
      { role: 'assistant', content: repeated },
      { role: 'user', content: 'the newest message' },
    ];
    const out = reduceOlderContextMessages(messages);
    expect(out[0].content).toBe(repeated);
    expect(out[1].content).toBe(repeated);
    expect(out[2].content).toContain('(repeated 60 times)');
    expect(out[2].content.length).toBeLessThan(repeated.length);
    expect(out[3].content).toContain('(repeated 60 times)');
    expect(out[4].content).toBe('the newest message');
    expect(reduceOlderContextMessages([{ role: 'user', content: 'short' }])).toEqual([{ role: 'user', content: 'short' }]);
  });

  it('leaves content under the size floor alone', () => {
    expect(compactContextContent('short repeated\n'.repeat(2), 'tool')).toBe('short repeated\n'.repeat(2));
  });
});
