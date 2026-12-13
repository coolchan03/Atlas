/**
 * Whether the AI is really learning from the internet. The switch in the setup only says what was asked for: the engine skips the web
 * search when off-grid mode is on, so "on" in the setup is not the same as "searching". This turns the two facts into one plain line,
 * and counts how many of the sources used so far came from the web.
 */
export interface WebStatus { state: 'off' | 'blocked' | 'on'; headline: string; detail: string }

export function webStatus(useWeb: boolean, offGrid: boolean): WebStatus {
  if (!useWeb) return { state: 'off', headline: 'Internet: not used', detail: 'It learns only from your documents and the offline library.' };
  if (offGrid) return { state: 'blocked', headline: 'Internet: asked for, but blocked', detail: 'Off-grid mode is on, so nothing is searched on the web. Turn off-grid mode off to use it.' };
  return { state: 'on', headline: 'Internet: used', detail: 'It searches the web for each question and cites what it finds. With no connection, the search is skipped.' };
}

interface WithSources { sourceList?: ReadonlyArray<{ kind: string }> }

/** How many sources the reports used, and how many of them came from the web. */
export function webSourceCount(reports: ReadonlyArray<WithSources> | undefined): { web: number; total: number } {
  let web = 0; let total = 0;
  for (const r of reports ?? []) for (const s of r.sourceList ?? []) { total += 1; if (s.kind === 'web') web += 1; }
  return { web, total };
}

/** The line under the headline: what has actually been used so far. */
export function webUsedLine(counts: { web: number; total: number }): string {
  if (!counts.total) return 'No sources used yet.';
  if (!counts.web) return `${counts.total} sources used so far, none from the web.`;
  return `${counts.web} of ${counts.total} sources used so far came from the web.`;
}
