import { hasControlCharacter, startsLikeFormula } from '../utils/controlCharacters';
/** Source-matched extraction, not semantic verification. */
export interface ExtractCell { field: string; value: string; quote: string; status: 'source-matched' | 'missing' | 'conflicting' | 'user-corrected' | 'omitted-by-user' }
export interface ExtractRecord { record: number; cells: ExtractCell[] }
const MAX_FIELDS = 6;
const MAX_RECORDS = 12;
const MAX_RECORD_CHARS = 1600;
const RESERVED = /^(record|__proto__|prototype|constructor)$/i;
export function extractionFields(raw: string): string[] {
  const fields = raw.split(',').map(s => s.trim());
  if (fields.length > MAX_FIELDS || fields.some(s => !s || s.length > 40 || RESERVED.test(s) || hasControlCharacter(s))) throw new Error('Choose one to six comma-separated field names (40 characters each).');
  if (new Set(fields.map(s => s.toLowerCase())).size !== fields.length) throw new Error('Field names must be unique.');
  return fields;
}
export function extractionRecords(source: string): string[] {
  if (source.length > MAX_RECORDS * (MAX_RECORD_CHARS + 10)) throw new Error('Input is too large. Split it into smaller batches.');
  const records = source.split(/^---[ \t]*\r?$/m).map(s => s.trim());
  if (records.length > MAX_RECORDS || records.some(s => !s || s.length > MAX_RECORD_CHARS)) throw new Error('Enter up to 12 nonempty records, each at most 1,600 characters, separated by a line containing only ---.');
  return records;
}
type Candidate = { field: string; value: string; quote: string };
function candidate(raw: unknown): Candidate | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { field, value, quote } = raw as Record<string, unknown>;
  if (typeof field !== 'string' || typeof value !== 'string' || typeof quote !== 'string') return null;
  if (!value.trim() || value.length > 120 || quote.length < 6 || quote.length > 220) return null;
  return { field, value: value.trim(), quote };
}
export function matchExtraction(raw: unknown, source: string, fields: string[]): ExtractCell[] {
  if (!Array.isArray(raw) || raw.length > 24) throw new Error('Expected a bounded JSON array of extraction candidates.');
  const candidates = raw.map(candidate).filter((c): c is Candidate => c !== null);
  return fields.map(field => {
    const matched = candidates.filter(c => c.field === field && source.includes(c.quote) && c.quote.includes(c.value));
    const distinct = new Set(matched.map(c => c.value));
    if (distinct.size !== 1) return { field, value: '', quote: '', status: distinct.size ? 'conflicting' : 'missing' };
    return { ...matched[0], status: 'source-matched' };
  });
}
function csvCell(value: string): string {
  const guarded = (startsLikeFormula(value) || /^[\t\r\n]/.test(value)) ? `'${value}` : value;
  return `"${guarded.replace(/"/g, '""')}"`;
}
export function extractionCsv(fields: string[], rows: ExtractRecord[]): string {
  const header = ['Record', ...fields.flatMap(f => [`Value: ${f}`, `Evidence: ${f}`, `Status: ${f}`])];
  const lines = rows.map(row => [String(row.record), ...fields.flatMap(f => {
    const c = row.cells.find(x => x.field === f);
    return c ? [c.value, c.quote, c.status] : ['', '', 'missing'];
  })]);
  return `${[header, ...lines].map(line => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
export function extractionSummary(rows: ExtractRecord[]): string {
  const lines = rows.flatMap(row => [`Record ${row.record}`, ...row.cells.map(c =>
    c.status === 'source-matched' || c.status === 'user-corrected' ? `${c.field}: ${c.value}${c.status === 'user-corrected' ? ' (user corrected)' : ''}\n  Source: ${c.quote}` : `${c.field}: ${c.status}; left blank`), '']);
  return ['Check each value and its source quote. A text match does not prove the correct field or record meaning. Missing and conflicting values are blank in the CSV.', '', ...lines].join('\n');
}
