/** The watch_company tool: sets up an earnings watch (SEC filings) or a news watch for a company, as a scheduled task. */
import type { ToolDefinition } from '../services/tools/types';

export const COMPANY_WATCH_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'watch_company', name: 'watch_company', displayName: 'Watch a company', icon: 'trending-up', requiresNetwork: true,
    description: 'Watch a company for the person. earnings: checks its filings with the SEC (US-listed companies, by ticker) and writes up each new quarterly or annual report or results release, with the figures. news: checks the news about a company, competitor or product and lists new stories with a short note on what matters. Runs once a day (or week); Atlantis must be open at the time.',
    parameters: {
      kind: { type: 'string', description: 'earnings or news', enum: ['earnings', 'news'], required: true },
      company: { type: 'string', description: 'For earnings, the ticker, like AAPL. For news, the company or product name, like "Acme pricing"', required: true },
      time: { type: 'string', description: 'Time of day to check, like 08:00 (default 08:00)' },
      repeat: { type: 'string', description: 'daily (default) or weekly', enum: ['daily', 'weekly'] },
      focus: { type: 'string', description: 'What the notes should focus on (optional)' },
    },
  },
];

/** Saves the watch as a scheduled task; the schedule runner checks at the set time. */
export function runCompanyWatchTool(args: Record<string, unknown>): string {
  const kind = args.kind === 'news' ? 'news' : args.kind === 'earnings' ? 'earnings' : '';
  const company = String(args.company ?? '').trim().slice(0, 80);
  if (!kind) return 'Say whether to watch earnings or news.';
  if (!company) return kind === 'earnings' ? 'Give the ticker, like AAPL.' : 'Give the company or product to follow.';
  if (kind === 'earnings' && !/^[A-Za-z.-]{1,8}$|^\d{1,10}$/.test(company)) return 'Earnings watches take a US ticker, like AAPL or BRK.B.';
  const { parseClock } = require('../schedule/due') as typeof import('../schedule/due');
  const clock = parseClock(String(args.time ?? '08:00'));
  if (!clock) return 'The time was not clear. Give a time like 08:00.';
  const repeat = args.repeat === 'weekly' ? 'weekly' : 'daily';
  const { useSchedule } = require('../schedule/store') as typeof import('../schedule/store');
  const name = kind === 'earnings' ? `Earnings: ${company.toUpperCase()}` : `News: ${company}`;
  useSchedule.getState().add({ name, kind, prompt: String(args.focus ?? '').trim().slice(0, 500), url: kind === 'earnings' ? company.toUpperCase() : company, repeat, hour: clock.hour, minute: clock.minute, ...(repeat === 'weekly' ? { weekday: new Date().getDay() } : {}) });
  const pad = (n: number) => String(n).padStart(2, '0');
  const subject = kind === 'earnings' ? `${company.toUpperCase()}'s results filings` : `the news about ${company}`;
  return `Watching ${subject} ${repeat === 'weekly' ? 'every week' : 'every day'} at ${pad(clock.hour)}:${pad(clock.minute)}. The first check notes what is there now; after that only new items make a chat. It is on the Watchers screen.`;
}
