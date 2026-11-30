/**
 * What comes after a picture has been read (by the app's vision model or text recognition): turning the text of a receipt or a table into
 * checked data. The model reads the picture; code does the counting, so a total is a number that was found or computed, never a guess, and
 * a table that does not line up is reported as such instead of being quietly reshaped.
 */
export interface Receipt { merchant: string; date?: string; items: Array<{ name: string; amount: number }>; subtotal?: number; tax?: number; total?: number; itemsSum: number; checks: string[] }

const MONEY = /(?:[$€£]\s*)?(-?\d{1,3}(?:[,.]\d{3})*[.,]\d{2}|-?\d+[.,]\d{2})(?!\d)/;
const toAmount = (s: string): number => {
  const t = s.replace(/[^\d.,-]/g, '');
  const dec = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
  return Number(`${t.slice(0, dec).replace(/[.,]/g, '')}.${t.slice(dec + 1)}`);
};

function findDate(text: string): string | undefined {
  const iso = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(text);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  const us = /\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})\b/.exec(text);
  if (!us) return undefined;
  const [a, b] = [Number(us[1]), Number(us[2])];
  const year = us[3].length === 2 ? `20${us[3]}` : us[3];
  const [month, day] = a > 12 ? [b, a] : [a, b]; // 25/12/2026 can only be day first; otherwise month first
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : undefined;
}

const differs = (a: number, b: number): boolean => Math.abs(a - b) > 0.011;

function receiptChecks(n: { items: number; count: number; subtotal?: number; tax?: number; total?: number }): string[] {
  const out: string[] = [];
  const { items, subtotal, tax, total } = n;
  if (total === undefined) out.push('No total was found on the receipt text.');
  if (subtotal !== undefined && differs(subtotal, items)) out.push(`The items add up to ${items.toFixed(2)} but the subtotal says ${subtotal.toFixed(2)}: an item may be missing or misread.`);
  if (total !== undefined && subtotal !== undefined && tax !== undefined && differs(subtotal + tax, total)) out.push(`Subtotal plus tax is ${(subtotal + tax).toFixed(2)} but the total says ${total.toFixed(2)}.`);
  if (total !== undefined && subtotal === undefined && tax === undefined && n.count && differs(items, total)) out.push(`The items add up to ${items.toFixed(2)} but the total says ${total.toFixed(2)}.`);
  return out;
}

export function parseReceipt(text: string): Receipt {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const labelled = (re: RegExp): number | undefined => { for (const l of [...lines].reverse()) { if (re.test(l)) { const m = MONEY.exec(l); if (m) return toAmount(m[1]); } } return undefined; };
  const items: Receipt['items'] = [];
  for (const l of lines) {
    if (/\b(total|subtotal|sub-total|tax|vat|gst|change|cash|visa|mastercard|amex|card|balance|tip|due|payment)\b/i.test(l)) continue;
    const m = MONEY.exec(l);
    const name = m ? l.slice(0, m.index).replace(/[\s.:x*-]+$/g, '').replace(/^\d+\s*[xX]?\s+/, '').trim() : '';
    if (m && name.length > 1 && /[a-z]/i.test(name) && !/\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}/.test(l)) items.push({ name: name.slice(0, 60), amount: toAmount(m[1]) });
  }
  const total = labelled(/\b(grand total|total due|amount due|total)\b(?!.*sub)/i);
  const subtotal = labelled(/\bsub-?total\b/i);
  const tax = labelled(/\b(tax|vat|gst)\b/i);
  const itemsSum = Math.round(items.reduce((s, i) => s + i.amount, 0) * 100) / 100;
  const checks = receiptChecks({ items: itemsSum, count: items.length, subtotal, tax, total });
  return { merchant: lines[0]?.slice(0, 60) ?? '', date: findDate(text), items, subtotal, tax, total, itemsSum, checks };
}

/** Rows of cells from text copied out of a picture or a PDF: split on tabs, pipes, commas or runs of two or more spaces. */
export function tableFromText(text: string): { csv: string; rows: number; columns: number; ragged: number[] } | { error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^[-=+|\s:]+$/.test(l));
  if (lines.length < 2) return { error: 'A table needs at least two lines (a header and a row).' };
  const delimiter = ['\t', '|', ',', /\s{2,}/].map((d) => ({ d, counts: lines.map((l) => l.replace(/^\||\|$/g, '').split(d).length) })).map((x) => ({ ...x, score: x.counts.filter((n) => n >= 2).length })).sort((a, b) => b.score - a.score)[0];
  if (delimiter.score < 2 || delimiter.score < lines.length * 0.6) return { error: 'The columns could not be told apart. Separate them with tabs, | or at least two spaces.' };
  const rows = lines.map((l) => l.replace(/^\||\|$/g, '').split(delimiter.d).map((c) => c.trim()));
  const columns = Math.max(...rows.map((r) => r.length));
  const ragged = rows.flatMap((r, i) => (r.length === columns ? [] : [i + 1]));
  const field = (v: string): string => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return { csv: rows.map((r) => Array.from({ length: columns }, (_v, i) => field(r[i] ?? '')).join(',')).join('\n'), rows: rows.length, columns, ragged };
}
