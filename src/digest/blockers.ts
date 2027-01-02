/**
 * "What's blocking" in plain lines: the things waiting on the person today. Pure: the gatherer (digest/gather.ts) reads the
 * stores and GitHub, and this only decides what to say and in what order.
 */

export interface DigestInput {
  /** The rest of today's calendar, one line each. */
  events?: string[];
  /** Drafts waiting in Approvals. */
  approvals: number;
  /** Reminders due today that are not done yet (their titles). */
  reminders: string[];
  /** Open pull requests on the listed repos, as "owner/name #n title". */
  pullRequests: string[];
  /** Workflow runs whose latest result failed, as "owner/name workflow on branch". */
  failedRuns: string[];
  /** Repos that could not be checked, with the reason (token missing, network down). */
  skipped: string[];
}

const MAX_LINES = 5;

function section(title: string, lines: string[]): string[] {
  if (lines.length === 0) return [];
  const shown = lines.slice(0, MAX_LINES).map((l) => `- ${l}`);
  const more = lines.length > MAX_LINES ? [`- and ${lines.length - MAX_LINES} more`] : [];
  return [`${title} (${lines.length})`, ...shown, ...more];
}

/** The digest as plain text, most urgent first. An empty day says so in one line. */
export function blockersText(input: DigestInput): string {
  const parts: string[] = [];
  parts.push(...section('Failed checks on GitHub', input.failedRuns));
  parts.push(...section('Pull requests open', input.pullRequests));
  if (input.approvals > 0) parts.push(`Drafts waiting for your approval: ${input.approvals}`);
  parts.push(...section('Reminders due today', input.reminders));
  parts.push(...section('On your calendar in the next day', input.events ?? []));
  if (input.skipped.length > 0) parts.push(`Not checked: ${input.skipped.join('; ')}`);
  return parts.length === 0 ? 'Nothing is blocking you right now.' : parts.join('\n');
}
