/**
 * "Tell me about new pull requests and failed checks": a scheduled watch on the GitHub repos the person listed. The first run only
 * remembers what is open; later runs say what is NEW since the last one (a pull request that appeared, a check that started failing).
 * Pure: the runner reads GitHub and stores the snapshot, this decides what is new and how it reads.
 */
export interface GitHubSnapshot { pullRequests: string[]; failedRuns: string[] }

/** The snapshot kept between runs, as one string (the task keeps one text per run). */
export const snapshotText = (s: GitHubSnapshot): string => JSON.stringify(s);

/** The snapshot a previous run kept, or null on the first run or when the saved text is not one. */
export function readSnapshot(text: string | undefined): GitHubSnapshot | null {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed?.pullRequests) && Array.isArray(parsed?.failedRuns) ? parsed : null;
  } catch { return null; }
}

/** What is in `now` but not in `before`. With no `before` (the first run) nothing counts as new. */
export function newGitHubItems(before: GitHubSnapshot | null, now: GitHubSnapshot): GitHubSnapshot {
  if (!before) return { pullRequests: [], failedRuns: [] };
  return {
    pullRequests: now.pullRequests.filter((p) => !before.pullRequests.includes(p)),
    failedRuns: now.failedRuns.filter((f) => !before.failedRuns.includes(f)),
  };
}

/**
 * The snapshot to keep after a run. A repo that could not be reached this time keeps the items it had before, so it is not announced
 * again as new when it comes back. `skipped` is the list gather.ts returns ("owner/repo (reason)" or a note about the token).
 */
export function keepUnreachable(before: GitHubSnapshot | null, now: GitHubSnapshot, skipped: string[]): GitHubSnapshot {
  if (!before) return now;
  const repos = skipped.map((s) => s.split(' ')[0]).filter((r) => /^[^/\s]+\/[^/\s]+$/.test(r));
  const kept = (items: string[], fresh: string[]) => [...fresh, ...items.filter((i) => repos.some((r) => i.startsWith(`${r} `)) && !fresh.includes(i))];
  return { pullRequests: kept(before.pullRequests, now.pullRequests), failedRuns: kept(before.failedRuns, now.failedRuns) };
}

/** The message for the chat, or null when nothing is new. */
export function githubWatchText(fresh: GitHubSnapshot): string | null {
  const lines: string[] = [];
  if (fresh.failedRuns.length) lines.push('Checks that failed:', ...fresh.failedRuns.map((r) => `- ${r}`));
  if (fresh.pullRequests.length) lines.push('New pull requests:', ...fresh.pullRequests.map((p) => `- ${p}`));
  return lines.length ? lines.join('\n') : null;
}
