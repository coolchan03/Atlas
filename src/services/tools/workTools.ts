/**
 * Runs the accounting, research and coding helper tools. Each branch hands the arguments to a pure module and
 * formats its answer as plain text for the model. Nothing here reads files, the network or the stores.
 */
import { parseReceipt } from '../../accounting/receiptParse';
import { checkExpense } from '../../accounting/expensePolicy';

export const WORK_TOOL_IDS = new Set(['read_receipt', 'check_expense']);

const money = (cents: number): string => (cents / 100).toFixed(2);

/** A whole number of cents from a tool argument, or NaN when it is not one. */
const wholeCents = (value: unknown): number => {
  const text = String(value ?? '').trim();
  return /^\d+$/.test(text) ? Number(text) : NaN;
};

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

function checkExpenseTool(args: Record<string, unknown>): string {
  const amount = wholeCents(args.amount_cents);
  const limit = wholeCents(args.receipt_limit_cents);
  if (Number.isNaN(amount) || Number.isNaN(limit)) throw new Error('Amounts must be whole cents.');
  const hasReceipt = String(args.has_receipt ?? '').trim().toLowerCase() === 'true';
  const flags = checkExpense({ id: 'expense', amount, hasReceipt }, { receiptRequiredAbove: limit });
  if (!flags.length) return 'Within policy: no flag for this expense.';
  return `Flagged: a receipt is required for ${money(amount)} (limit ${money(limit)}) and none is kept.`;
}

export function runWorkTool(name: string, args: Record<string, unknown>): string {
  const text = typeof args.text === 'string' ? args.text : '';
  if (name === 'read_receipt') return readReceipt(text);
  if (name === 'check_expense') return checkExpenseTool(args);
  throw new Error(`Unknown work tool: ${name}`);
}
