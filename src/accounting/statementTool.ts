/**
 * The bank statement to CSV tool. The model does not read the statement line by line: the code reads the text of the attached
 * document, builds the CSV, and checks it against the opening and closing balance. The model gets a short report and the first rows
 * to categorize, so a long statement never has to pass through its memory.
 */
import { parseStatement, toCsv, reconcile, csvCell, type ParsedStatement } from '../workflows/statement';
import { emptyRules } from './bankStatements/classify';
import { readStatementOnDevice } from './bankStatements/readOnDevice';
import { processStatement, type StatementResult } from './bankStatements/processStatement';
import { yearFromName } from './bankStatements/readStatement';
import {
  formatStatementEvidence, getLastStatementRunLog, statementEvidence, statementEvidenceJson,
} from './bankStatements/statementAudit';
import { documentService } from '../services/documentService';
import { useChatStore } from '../stores/chatStore';
import type { ToolDefinition } from '../services/tools/types';

export const STATEMENT_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'statement_to_csv', name: 'statement_to_csv', displayName: 'Bank statement to CSV', icon: 'file-text',
    description: 'Reads a bank statement attached to this chat using selectable PDF text first, then the device OCR for scanned pages; if figures still do not tie, it asks a loaded vision model to verify the page. Builds a checked CSV with date (MM/DD/YYYY), full description, guessed vendor/customer, guessed account/category and signed amount. Every guess is labeled. Shows a readable table preview in chat and saves the complete CSV. Use it when a statement is attached.',
    parameters: {
      file_name: { type: 'string', description: 'The statement to use. Leave empty for the newest document attached to this chat' },
      text: { type: 'string', description: 'The statement text, only when it was pasted into the chat instead of attached' },
      year: { type: 'string', description: 'The year of the statement when its lines have no year' },
    },
  },
];

export interface StatementReport { csv: string; parsed: ParsedStatement; problems: string[]; ok: boolean }
const dollars = (cents: number): string => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)}.${String(Math.abs(cents) % 100).padStart(2, '0')}`;

/** The whole pipeline on text. Pure, so it is tested without a phone. */
export function convertStatementText(text: string, year?: number): StatementReport {
  const parsed = parseStatement(text, year);
  const csv = toCsv(parsed.rows);
  const rec = reconcile(parsed, csv);
  return { csv, parsed, problems: rec.problems, ok: rec.ok };
}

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
    return await documentService.textFromPicked(found.uri, found.name, WHOLE_FILE_CHARS);
  } catch {
    return found.text;
  }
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

const STATEMENT_IMAGE = /\.(png|jpe?g|webp|bmp|tiff?|heic)$/i;
const dollarsFromCents = (cents: number): string => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)}.${String(Math.abs(cents) % 100).padStart(2, '0')}`;
const mdy = (iso: string): string => { const [year, month, day] = iso.split('-'); return `${month}/${day}/${year}`; };
const csvDate = (iso: string): string => mdy(iso);

export const CHAT_STATEMENT_CSV_HEADER = ['Date (MM/DD/YYYY)', 'Full bank description', 'Vendor/customer (guess)', 'Account/category (guess)', 'Amount'];

/** A compact, explicit five-column format; transaction values remain code-read and cent-exact. */
export function statementCsvForChat(result: StatementResult): string {
  const rows = result.rows.map((row) => [csvDate(row.date), row.description, row.vendor, row.category, dollarsFromCents(row.cents)].map(csvCell).join(','));
  return `${[CHAT_STATEMENT_CSV_HEADER.join(','), ...rows].join('\n')}\n`;
}

const mdCell = (value: string): string => value.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();

/** Table preview stays readable in chat; the complete transaction list is in the CSV file. */
export function describeProcessedStatement(name: string, result: StatementResult): string {
  const { read, check, rows } = result;
  const lines = [
    `Read ${rows.length} transactions from "${name}".`,
    read.openingCents !== undefined ? `Opening balance ${dollarsFromCents(read.openingCents)}.` : 'No opening balance found.',
    read.closingCents !== undefined ? `Closing balance ${dollarsFromCents(read.closingCents)}.` : 'No closing balance found.',
    `Output includes ${rows.length} of ${rows.length} extracted transactions.`,
    `Check: ${check.headline}`,
    'Vendor/customer and account/category values are guesses; check them before using the CSV.',
    '',
    '| Date | Full bank description | Vendor/customer (guess) | Account/category (guess) | Amount |',
    '| --- | --- | --- | --- | --- |',
    ...rows.slice(0, 20).map((r) => `| ${mdCell(mdy(r.date))} | ${mdCell(r.description)} | ${mdCell(r.vendor)} | ${mdCell(r.category)} | ${mdCell(dollarsFromCents(r.cents))} |`),
  ];
  if (rows.length > 20) lines.push('', `Showing 20 of ${rows.length} rows. The complete statement is in the saved CSV.`);
  if (read.unreadable.length) lines.push('', `Could not read ${read.unreadable.length} dated line${read.unreadable.length === 1 ? '' : 's'}; the balance check cannot prove all transactions were included.`);
  if (read.pageSources.some((source) => source !== 'text')) {
    const readPages = read.pageSources.map((source, i) => source === 'text' ? '' : `page ${i + 1} by ${source}`).filter(Boolean);
    lines.push('', `Pages read from images: ${readPages.join(', ')}. Check the figures carefully.`);
  }
  for (const note of result.notes) lines.push('', `Note: ${note}`);
  return lines.join('\n');
}

function attachedStatement(fileName: string, conversationId?: string): { name: string; text: string; uri?: string; type: 'document' | 'image' } | null {
  const chat = useChatStore.getState();
  // A tool without a conversation scope must never borrow whichever chat happens to be open.
  if (!conversationId) return null;
  const conversation = chat.conversations.find((c) => c.id === conversationId);
  const want = fileName.trim().toLowerCase();
  for (const message of [...(conversation?.messages ?? [])].reverse()) {
    for (const a of message.attachments ?? []) {
      if (a.type !== 'document' && a.type !== 'image') continue;
      if (want && !(a.fileName ?? '').toLowerCase().includes(want)) continue;
      let extension = '';
      if (a.mimeType?.toLowerCase() === 'image/png') extension = '.png';
      else if (a.mimeType?.toLowerCase() === 'image/webp') extension = '.webp';
      else if (a.mimeType?.toLowerCase() === 'image/bmp') extension = '.bmp';
      else if (/image\/(?:jpe?g)/i.test(a.mimeType ?? '')) extension = '.jpg';
      const name = a.fileName || (a.type === 'image' ? `statement${extension || '.png'}` : 'statement');
      return { name, text: a.textContent ?? '', uri: a.uri, type: a.type };
    }
  }
  return null;
}

async function statementFromAttachment(found: NonNullable<ReturnType<typeof attachedStatement>>, year?: number): Promise<StatementResult> {
  const sourceYear = year ?? yearFromName(found.name) ?? new Date().getFullYear();
  if (found.uri && (found.name.toLowerCase().endsWith('.pdf') || found.type === 'image' || STATEMENT_IMAGE.test(found.name))) {
    // Always use the page reader for PDFs. A non-empty PDF can still mix selectable and
    // scanned pages; collapsing it to one text string skipped OCR and hid missing pages.
    try {
      return await documentService.withLocalCopy(found.uri, found.name, (path) => readStatementOnDevice({ name: found.name, path }, { year: sourceYear }));
    } catch (error) {
      // First-use native PDF conversion can be unavailable. Fall back to the saved text when the document
      // reader can supply enough of it; otherwise keep the original error so the person gets a truthful reason.
      const fallback = found.uri ? await documentService.textFromPicked(found.uri, found.name, WHOLE_FILE_CHARS).catch(() => '') : '';
      if (fallback && fallback.replace(/\s/g, '').length >= 40) {
        return processStatement({ fileName: found.name, pages: [{ text: fallback, source: 'text' }] }, emptyRules(), { year: sourceYear });
      }
      throw error;
    }
  }
  const text = await wholeText(found);
  if (text.replace(/\s/g, '').length < 40) throw new Error(`"${found.name}" has no readable text. Attach the PDF or page image to this chat so Atlantis can run OCR, then use a vision model only if the balance check still fails.`);
  return processStatement({ fileName: found.name, pages: [{ text, source: 'text' }] }, emptyRules(), { year: sourceYear });
}

export async function runStatementTool(args: Record<string, unknown>, conversationId?: string): Promise<string> {
  const pasted = String(args.text ?? '').trim();
  const found = pasted ? { name: 'the pasted text', text: pasted, type: 'document' as const } : attachedStatement(String(args.file_name ?? ''), conversationId);
  if (!found) return 'No statement is attached to this chat. Attach the PDF with the paperclip, or paste its text, then ask again.';
  const year = Number(args.year) || undefined;
  let statement: StatementResult;
  try {
    if (pasted) statement = processStatement({ fileName: found.name, pages: [{ text: pasted, source: 'text' }] }, emptyRules(), { year });
    else statement = await statementFromAttachment(found, year);
  } catch (error) {
    return `Could not read "${found.name}": ${error instanceof Error ? error.message : 'unknown error'}`;
  }
  if (!statement.rows.length) {
    const notes = statement.notes.length ? `\n\n${statement.notes.join('\n')}` : '';
    const failedStages = getLastStatementRunLog()?.stages.filter((stage) => !stage.ok).map((stage) => stage.stage) ?? [];
    const trace = failedStages.length ? `\n\nFailed steps: ${failedStages.join(', ')}.` : '';
    return `Found no transactions in "${found.name}". The statement may not contain readable transaction lines.${notes}${trace}`;
  }
  const stem = (found.name.replace(/\.[^.]+$/, '') || 'statement').replace(/[^\w.-]+/g, '_');
  const DT = require('../atlasTools/deviceTools') as typeof import('../atlasTools/deviceTools');
  const csv = statementCsvForChat(statement);
  const saved = await DT.writeFile(`Statements/${stem}.csv`, csv, conversationId ? { conversationId } : false).catch((e: unknown) => `The CSV could not be saved: ${e instanceof Error ? e.message : 'unknown error'}.`);
  const evidence = statementEvidence(statement, { rawText: pasted });
  const evidenceSaved = await DT.writeFile(`Statements/${stem}.evidence.json`, statementEvidenceJson(statement, evidence), conversationId ? { conversationId } : false)
    .then(() => `Statements/${stem}.evidence.json`).catch(() => null);
  return `${describeProcessedStatement(found.name, statement)}\n\n${saved}\n\n${formatStatementEvidence(evidence)}${evidenceSaved ? `\nEvidence file: ${evidenceSaved}` : ''}`;
}
