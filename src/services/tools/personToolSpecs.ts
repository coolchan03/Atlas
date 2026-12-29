/** Tool definitions for asking the person, reading a spreadsheet, the clipboard and the share sheet. Behaviour lives in personTools.ts. */
import { ToolDefinition } from './types';

export const PERSON_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'ask_person',
    name: 'ask_person',
    displayName: 'Ask the person',
    icon: 'help-circle',
    description:
      'Ask the person one clear question when you cannot go on without their answer. The task pauses until they reply, then their answer comes back to you. Do not guess when this tool can ask. Give options (comma separated) when there are a few likely answers.',
    parameters: {
      question: { type: 'string', description: 'One clear question for the person', required: true },
      options: { type: 'string', description: 'Up to six short answers to offer, comma separated' },
    },
  },
  {
    id: 'read_spreadsheet',
    name: 'read_spreadsheet',
    displayName: 'Read a spreadsheet',
    icon: 'grid',
    description:
      'Read a CSV spreadsheet file from the Atlas folder into rows (one line per row, cells separated by |). Use it when the person asks about the numbers or rows in a sheet.',
    parameters: {
      path: { type: 'string', description: 'Path of the CSV file in the Atlas folder', required: true },
      max_rows: { type: 'string', description: 'Most rows to return (default 50)' },
    },
  },
  {
    id: 'clipboard_copy',
    name: 'clipboard_copy',
    displayName: 'Copy to clipboard',
    icon: 'copy',
    description: 'Copy text to the clipboard so the person can paste it into another app. Nothing is sent anywhere. For a table, give tab-separated or comma-separated rows and set format to table (HTML table plus TSV, so word processors and spreadsheets keep the cells) or csv.',
    parameters: {
      text: { type: 'string', description: 'The text to copy, or the table rows separated by tabs or commas', required: true },
      format: { type: 'string', description: 'text (default), table for a rich HTML table plus TSV, or csv for CSV plain text', enum: ['text', 'table', 'csv'] },
    },
  },
  {
    id: 'share_text',
    name: 'share_text',
    displayName: 'Share text',
    icon: 'share-2',
    description:
      'Open the share sheet with text filled in, so the person picks the app to send it with. Nothing is shared until they pick an app and confirm there.',
    parameters: {
      text: { type: 'string', description: 'The text to share', required: true },
      title: { type: 'string', description: 'A short title for the share sheet' },
    },
  },
];
