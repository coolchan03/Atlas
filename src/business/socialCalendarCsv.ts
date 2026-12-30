/**
 * UTF-8 CSV export for the social media calendar. Header row, stable column order, and RFC 4180
 * quoting for commas, double quotes and multiline captions. Text is kept as written, except that
 * a cell a spreadsheet would run as a formula gets a leading apostrophe.
 */

import { asText } from '../utils/tableFormat';

export const SOCIAL_CALENDAR_CSV_COLUMNS = [
  'date', 'day', 'local_time', 'timezone', 'platform', 'audience_segment', 'content_pillar',
  'funnel_stage', 'format', 'hook', 'caption', 'call_to_action', 'visual_prompt', 'hashtags',
  'source_or_claim', 'status', 'results_to_review',
] as const;

export type SocialCalendarColumn = (typeof SOCIAL_CALENDAR_CSV_COLUMNS)[number];
export type SocialCalendarRow = Record<SocialCalendarColumn, string>;

/** Escapes one CSV field. Quotes fields with commas, quotes, newlines or edge spaces; doubles quotes. */
export function csvEscapeCell(value: unknown): string {
  // Text from the web or a pasted list must not run as a formula when the file is opened in a spreadsheet.
  const text = asText(value === undefined || value === null ? '' : String(value));
  if (!/[",\r\n]/.test(text) && text === text.trim()) return text;
  return `"${text.replace(/"/g, '""')}"`;
}

export interface CsvOptions {
  /** Line ending between records. Defaults to CRLF (RFC 4180). */
  eol?: '\n' | '\r\n';
  /** Adds a UTF-8 byte order mark so spreadsheet apps read non-ASCII text correctly. Default false. */
  bom?: boolean;
}

/** Serializes calendar rows to CSV with the exact stable header row. */
export function calendarRowsToCsv(
  rows: ReadonlyArray<Partial<Record<SocialCalendarColumn, unknown>>>,
  options: CsvOptions = {},
): string {
  const eol = options.eol ?? '\r\n';
  const header = SOCIAL_CALENDAR_CSV_COLUMNS.map(csvEscapeCell).join(',');
  const body = rows.map((row) => SOCIAL_CALENDAR_CSV_COLUMNS.map((column) => csvEscapeCell(row[column])).join(','));
  return `${options.bom ? '\uFEFF' : ''}${[header, ...body].join(eol)}${eol}`;
}

/** Checks that a CSV string starts with the exact expected header row. */
export function hasCalendarCsvHeader(csv: string): boolean {
  const clean = csv.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  return firstLine === SOCIAL_CALENDAR_CSV_COLUMNS.join(',');
}
