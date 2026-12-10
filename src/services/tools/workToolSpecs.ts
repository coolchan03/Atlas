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
];
