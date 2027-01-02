/**
 * Reads what is waiting on the person: drafts in Approvals, reminders still to come today, and, when a token is saved, the
 * open pull requests and failed workflow runs on the repos they listed. Each network check is optional: a repo that cannot be
 * reached is named in "not checked", never silently dropped.
 */
import { useApprovalQueue } from '../services/approvals/approvalQueue';
import { useSchedule } from '../schedule/store';
import { nextOccurrence } from '../schedule/due';
import { useGitHubRepos } from '../services/github/githubRepos';
import { loadGitHubToken } from '../services/github/githubToken';
import * as api from '../services/github/githubApi';
import { parseRepo } from '../services/github/githubPolicy';
import { calendarEvents } from '../atlasTools/deviceTools';
import { blockersText, type DigestInput } from './blockers';

const endOfToday = (now: number): number => { const d = new Date(now); d.setHours(23, 59, 59, 999); return d.getTime(); };

/** Enabled scheduled tasks whose next run is still today. */
function remindersToday(now: number): string[] {
  const end = endOfToday(now);
  return useSchedule.getState().tasks
    .filter((t) => t.enabled)
    .filter((t) => { const next = nextOccurrence(t, now); return next !== null && next <= end; })
    .map((t) => t.name);
}

export async function githubBlockers(repos: string[], skipped: string[]): Promise<Pick<DigestInput, 'pullRequests' | 'failedRuns'>> {
  const pullRequests: string[] = [];
  const failedRuns: string[] = [];
  const token = await loadGitHubToken();
  if (!token) {
    if (repos.length > 0) skipped.push('GitHub has no token saved');
    return { pullRequests, failedRuns };
  }
  for (const full of repos) {
    const parsed = parseRepo(full);
    if (!parsed) continue;
    const c = { token, owner: parsed.owner, repo: parsed.repo };
    try {
      const prs = await api.listPullRequests(c);
      prs.forEach((p) => pullRequests.push(`${full} #${p.number} ${p.title}`));
      const runs = await api.listRuns(c);
      runs.filter((r) => r.conclusion === 'failure').forEach((r) => failedRuns.push(`${full} ${r.name} on ${r.head_branch}`));
    } catch (e) {
      skipped.push(`${full} (${(e as Error).message})`);
    }
  }
  return { pullRequests, failedRuns };
}

/** The next day of calendar events. A calendar that cannot be read is named in "not checked". */
async function calendarLines(skipped: string[]): Promise<string[]> {
  try {
    const text = await calendarEvents(1);
    if (text.startsWith('- ')) return text.split('\n').map((l) => l.replace(/^- /, '').replace(/ \[ref: [^\]]*\]$/, ''));
    if (!text.startsWith('No events')) skipped.push('Calendar (no permission)');
  } catch {
    skipped.push('Calendar (not available here)');
  }
  return [];
}

/** The digest for right now, as plain text. */
export async function morningDigestText(now = Date.now()): Promise<string> {
  const skipped: string[] = [];
  const repos = useGitHubRepos.getState().repos;
  const github = await githubBlockers(repos, skipped);
  return blockersText({
    events: await calendarLines(skipped),
    approvals: useApprovalQueue.getState().items.length,
    reminders: remindersToday(now),
    ...github,
    skipped,
  });
}
