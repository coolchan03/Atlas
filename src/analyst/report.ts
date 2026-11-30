/**
 * A plain report on a table, written by code: its size, gaps, repeated rows, the figures for each numeric column, the most common values
 * of text columns, the strongest relationships between numeric columns and the values far from the rest. Every number is computed, never
 * estimated, and relationships are labelled as patterns, not causes. The model's job is to explain it, not to produce it.
 */
import { toNumber } from '../aitools/builtin/tables';
import { correlation, describe, outliers } from '../aitools/builtin/stats';
import type { Table } from './pipeline';

const fmt = (x: number): string => String(Number(x.toPrecision(6)));

interface Column { name: string; index: number; numbers: number[]; missing: number; text: string[] }

function readColumns(t: Table): Column[] {
  return t.header.map((name, index) => {
    const cells = t.rows.map((r) => r[index] ?? '');
    const filled = cells.filter((c) => c.trim() !== '');
    const numbers = filled.map((c) => toNumber(c)).filter((n): n is number => n !== null);
    return { name, index, numbers: numbers.length === filled.length && filled.length > 0 ? numbers : [], missing: cells.length - filled.length, text: filled };
  });
}

function numericLine(c: Column): string {
  const d = describe(c.numbers);
  const odd = outliers(c.numbers).length;
  return `- **${c.name}**: ${c.numbers.length} values, mean ${fmt(d.mean)}, median ${fmt(d.median)}, range ${fmt(d.min)} to ${fmt(d.max)}${Number.isNaN(d.stdev) ? '' : `, standard deviation ${fmt(d.stdev)}`}${odd ? `, ${odd} unusually far from the rest` : ''}`;
}

function textLine(c: Column): string {
  const counts = new Map<string, number>();
  for (const v of c.text) counts.set(v, (counts.get(v) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([v, n]) => `${v.slice(0, 40)} (${n})`).join(', ');
  return `- **${c.name}**: ${counts.size} different values; most common: ${top}`;
}

/** Pairs of numeric columns that move together (or opposite), strongest first, only where both columns have a value on at least 5 rows. */
function relationships(t: Table, numeric: Column[]): string[] {
  const out: Array<{ text: string; r: number }> = [];
  for (let i = 0; i < numeric.length; i++) {
    for (let j = i + 1; j < numeric.length; j++) {
      const [x, y] = [[] as number[], [] as number[]];
      for (const row of t.rows) { const [a, b] = [toNumber(row[numeric[i].index] ?? ''), toNumber(row[numeric[j].index] ?? '')]; if (a !== null && b !== null) { x.push(a); y.push(b); } }
      const r = x.length >= 5 ? correlation(x, y) : NaN;
      if (Math.abs(r) >= 0.5) out.push({ r, text: `- ${numeric[i].name} and ${numeric[j].name} ${r > 0 ? 'rise together' : 'move in opposite directions'} (correlation ${fmt(r)}, ${x.length} rows)` });
    }
  }
  return out.sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, 5).map((x) => x.text);
}

export function buildReport(title: string, t: Table): string {
  const columns = readColumns(t);
  const numeric = columns.filter((c) => c.numbers.length);
  const texts = columns.filter((c) => !c.numbers.length && c.text.length);
  const seen = new Set<string>();
  const repeats = t.rows.reduce((n, r) => { const k = JSON.stringify(r); if (seen.has(k)) return n + 1; seen.add(k); return n; }, 0);
  const gaps = columns.filter((c) => c.missing > 0).map((c) => `${c.name} (${c.missing} of ${t.rows.length})`);
  const related = relationships(t, numeric);
  const sections = [
    `# ${title}`,
    `${t.rows.length} rows and ${t.header.length} columns. ${repeats ? `${repeats} rows repeat an earlier row.` : 'No repeated rows.'} ${gaps.length ? `Empty cells in: ${gaps.join(', ')}.` : 'No empty cells.'}`,
    numeric.length ? `## Numbers\n${numeric.map(numericLine).join('\n')}` : '',
    texts.length ? `## Categories and text\n${texts.slice(0, 12).map(textLine).join('\n')}` : '',
    related.length ? `## Patterns between columns\n${related.join('\n')}\nThese are patterns in this table. They do not show that one thing causes another.` : '',
  ];
  return `${sections.filter(Boolean).join('\n\n')}\n`;
}
