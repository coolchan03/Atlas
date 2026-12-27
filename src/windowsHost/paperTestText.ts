/** Plain text helpers for the Windows paper-test panel (audit A06). */
import type { PaperTestRunResult, PaperTestSchedule, PaperTestTaskView } from './paperTestHost';

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const DEFAULT_TASK_NAME = 'Atlantis Paper Test';

export interface PaperDraft {
  taskName: string;
  timezone: string;
  runAtLocal: string;
  enabled: boolean;
  paused: boolean;
}

export function localZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

export function validZone(value: string): boolean {
  const zone = value.trim();
  if (!zone || zone.length > 80) return false;
  try { return Boolean(new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone); } catch { return false; }
}

export function errorText(error: unknown): string {
  const message = (error as { message?: string } | null)?.message ?? error;
  return String(message || 'The Windows host did not answer.').replace(/\s+/g, ' ').slice(0, 300);
}

function formatUtc(iso?: string | null): string {
  if (!iso) return 'unknown time';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().replace('T', ' ').slice(0, 16)} UTC`;
}

export function initialDraft(): PaperDraft {
  return { taskName: DEFAULT_TASK_NAME, timezone: localZone(), runAtLocal: '09:00', enabled: false, paused: false };
}

export function draftFrom(config: { taskName?: string; schedule: PaperTestSchedule }, status: { schedule?: PaperTestSchedule }): PaperDraft {
  const schedule = status.schedule ?? config.schedule;
  return {
    taskName: config.taskName || DEFAULT_TASK_NAME,
    timezone: schedule.timezone,
    runAtLocal: schedule.runAtLocal,
    enabled: schedule.enabled,
    paused: schedule.paused,
  };
}

export function scheduleLine(schedule?: PaperTestSchedule): string {
  if (!schedule) return 'Daily schedule: not reported by the host.';
  const mode = !schedule.enabled ? 'off' : schedule.paused ? 'on but paused' : 'on';
  const parts = [`Daily schedule is ${mode} at ${schedule.runAtLocal} (${schedule.timezone}).`];
  const lastAt = schedule.lastRunAt ? ` at ${formatUtc(schedule.lastRunAt)}` : '';
  parts.push(schedule.lastRunDateKey
    ? `Last finished day: ${schedule.lastRunDateKey}${lastAt}.`
    : 'No scheduled run has finished yet.');
  if (schedule.failures) {
    const retry = schedule.nextRetryAt ? `; next retry ${formatUtc(schedule.nextRetryAt)}` : '';
    const plural = schedule.failures === 1 ? '' : 's';
    parts.push(`Failed ${schedule.failures} time${plural}${retry}.`);
  }
  if (schedule.lastError) parts.push(`Last error: ${schedule.lastError}`);
  return parts.join(' ');
}

export function taskLine(task?: PaperTestTaskView): string {
  if (!task) return 'Task Scheduler: not reported by the host.';
  if (!task.supported) return 'Task Scheduler registration is not supported on this host.';
  if (!task.registered) return task.lastError ? `No Windows task is registered. Last error: ${task.lastError}` : 'No Windows task is registered yet.';
  let line = `Task "${task.taskName ?? 'unknown'}" is registered`;
  if (task.runAt || task.timezone) line += ` for ${task.runAt ?? '?'} (${task.timezone ?? '?'})`;
  line += task.inSync === false ? ', but it is out of sync with the saved schedule; register again to update it.' : '.';
  if (task.lastRegisteredAt) line += ` Registered at ${formatUtc(task.lastRegisteredAt)}.`;
  if (task.lastError) line += ` Last error: ${task.lastError}`;
  return line;
}

export function lastRunText(run: Record<string, unknown> | null): string {
  if (!run) return 'No host run has been recorded yet.';
  const parts: string[] = [];
  for (const key of ['dateKey', 'addedPredictions', 'addedScores', 'action', 'message']) {
    if (run[key] !== undefined) parts.push(`${key}: ${String(run[key])}`);
  }
  return parts.length ? `Last host run: ${parts.join('; ')}.` : `Last host run: ${JSON.stringify(run).slice(0, 240)}.`;
}

export function runResultText(result: PaperTestRunResult): string {
  if (result.ran) {
    const reasons = result.reasons?.length ? ` ${result.reasons.slice(0, 3).join(' ')}` : '';
    return `Host paper run done: ${result.addedPredictions} prediction${result.addedPredictions === 1 ? '' : 's'} and ${result.addedScores} score${result.addedScores === 1 ? '' : 's'} added.${reasons}`;
  }
  return `Host paper run skipped: ${result.plan?.reason || result.plan?.action || 'no run was planned'}.`;
}
