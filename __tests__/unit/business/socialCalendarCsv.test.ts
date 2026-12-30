import {
  SOCIAL_CALENDAR_CSV_COLUMNS, calendarRowsToCsv, csvEscapeCell, hasCalendarCsvHeader,
} from '../../../src/business/socialCalendarCsv';
import { buildSocialCalendarRows, updateCalendarRow } from '../../../src/business/socialCalendar';

/** Small RFC 4180 reader used only to check that a reopened CSV gives the exact cells back. */
function parseCsv(csv: string): string[][] {
  const clean = csv.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\r' && clean[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i += 1; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const row = (over: Record<string, string> = {}) => Object.fromEntries(
  SOCIAL_CALENDAR_CSV_COLUMNS.map((column) => [column, over[column] ?? '']),
) as Record<(typeof SOCIAL_CALENDAR_CSV_COLUMNS)[number], string>;

describe('social calendar CSV export', () => {
  it('keeps the exact stable header row and column order', () => {
    expect([...SOCIAL_CALENDAR_CSV_COLUMNS]).toEqual([
      'date', 'day', 'local_time', 'timezone', 'platform', 'audience_segment', 'content_pillar',
      'funnel_stage', 'format', 'hook', 'caption', 'call_to_action', 'visual_prompt', 'hashtags',
      'source_or_claim', 'status', 'results_to_review',
    ]);
    const csv = calendarRowsToCsv([]);
    expect(csv).toBe(`${SOCIAL_CALENDAR_CSV_COLUMNS.join(',')}\r\n`);
    expect(hasCalendarCsvHeader(csv)).toBe(true);
    expect(hasCalendarCsvHeader(`\uFEFF${csv}`)).toBe(true);
    expect(hasCalendarCsvHeader('date,day,platform\r\n')).toBe(false);
    expect(calendarRowsToCsv([], { eol: '\n' })).toBe(`${SOCIAL_CALENDAR_CSV_COLUMNS.join(',')}\n`);
  });

  it('quotes commas, double quotes, multiline captions and edge spaces exactly', () => {
    expect(csvEscapeCell('plain')).toBe('plain');
    expect(csvEscapeCell('a,b')).toBe('"a,b"');
    expect(csvEscapeCell('say "hello"')).toBe('"say ""hello"""');
    expect(csvEscapeCell('line one\nline two')).toBe('"line one\nline two"');
    expect(csvEscapeCell(' padded ')).toBe('" padded "');
    expect(csvEscapeCell(undefined)).toBe('');
    expect(csvEscapeCell(null)).toBe('');
  });

  it('writes UTF-8 text, empty optional fields and multiline captions that reopen without corruption', () => {
    const rows = [
      row({ date: '2026-04-01', platform: 'LinkedIn', caption: 'Line one\nLine "two", with a comma', hashtags: '', results_to_review: '' }),
      row({ date: '2026-04-02', platform: 'Instagram', caption: 'Café tips — save this ✓', call_to_action: 'Comma, inside' }),
    ];
    const csv = calendarRowsToCsv(rows, { bom: true });
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const parsed = parseCsv(csv);
    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toEqual([...SOCIAL_CALENDAR_CSV_COLUMNS]);
    expect(parsed[1]).toHaveLength(SOCIAL_CALENDAR_CSV_COLUMNS.length);
    const captionIndex = SOCIAL_CALENDAR_CSV_COLUMNS.indexOf('caption');
    expect(parsed[1][captionIndex]).toBe('Line one\nLine "two", with a comma');
    expect(parsed[2][captionIndex]).toBe('Café tips — save this ✓');
    expect(parsed[1][SOCIAL_CALENDAR_CSV_COLUMNS.indexOf('hashtags')]).toBe('');
  });

  it('reopening an exported calendar, editing a row and exporting again keeps every other cell intact', () => {
    const { rows } = buildSocialCalendarRows({
      startDate: '2026-04-01', weeks: 1, platforms: 'instagram, linkedin', postsPerWeek: 2,
      pillars: ['Tax tips'], objective: '10 discovery calls', audience: 'Restaurant owners',
      timezone: 'America/Chicago', region: 'US', niche: 'bookkeeping',
    });
    const first = calendarRowsToCsv(rows);
    const parsed = parseCsv(first);
    const header = parsed[0];
    const reopened = parsed.slice(1).map((cells) => Object.fromEntries(header.map((column, i) => [column, cells[i] ?? '']))) as typeof rows;
    expect(reopened).toHaveLength(rows.length);
    const edited = updateCalendarRow(reopened, 0, { caption: 'Edited caption, with a comma\nand a second line', status: 'approved' });
    const second = calendarRowsToCsv(edited);
    const parsedAgain = parseCsv(second);
    const captionIndex = header.indexOf('caption');
    expect(parsedAgain[1][captionIndex]).toBe('Edited caption, with a comma\nand a second line');
    expect(parsedAgain[1][header.indexOf('status')]).toBe('approved');
    expect(parsedAgain[2]).toEqual(parsed[2]);
  });
});
