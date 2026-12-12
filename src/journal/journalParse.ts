/**
 * Reads a journal file the user downloaded from their journal website. Pure: the text is passed in.
 * Plain text and Markdown are split at date headings (2026-12-01, December 1, 2026, 12/01/2026, 1 December 2026).
 * JSON is read as an array of objects with a date and a text field. Text with no dates becomes one undated entry.
 */

export interface JournalEntry { date: string; text: string }

/** The most text a journal file may hold. A larger file is refused rather than read into memory. */
export const JOURNAL_FILE_LIMIT = 5_000_000;

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/** Returns an ISO date (YYYY-MM-DD) when the line is only a date heading, otherwise null. */
export function dateHeading(line: string): string | null {
  const t = line.trim().replace(/^#+\s*/, '').replace(/[*_]/g, '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return validIso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) return validIso(+m[3], +m[1], +m[2]);
  m = /^([A-Za-z]+)\.? (\d{1,2}),? (\d{4})$/.exec(t);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()]) return validIso(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]);
  m = /^(\d{1,2}) ([A-Za-z]+),? (\d{4})$/.exec(t);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) return validIso(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
  return null;
}

function validIso(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseJson(text: string): JournalEntry[] | null {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return null; }
  const list = Array.isArray(data) ? data : (data as { entries?: unknown })?.entries;
  if (!Array.isArray(list)) return null;
  const out: JournalEntry[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const body = [row.text, row.body, row.content, row.entry].find(v => typeof v === 'string') as string | undefined;
    if (!body?.trim()) continue;
    const rawDate = typeof row.date === 'string' ? row.date.trim().slice(0, 10) : '';
    out.push({ date: dateHeading(rawDate) ?? '', text: body.trim() });
  }
  return out;
}

function splitByHeadings(text: string): JournalEntry[] {
  const out: JournalEntry[] = [];
  let date = '';
  let lines: string[] = [];
  const flush = () => {
    const body = lines.join('\n').trim();
    if (body) out.push({ date, text: body });
    lines = [];
  };
  for (const line of text.split(/\r?\n/)) {
    const heading = dateHeading(line);
    if (heading) { flush(); date = heading; } else lines.push(line);
  }
  flush();
  return out;
}

/** Splits a downloaded journal into dated entries, oldest first. Entries with no text are dropped. */
export function parseJournal(text: string): JournalEntry[] {
  const trimmed = text.replace(/^﻿/, '').trim();
  const entries = (trimmed.startsWith('[') || trimmed.startsWith('{') ? parseJson(trimmed) : null) ?? splitByHeadings(trimmed);
  return entries.filter(e => e.text.length > 0).sort((a, b) => a.date.localeCompare(b.date));
}
