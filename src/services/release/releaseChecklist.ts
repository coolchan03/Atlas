/** The manual release smoke checks, kept in one pure list so the app checklist and its report stay in step. */

export type ReleasePlatform = 'android' | 'windows' | 'web';
export type ReleaseCheckStatus = 'untested' | 'pass' | 'fail';

export interface ReleaseCheckItem {
  id: string;
  platform: ReleasePlatform;
  title: string;
  steps: string;
}

export const RELEASE_PLATFORM_ORDER: readonly ReleasePlatform[] = ['android', 'windows', 'web'];
export const RELEASE_PLATFORM_LABEL: Record<ReleasePlatform, string> = {
  android: 'Android',
  windows: 'Windows',
  web: 'Web and browser',
};
export const RELEASE_STATUS_LABEL: Record<ReleaseCheckStatus, string> = {
  untested: 'Not run',
  pass: 'Pass',
  fail: 'Fail',
};

export const RELEASE_CHECK_ITEMS: readonly ReleaseCheckItem[] = [
  { id: 'android-upgrade', platform: 'android', title: 'Clean install and upgrade', steps: 'Install the new APK over the old build. Confirm chats, projects and models stay.' },
  { id: 'android-backup', platform: 'android', title: 'Encrypted backup and restore', steps: 'Export a password-protected backup, restore it on a fresh install. Wrong password fails plainly.' },
  { id: 'android-sync', platform: 'android', title: 'Two-device nearby sync and conflict', steps: 'Pair two phones, edit the same chat or file on both, then sync. No silent loss.' },
  { id: 'android-coding', platform: 'android', title: 'On-device coding', steps: 'Ask for a small file change, approve it and run the tests. Diff, test result and rollback show.' },
  { id: 'android-network', platform: 'android', title: 'Network interruption', steps: 'Start a remote call or sync, turn the network off and on. Draft stays and no send repeats.' },
  { id: 'android-team', platform: 'android', title: 'Team artifact files', steps: 'Run a small Team task, open the result, show the diff and roll back. Paths match disk.' },
  { id: 'windows-install', platform: 'windows', title: 'Installer, portable and update check', steps: 'Run the Setup exe, portable exe and zip. Check the in-app update result is truthful.' },
  { id: 'windows-sandbox', platform: 'windows', title: 'Shell sandbox and trusted folder', steps: 'Run a harmless command in a granted folder. Also try a non-granted folder; the OS must deny it.' },
  { id: 'windows-backup-coding', platform: 'windows', title: 'Encrypted backup, restore and coding', steps: 'Export and fresh restore a backup. Run one coding task and see its test receipts.' },
  { id: 'web-install', platform: 'web', title: 'Install, offline reload and Settings', steps: 'Open the HTTPS site, reload offline, open Settings and check the shell and pairing screen.' },
  { id: 'web-forms', platform: 'web', title: 'Real browser forms and browsing', steps: 'Read a page, fill and submit a test form only after approval. Actions and outcome are truthful.' },
  { id: 'web-network', platform: 'web', title: 'Network interruption', steps: 'Start a prompt or sync, go offline and reconnect. Draft stays and the status is truthful.' },
];

export function normalizeReleaseVersion(version: string): string {
  return version.trim() || 'unknown version';
}

export function releaseCheckKey(version: string, id: string): string {
  return `${normalizeReleaseVersion(version)}::${id}`;
}

export function releaseStatusFor(statuses: Record<string, ReleaseCheckStatus>, version: string, id: string): ReleaseCheckStatus {
  const value = statuses[releaseCheckKey(version, id)];
  return value === 'pass' || value === 'fail' ? value : 'untested';
}

/** Tapping the active choice clears it back to Not run. */
export function cycleReleaseCheck(current: ReleaseCheckStatus, choice: 'pass' | 'fail'): ReleaseCheckStatus {
  return current === choice ? 'untested' : choice;
}

export function summarizeReleaseChecks(statuses: Record<string, ReleaseCheckStatus>, version: string): { pass: number; fail: number; untested: number; total: number } {
  let pass = 0;
  let fail = 0;
  for (const item of RELEASE_CHECK_ITEMS) {
    const status = releaseStatusFor(statuses, version, item.id);
    if (status === 'pass') pass += 1;
    else if (status === 'fail') fail += 1;
  }
  return { pass, fail, untested: RELEASE_CHECK_ITEMS.length - pass - fail, total: RELEASE_CHECK_ITEMS.length };
}

/** Plain text for copying out of the app. It never edits release evidence and never opens the stable gate. */
export function buildReleaseCheckReport(version: string, statuses: Record<string, ReleaseCheckStatus>, now = Date.now()): string {
  const label = normalizeReleaseVersion(version);
  const counts = summarizeReleaseChecks(statuses, label);
  const lines = [
    `Atlantis release check ${label}`,
    `Generated: ${new Date(now).toISOString()}`,
    `Result: ${counts.pass} passed, ${counts.fail} failed, ${counts.untested} not run`,
  ];
  for (const platform of RELEASE_PLATFORM_ORDER) {
    lines.push('', RELEASE_PLATFORM_LABEL[platform]);
    for (const item of RELEASE_CHECK_ITEMS.filter((entry) => entry.platform === platform)) {
      lines.push(`- [${RELEASE_STATUS_LABEL[releaseStatusFor(statuses, label, item.id)].toUpperCase()}] ${item.title}: ${item.steps}`);
    }
  }
  lines.push('', 'Only mark Pass for a result you saw on real hardware. This report is a checklist summary; it does not change docs/release-evidence or open the stable gate.');
  return lines.join('\n');
}
