/**
 * Runs the accounting, research and coding helper tools. Each branch hands the arguments to a pure module and
 * formats its answer as plain text for the model. Nothing here reads files, the network or the stores.
 */
import { parseReceipt } from '../../accounting/receiptParse';

export const WORK_TOOL_IDS = new Set(['read_receipt']);

const money = (cents: number): string => (cents / 100).toFixed(2);

function readReceipt(text: string): string {
  const r = parseReceipt(text);
  const lines = [
    `Vendor: ${r.vendor ?? 'not found'}`,
    `Date: ${r.date ?? 'not found'}`,
    `Total: ${r.totalCents === undefined ? 'not found' : money(r.totalCents)}`,
    `Tax: ${r.taxCents === undefined ? 'not printed' : money(r.taxCents)}`,
    `Category: ${r.category ?? 'not guessed'}`,
  ];
  if (r.missing.length) lines.push(`Missing: ${r.missing.join(', ')}. Ask the person for these.`);
  return lines.join('\n');
}

export function runWorkTool(name: string, args: Record<string, unknown>): string {
  const text = typeof args.text === 'string' ? args.text : '';
  if (name === 'read_receipt') return readReceipt(text);
  throw new Error(`Unknown work tool: ${name}`);
}
