/* eslint-disable complexity, max-params, sonarjs/no-nested-template-literals -- one action dispatcher keeps every calendar command together. */
/**
 * AI tool: deterministic perpetual calendar, date arithmetic and holiday lookup.
 * The model calls this instead of calculating weekdays, Easter, nth-weekday holidays or date differences itself.
 */
import type { ToolDefinition } from './types';
import {
  addDays, daysInMonth, dayOfYear, diffDays, formatLongDate, isoWeek, localTodayIso, monthGrid,
  MONTH_NAMES, parseIsoDate, requireIsoDate, toIso, weekdayIso, weekdayName, WEEKDAY_SHORT, type CalendarCell,
} from '../../calendar/gregorian';
import {
  daysUntil, HOLIDAY_CATEGORIES, HOLIDAY_REGIONS, holidaysBetween, holidaysForYear, holidaysOn, nextHolidays,
  type HolidayOccurrence, type HolidayQueryOptions,
} from '../../calendar/holidays';

export const CALENDAR_TOOL_IDS = new Set(['calendar_helper']);

export const CALENDAR_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'calendar_helper',
    name: 'calendar_helper',
    displayName: 'Perpetual calendar and holidays',
    icon: 'calendar',
    description: "ALWAYS use this tool for calendar math, weekdays, week numbers and holidays instead of calculating dates in your head. It is an exact perpetual Gregorian calendar for any year with a large holiday database: global and UN days; US federal and popular days; UK, Canada, Australia, India, China, Japan, Korea, Mexico, Brazil, Germany, France, Spain and Italy holidays; Easter, Orthodox Easter and Lunar New Year (2020-2035); Thanksgiving; Black Friday, Small Business Saturday, Cyber Monday and Giving Tuesday; Administrative Professionals Day (Secretary's Day), Boss's Day, Employee Appreciation Day, National Donut Day, Pi Day, Earth Day, Pride Month and many more. Actions: month (calendar grid with holidays), date_info (weekday, ISO week, day of year, holidays), holidays (year, month or date range, filter by region/category/query), next_holiday (upcoming holidays with days until), add_days, diff and weekday. Use it before making any content or business calendar so dates and holidays are correct. Regional, approximate and observed dates are labelled; never treat an approximate date as certain.",
    parameters: {
      action: {
        type: 'string',
        description: 'month, date_info, holidays, next_holiday, add_days, diff or weekday',
        required: true,
        enum: ['month', 'date_info', 'holidays', 'next_holiday', 'add_days', 'diff', 'weekday'],
      },
      year: { type: 'string', description: 'Four-digit year, for example 2026' },
      month: { type: 'string', description: 'Month number 1-12 or month name, for example April' },
      date: { type: 'string', description: 'A date in YYYY-MM-DD form (default today for date_info, add_days and next_holiday)' },
      start: { type: 'string', description: 'Start date YYYY-MM-DD for holidays range or diff' },
      end: { type: 'string', description: 'End date YYYY-MM-DD for holidays range or diff' },
      days: { type: 'string', description: 'Whole number of days to add (may be negative) for add_days' },
      region: {
        type: 'string',
        description: `Region filter: all, global, ${HOLIDAY_REGIONS.filter((r) => r !== 'global').join(', ')}. A country filter also includes global days.`,
      },
      category: { type: 'string', description: `Holiday category: all, ${HOLIDAY_CATEGORIES.join(', ')}` },
      query: { type: 'string', description: 'Words to match in a holiday name, for example Secretary or Thanksgiving' },
      week_start: { type: 'string', description: 'sunday (default) or monday, for the month grid' },
      count: { type: 'string', description: 'How many upcoming holidays to return (1-20, default 5)' },
      limit: { type: 'string', description: 'Maximum number of holiday lines to show (default 200)' },
    },
  },
];

function parseInteger(value: unknown, label: string): number | undefined {
  if (value === undefined || value === null || String(value).trim() === '') return undefined;
  const text = String(value).trim();
  if (!/^-?\d+$/.test(text)) throw new Error(`${label} must be a whole number.`);
  return Number(text);
}

function parseYear(value: unknown, fallback: number): number {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const text = String(value).trim();
  if (!/^\d{4}$/.test(text)) throw new Error('year must be a four-digit year, for example 2026.');
  const year = Number(text);
  if (year < 1900 || year > 2200) throw new Error('Holiday years must be between 1900 and 2200. Use add_days or diff for other years.');
  return year;
}

function parseMonth(value: unknown, fallback: number): number {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const text = String(value).trim().toLowerCase();
  if (/^\d+$/.test(text)) {
    const month = Number(text);
    if (month >= 1 && month <= 12) return month;
  }
  const names = MONTH_NAMES.map((name) => name.toLowerCase());
  const index = names.findIndex((name) => name === text || name.startsWith(text) || name.slice(0, 3) === text);
  if (index >= 0) return index + 1;
  throw new Error(`month must be 1 to 12 or a month name, not "${String(value)}".`);
}

function parseIso(value: unknown, fallback: string, label: string): string {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const text = String(value).trim();
  if (text.toLowerCase() === 'today') return fallback;
  const parsed = parseIsoDate(text);
  if (!parsed) throw new Error(`${label} must be a real date in YYYY-MM-DD form, not "${text}".`);
  return toIso(parsed.year, parsed.month, parsed.day);
}

function parseWeekStart(value: unknown): 0 | 1 {
  const text = String(value ?? '').trim().toLowerCase();
  if (!text || text === 'sunday' || text === 'sun' || text === '0') return 0;
  if (text === 'monday' || text === 'mon' || text === '1') return 1;
  throw new Error('week_start must be sunday or monday.');
}

function holidayOptions(args: Record<string, unknown>): HolidayQueryOptions {
  const regionText = String(args.region ?? 'all').trim().toLowerCase();
  if (regionText && regionText !== 'all' && regionText !== 'world' && regionText !== 'everywhere') {
    const known = HOLIDAY_REGIONS.some((region) => region.toLowerCase() === regionText);
    if (!known) {
      throw new Error(`Unknown region "${String(args.region)}". Use all, global, or one of: ${HOLIDAY_REGIONS.filter((r) => r !== 'global').join(', ')}.`);
    }
  }
  return {
    region: regionText || 'all',
    ...(args.category !== undefined && String(args.category).trim() ? { category: String(args.category) } : {}),
    ...(args.query !== undefined && String(args.query).trim() ? { query: String(args.query) } : {}),
  };
}

function holidayLine(holiday: HolidayOccurrence, opts: { includeDate?: boolean; from?: string } = {}): string {
  const datePart = opts.includeDate === false ? '' : `${holiday.date} (${holiday.weekday.slice(0, 3)}) `;
  const tags = [holiday.region, holiday.category].join(', ');
  const flags = [
    holiday.observed ? 'observed' : '',
    holiday.approximate ? 'approximate' : '',
  ].filter(Boolean).join(', ');
  let timing = '';
  if (opts.from) {
    const days = daysUntil(opts.from, holiday.date);
    timing = days === 0 ? ' — today' : days === 1 ? ' — tomorrow' : ` — in ${days} days`;
  }
  const note = holiday.note ? ` — ${holiday.note}` : '';
  return `${datePart}${holiday.name} [${tags}${flags ? `; ${flags}` : ''}]${timing}${note}`;
}

function renderMonth(year: number, month: number, weekStart: 0 | 1, regionOptions: HolidayQueryOptions): string {
  const today = localTodayIso();
  const grid = monthGrid(year, month, weekStart, today);
  const holidays = holidaysForYear(year, regionOptions).filter((holiday) => holiday.date.startsWith(`${year}-${String(month).padStart(2, '0')}-`));
  const lines = [`${grid.label}`, grid.weekdays.map((name) => name.padStart(3)).join(' ')];
  for (const week of grid.weeks) {
    const hasMonthDay = week.some((cell) => cell.inMonth);
    if (!hasMonthDay) continue;
    lines.push(week.map((cell: CalendarCell) => {
      const value = cell.inMonth ? String(cell.day).padStart(2) : `(${cell.day})`;
      return value.padStart(3);
    }).join(' '));
  }
  lines.push('', `Cell format: (n) is in the previous or next month. Today: ${today}.`);
  if (holidays.length) {
    lines.push('', `Holidays in ${grid.label} (${holidays.length}):`);
    for (const holiday of holidays) lines.push(holidayLine(holiday));
    if (holidays.some((holiday) => holiday.approximate)) lines.push('Approximate dates are labelled; verify them with a local official calendar.');
  } else {
    lines.push('', `No holidays match in ${grid.label} for this filter.`);
  }
  return lines.join('\n');
}

function renderHolidayList(holidays: HolidayOccurrence[], opts: { heading?: string; limit?: number } = {}): string {
  const limit = Math.max(1, Math.min(500, opts.limit ?? 200));
  const shown = holidays.slice(0, limit);
  const lines = opts.heading ? [opts.heading] : [];
  if (!shown.length) {
    lines.push('No holidays match those filters.');
    return lines.join('\n');
  }
  for (const holiday of shown) lines.push(holidayLine(holiday));
  if (holidays.length > shown.length) lines.push(`... and ${holidays.length - shown.length} more. Narrow the filters or raise limit.`);
  if (shown.some((holiday) => holiday.approximate)) lines.push('Marked approximate dates are not guaranteed; check a local official calendar.');
  return lines.join('\n');
}

/** Runs the calendar_helper tool. */
export function runCalendarTool(_name: string, args: Record<string, unknown>): string {
  const action = String(args.action ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const today = localTodayIso();
  const options = holidayOptions(args);
  const now = new Date();
  switch (action) {
    case 'month': {
      const year = parseYear(args.year, now.getFullYear());
      const month = parseMonth(args.month, now.getMonth() + 1);
      return renderMonth(year, month, parseWeekStart(args.week_start), options);
    }
    case 'date_info': {
      const iso = parseIso(args.date, today, 'date');
      const date = requireIsoDate(iso);
      const weekday = weekdayIso(iso);
      const week = isoWeek(iso);
      const doy = dayOfYear(date);
      const total = toIso(date.year, 12, 31);
      const quarter = Math.floor((date.month - 1) / 3) + 1;
      const lines = [
        `${formatLongDate(iso)}`,
        `ISO date: ${iso}`,
        `Weekday: ${weekdayName(weekday)} (${WEEKDAY_SHORT[weekday].toUpperCase()})`,
        `ISO week: ${week.year}-W${String(week.week).padStart(2, '0')}`,
        `Day of year: ${doy} of ${dayOfYear(requireIsoDate(total))}`,
        `Quarter: Q${quarter}`,
        `Month length: ${daysInMonth(date.year, date.month)} days`,
        `Leap year: ${(date.year % 4 === 0 && (date.year % 100 !== 0 || date.year % 400 === 0)) ? 'yes' : 'no'}`,
        `Day of week number: Monday=1 to Sunday=7 -> ${weekday === 0 ? 7 : weekday}`,
      ];
      const holidays = holidaysOn(iso, options);
      lines.push(holidays.length ? `Holidays on this date: ${holidays.map((holiday) => holidayLine(holiday, { includeDate: false })).join('; ')}` : 'Holidays on this date: none match this filter.');
      return lines.join('\n');
    }
    case 'holidays': {
      const hasRange = args.start !== undefined || args.end !== undefined;
      let holidays: HolidayOccurrence[];
      let heading: string;
      if (hasRange) {
        if (args.start === undefined || args.end === undefined) throw new Error('Give both start and end dates for a date range.');
        const start = parseIso(args.start, today, 'start');
        const end = parseIso(args.end, today, 'end');
        holidays = holidaysBetween(start, end, options);
        heading = `Holidays from ${start} to ${end}`;
      } else {
        const year = parseYear(args.year, now.getFullYear());
        holidays = holidaysForYear(year, options);
        if (args.month !== undefined && String(args.month).trim()) {
          const month = parseMonth(args.month, now.getMonth() + 1);
          holidays = holidays.filter((holiday) => holiday.date.startsWith(`${year}-${String(month).padStart(2, '0')}-`));
          heading = `Holidays in ${MONTH_NAMES[month - 1]} ${year}`;
        } else {
          heading = `Holidays in ${year}`;
        }
      }
      const filter = [options.region && options.region !== 'all' ? `region ${String(options.region).toUpperCase()}` : 'all regions', options.category ? `category ${options.category}` : '', options.query ? `matching "${options.query}"` : ''].filter(Boolean).join(', ');
      const limit = parseInteger(args.limit, 'limit') ?? 200;
      return renderHolidayList(holidays, { heading: `${heading} (${filter}; ${holidays.length} found):`, limit });
    }
    case 'next_holiday': {
      const from = parseIso(args.date ?? args.from, today, 'date');
      const count = Math.max(1, Math.min(20, parseInteger(args.count, 'count') ?? 5));
      const holidays = nextHolidays(from, count, options);
      if (!holidays.length) return `No upcoming holidays match from ${from}.`;
      const lines = [`Next ${holidays.length} holiday${holidays.length === 1 ? '' : 's'} from ${from}:`];
      for (const holiday of holidays) lines.push(holidayLine(holiday, { from }));
      if (holidays.some((holiday) => holiday.approximate)) lines.push('Marked approximate dates are not guaranteed; check a local official calendar.');
      return lines.join('\n');
    }
    case 'add_days': {
      const start = parseIso(args.date, today, 'date');
      const days = parseInteger(args.days ?? args.count, 'days');
      if (days === undefined) throw new Error('Give days, a whole number to add (negative to subtract).');
      const result = addDays(start, days);
      return `${start} ${days < 0 ? 'minus' : 'plus'} ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} = ${result} (${weekdayName(result)}).`;
    }
    case 'diff': {
      if (args.start === undefined || args.end === undefined) throw new Error('Give both start and end dates for diff.');
      const start = parseIso(args.start, today, 'start');
      const end = parseIso(args.end, today, 'end');
      const signed = diffDays(start, end);
      const abs = Math.abs(signed);
      const weeks = Math.floor(abs / 7);
      const days = abs % 7;
      const direction = signed === 0 ? 'the same day' : signed > 0 ? `${end} is after ${start}` : `${end} is before ${start}`;
      return `${direction} by ${abs} day${abs === 1 ? '' : 's'} (${weeks} week${weeks === 1 ? '' : 's'} and ${days} day${days === 1 ? '' : 's'}). Signed difference (end - start): ${signed} days. Weekdays: ${weekdayName(start)} to ${weekdayName(end)}.`;
    }
    case 'weekday': {
      const date = parseIso(args.date, today, 'date');
      const week = isoWeek(date);
      return `${date} is a ${weekdayName(date)} (${weekdayIso(date) === 0 ? 0 : weekdayIso(date)} with Sunday=0; ISO week ${week.year}-W${String(week.week).padStart(2, '0')}).`;
    }
    default:
      throw new Error('calendar_helper needs action: month, date_info, holidays, next_holiday, add_days, diff or weekday.');
  }
}

