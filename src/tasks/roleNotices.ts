/**
 * Notices for a task queue: each task that waits for a decision, and each task that stopped for good, becomes one plain
 * line the person can read in a notification or on the task screen. Pure: the caller decides how to show or send them.
 */
import type { TaskQueue } from './taskQueue';

export interface RoleNotice { id: string; kind: 'decision' | 'stopped'; text: string }

/** One notice per task that needs the person, in queue order. Done and running tasks produce none. */
export function roleNotices(queue: TaskQueue): RoleNotice[] {
  const out: RoleNotice[] = [];
  for (const t of queue.tasks) {
    if (t.status === 'waiting' && t.question !== undefined) {
      out.push({ id: t.id, kind: 'decision', text: `Needs your answer: ${t.question}` });
    } else if (t.status === 'failed') {
      out.push({ id: t.id, kind: 'stopped', text: `Stopped after ${t.attempts} ${t.attempts === 1 ? 'try' : 'tries'}: ${t.error ?? 'unknown error'}` });
    }
  }
  return out;
}
