/**
 * The bank statement to CSV tool. The model does not read the statement line by line: the code reads the text of the attached
 * document, builds the CSV, and checks it against the opening and closing balance. The model gets a short report and the first rows
 * to categorize, so a long statement never has to pass through its memory.
 */
import { parseStatement, toCsv, reconcile, type ParsedStatement } from '../workflows/statement';
import { useChatStore } from '../stores/chatStore';
import type { ToolDefinition } from '../services/tools/types';

export const STATEMENT_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'statement_to_csv', name: 'statement_to_csv', displayName: 'Bank statement to CSV', icon: 'file-text',
    description: 'Reads the text of the bank statement attached to this chat (a PDF or a text file), lists every transaction, checks them against the opening and closing balance, and saves a CSV. Use it first when the person gives you a statement. It reports how many transactions it read, any line it could not read, and whether the total matches the bank. Categories are not set: ask the person about the rows in the report.',
    parameters: {
      file_name: { type: 'string', description: 'The statement to use. Leave empty for the newest document attached to this chat' },
      text: { type: 'string', description: 'The statement text, only when it was pasted into the chat instead of attached' },
      year: { type: 'string', description: 'The year of the statement when its lines have no year' },
    },
  },
];

export interface StatementReport { csv: string; parsed: ParsedStatement; problems: string[]; ok: boolean }

/** The whole pipeline on text. Pure, so it is tested without a phone. */
export function convertStatementText(text: string, year?: number): StatementReport {
  const parsed = parseStatement(text, year);
  const csv = toCsv(parsed.rows);
  const rec = reconcile(parsed, csv);
  return { csv, parsed, problems: rec.problems, ok: rec.ok };
}

const dollars = (cents: number): string => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)}.${String(Math.abs(cents) % 100).padStart(2, '0')}`;

/** The marker the document reader adds when it cut a file to fit the chat model's context. */
const CUT_MARK = '[Content truncated due to length]';
/** The statement tool reads the whole file with code, so it is not bound by the chat model's context. */
const WHOLE_FILE_CHARS = 2_000_000;

/**
 * An attached document keeps only what fits the chat model (about twice the context length in characters), so a long
 * statement arrives cut short and the balance check fails on missing rows. The tool reads the saved file again in full.
 */
async function wholeText(found: { name: string; text: string; uri?: string }): Promise<string> {
  if (!found.uri || !found.text.includes(CUT_MARK)) return found.text;
  try {
    const { documentService } = require('../services/documentService') as typeof import('../services/documentService');
    return await documentService.textFromPicked(found.uri, found.name, WHOLE_FILE_CHARS);
  } catch {
    return found.text;
  }
}

/** The newest attached document of the open chat, or the one with this name. */
function attachedStatement(fileName: string): { name: string; text: string; uri?: string } | null {
  const chat = useChatStore.getState();
  const conversation = chat.conversations.find((c) => c.id === chat.activeConversationId);
  const want = fileName.trim().toLowerCase();
  for (const message of [...(conversation?.messages ?? [])].reverse()) {
    for (const a of message.attachments ?? []) {
      if (a.type !== 'document') continue;
      if (want && !(a.fileName ?? '').toLowerCase().includes(want)) continue;
      return { name: a.fileName ?? 'statement', text: a.textContent ?? '', uri: a.uri };
    }
  }
  return null;
}

export function describeReport(name: string, r: StatementReport): string {
  const rows = r.csv.trimEnd().split('\n');
  const lines = [
    `Read ${r.parsed.rows.length} transactions from "${name}".`,
    r.parsed.openingCents !== undefined ? `Opening balance ${dollars(r.parsed.openingCents)}.` : 'No opening balance found.',
    r.parsed.closingCents !== undefined ? `Closing balance ${dollars(r.parsed.closingCents)}.` : 'No closing balance found.',
    r.ok ? 'Check: the transactions add up to the closing balance and every one is in the file.' : `Check failed:\n- ${r.problems.join('\n- ')}`,
    `First rows (of ${r.parsed.rows.length}):`,
    ...rows.slice(0, 41),
  ];
  if (rows.length > 41) lines.push(`... ${rows.length - 41} more rows are in the saved file.`);
  return lines.join('\n');
}

export async function runStatementTool(args: Record<string, unknown>): Promise<string> {
  const pasted = String(args.text ?? '').trim();
  const found = pasted ? { name: 'the pasted text', text: pasted } : attachedStatement(String(args.file_name ?? ''));
  if (!found) return 'No statement is attached to this chat. Attach the PDF with the paperclip, or paste its text, then ask again.';
  if (found.text.replace(/\s/g, '').length < 40) {
    return `"${found.name}" has no readable text, so it is probably a scan. Attach each page as a photo instead and read the transactions from the pictures, then use this tool again with the text you read.`;
  }
  const year = Number(args.year) || undefined;
  const report = convertStatementText(pasted ? found.text : await wholeText(found), year);
  if (!report.parsed.rows.length) return `Found no transactions in "${found.name}". The lines may not start with a date. Show the first lines of the statement to the person and ask how it is laid out.`;
  const stem = (found.name.replace(/\.[^.]+$/, '') || 'statement').replace(/[^\w.-]+/g, '_');
  const DT = require('../atlasTools/deviceTools') as typeof import('../atlasTools/deviceTools');
  const saved = await DT.writeFile(`Statements/${stem}.csv`, report.csv).catch((e: unknown) => `The CSV could not be saved: ${e instanceof Error ? e.message : 'unknown error'}.`);
  return `${describeReport(found.name, report)}\n${saved}`;
}
