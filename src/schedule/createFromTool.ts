/**
 * Lets the AI make a scheduled task from what you say ("remind me every morning at 7 to read me the news"). The model fills in
 * the fields; this checks them and saves the task, and returns the sentence the model tells you. Pure apart from the store.
 */
import { describeTiming, nextTimeOfDay, parseClock, type Repeat } from './due';
import { useSchedule } from './store';
import { useGitHubRepos } from '../services/github/githubRepos';
import { normalizeBrowseUrl } from '../services/browser/browserService';

const REPEATS: Repeat[] = ['once', 'daily', 'weekdays', 'weekly'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export { parseClock } from './due';

/** The optional page a task reads first: checked as a web address, or an error to tell the model. */
function pageFrom(raw: unknown): { url?: string; error?: string } {
  if (!String(raw ?? '').trim()) return {};
  try { return { url: normalizeBrowseUrl(String(raw)) }; } catch (e) { return { error: `That page address cannot be used: ${(e as Error).message}` }; }
}

/** What the saved reply says about a page the task reads first (nothing, when it reads none). */
function readsNote(url: string | undefined): string {
  return url ? ` It reads ${url} first, text only, and does not press anything there.` : '';
}

const KINDS = ['prompt', 'briefing', 'routine', 'watch', 'github'] as const;
type Kind = typeof KINDS[number];
const MAX_STEPS = 10;

/** The steps of a routine, one per line; a leading number or bullet is dropped. */
export function stepsFrom(raw: unknown): string[] {
  return String(raw ?? '').split('\n').map((line) => line.replace(/^\s*(\d+[.)]|[-*])\s*/, '').trim()).filter(Boolean).slice(0, MAX_STEPS);
}

interface Draft { kind: Kind; prompt: string; steps: string[]; url?: string }

function kindFrom(raw: unknown): Kind {
  const word = String(raw ?? 'prompt').toLowerCase();
  return (KINDS as readonly string[]).includes(word) ? word as Kind : 'prompt';
}

/** What a task of this kind needs before it can be saved, or null when it has it. */
function taskProblem(d: Draft): string | null {
  if (d.kind === 'routine' && d.steps.length === 0) return 'A routine needs its steps, one per line.';
  if (d.kind === 'watch' && !d.url) return 'A watch needs the web page to watch.';
  if (d.kind === 'prompt' && !d.prompt) return 'Say what the task should do.';
  if (d.kind === 'github' && useGitHubRepos.getState().repos.length === 0) return 'Add a GitHub repo in Settings first, so there is something to watch.';
  return null;
}

function defaultName(d: Draft): string {
  if (d.kind === 'briefing') return 'Daily briefing';
  if (d.kind === 'github') return 'GitHub pull requests and checks';
  if (d.kind === 'watch') return `Watch ${(d.url ?? '').replace(/^https?:\/\//, '').slice(0, 40)}`;
  if (d.kind === 'routine') return `Routine: ${d.steps[0] ?? ''}`.slice(0, 40);
  return d.prompt.slice(0, 40);
}

export function createScheduledTask(args: Record<string, unknown>, now = Date.now()): string {
  const clock = parseClock(String(args.time ?? ''));
  if (!clock) return 'The time was not clear. Ask the user for a time like 07:30.';
  const repeat = String(args.repeat ?? 'daily').toLowerCase() as Repeat;
  if (!REPEATS.includes(repeat)) return 'The repeat must be once, daily, weekdays or weekly.';
  const weekday = DAYS.indexOf(String(args.weekday ?? '').toLowerCase());
  if (repeat === 'weekly' && weekday < 0) return 'For a weekly task, say which day of the week.';
  const page = pageFrom(args.url);
  if (page.error) return page.error;
  const d: Draft = { kind: kindFrom(args.kind), prompt: String(args.task ?? '').trim(), steps: stepsFrom(args.steps), url: page.url };
  const problem = taskProblem(d);
  if (problem) return problem;
  const name = String(args.name ?? '').trim().slice(0, 60) || defaultName(d);
  const timing = { repeat, hour: clock.hour, minute: clock.minute, ...(repeat === 'weekly' ? { weekday } : {}), ...(repeat === 'once' ? { onceAt: nextTimeOfDay(clock.hour, clock.minute, now) } : {}) };
  const stored = d.kind === 'routine' ? d.steps.join('\n') : d.kind === 'briefing' ? '' : d.prompt;
  useSchedule.getState().add({ name, kind: d.kind, prompt: stored, url: d.url, ...(d.kind === 'routine' ? { steps: d.steps } : {}), ...timing });
  // Only the saving is reported here. Whether a notification will really appear is checked separately (see notificationNote).
  const note = d.kind === 'github' ? ' It tells you about new pull requests and failed checks on your listed repos.' : d.kind === 'watch' ? ` It checks ${d.url} and tells you when it changes.` : readsNote(d.url);
  return `Saved the schedule "${name}": ${describeTiming({ ...timing, createdAt: now }).toLowerCase()}.${note} It can be seen or changed in Settings > Scheduled tasks.`;
}
