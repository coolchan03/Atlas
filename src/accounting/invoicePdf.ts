import { decimalJournalAmount } from './bookJournalPlan';
import type { DocumentInput, DocumentLine } from './bookReceivables';
import { add, display, rational, zero } from './rational';

/**
 * A text-only PDF for a customer invoice, built from the same document lines that are posted to the ledger.
 * The total is the exact sum of the net and tax amounts, never a float. No external PDF library is used: the
 * output is plain ASCII with an uncompressed content stream, so the text can be found in the file bytes.
 */
export interface InvoiceDocument extends Pick<DocumentInput, 'ref' | 'date' | 'currency' | 'party' | 'lines'> { company: string }

/** Exact total of net and tax amounts, rendered as the ledger renders it. */
export function invoiceTotal(lines: readonly DocumentLine[]): string {
  const sum = lines.reduce((acc, line) => {
    const net = add(acc, rational(decimalJournalAmount(line.amount)));
    return line.taxAmount ? add(net, rational(decimalJournalAmount(line.taxAmount))) : net;
  }, zero());
  const text = display(sum);
  if (text.includes('/')) throw new Error('The invoice total does not land on a whole minor unit.');
  return text;
}

/** Keep PDF string literals safe and the file pure ASCII, so byte offsets equal character offsets. */
const literal = (text: string): string => `(${text.replace(/[^\x20-\x7e]/g, '?').replace(/([()\\])/g, '\\$1')})`;

function contentLines(doc: InvoiceDocument, total: string): string[] {
  const taxText = (amount?: string) => (amount ? `   tax ${amount}` : '');
  const rows = doc.lines.map(l => `${l.description}   ${l.amount}${taxText(l.taxAmount)}`);
  return [doc.company, `Invoice ${doc.ref}`, `Date ${doc.date}`, `Bill to ${doc.party}`, '', ...rows, '', `Total ${total} ${doc.currency.replace('CURRENCY:', '')}`];
}

export function invoicePdf(doc: InvoiceDocument): string {
  const total = invoiceTotal(doc.lines);
  const stream = ['BT', '/F1 11 Tf', '14 TL', '50 780 Td', ...contentLines(doc, total).flatMap(line => [`${literal(line)} Tj`, 'T*']), 'ET'].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  const entry = (o: number) => `${String(o).padStart(10, '0')  } 00000 n `;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(entry).join('\n')}\n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}
