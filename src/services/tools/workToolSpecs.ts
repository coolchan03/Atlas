/** Tool definitions for the accounting, research and coding helpers. Behaviour lives in src/services/tools/workTools.ts. */
import { ToolDefinition } from './types';

export const WORK_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'read_receipt',
    name: 'read_receipt',
    displayName: 'Read receipt',
    icon: 'file-text',
    description: 'Read the vendor, date, total, tax and category from the text of one receipt (typed or copied from a scan). Fields that cannot be read are listed as missing; ask the person for them. Never guess a total.',
    parameters: { text: { type: 'string', description: 'The receipt text', required: true } },
  },
  {
    id: 'check_expense',
    name: 'check_expense',
    displayName: 'Check expense policy',
    icon: 'check-square',
    description: 'Check one expense against the person\'s own receipt rule. Flags it when no receipt is kept and the amount is above the limit. Nothing is blocked; the person decides.',
    parameters: {
      amount_cents: { type: 'string', description: 'Amount in whole cents', required: true },
      has_receipt: { type: 'string', description: 'true when a receipt is kept', required: true },
      receipt_limit_cents: { type: 'string', description: 'Amount in whole cents above which a receipt is required', required: true },
    },
  },
];
