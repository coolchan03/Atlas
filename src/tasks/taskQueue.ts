/**
 * A task queue: tasks run one at a time, in order. Each task has an attempt limit, so a task that keeps failing stops
 * as failed and the queue moves on to the next one. A task that needs a person's decision waits (see `handoff.ts`)
 * and does not block the tasks below it.
 *
 * Pure: the runner takes the work as a function and returns plain data, so the order, the limits and the waiting are
 * tested without a device. The work itself is done by the caller, which reports one of three outcomes.
 */

export type QueueStatus = 'pending' | 'running' | 'waiting' | 'done' | 'failed';

export interface QueueTask {
  id: string;
  status: QueueStatus;
  attempts: number;
  maxAttempts: number;
  error?: string;
  /** Set while the task waits for a person's decision. */
  question?: string;
  /** Set once the person has answered, so the next run can use it. */
  answer?: string;
}

export interface TaskQueue { tasks: QueueTask[] }

export type TaskOutcome =
  | { kind: 'done' }
  | { kind: 'failed'; error: string }
  | { kind: 'ask'; question: string };

export const DEFAULT_MAX_ATTEMPTS = 3;

export function createQueue(tasks: { id: string; maxAttempts?: number }[]): TaskQueue {
  return {
    tasks: tasks.map((t) => ({
      id: t.id,
      status: 'pending' as QueueStatus,
      attempts: 0,
      maxAttempts: Math.max(1, t.maxAttempts ?? DEFAULT_MAX_ATTEMPTS),
    })),
  };
}

/** The first task still to run, in queue order, or null when nothing is pending. */
export function nextPendingTask(queue: TaskQueue): QueueTask | null {
  return queue.tasks.find((t) => t.status === 'pending') ?? null;
}

const replaceTask = (queue: TaskQueue, id: string, patch: (t: QueueTask) => QueueTask): TaskQueue => ({
  tasks: queue.tasks.map((t) => (t.id === id ? patch(t) : t)),
});

/** Applies one outcome to a task that has just run. A failure goes back to pending until the attempt limit is reached. */
function applyOutcome(queue: TaskQueue, id: string, outcome: TaskOutcome): TaskQueue {
  return replaceTask(queue, id, (t) => {
    switch (outcome.kind) {
      case 'done':
        return { ...t, status: 'done', error: undefined };
      case 'ask':
        return { ...t, status: 'waiting', question: outcome.question };
      case 'failed': {
        const exhausted = t.attempts >= t.maxAttempts;
        return { ...t, status: exhausted ? 'failed' : 'pending', error: outcome.error };
      }
    }
  });
}

/**
 * Runs pending tasks in order until none is pending. Waiting and finished tasks are left alone. The work gets the task
 * as it stands (its attempt count and any answer), and returns an outcome.
 */
export async function runQueue(
  queue: TaskQueue,
  work: (task: QueueTask) => Promise<TaskOutcome>,
): Promise<TaskQueue> {
  let current = queue;
  for (let next = nextPendingTask(current); next; next = nextPendingTask(current)) {
    const started = replaceTask(current, next.id, (t) => ({ ...t, status: 'running', attempts: t.attempts + 1 }));
    const runningTask = started.tasks.find((t) => t.id === next.id) as QueueTask;
    const outcome = await work(runningTask);
    current = applyOutcome(started, next.id, outcome);
  }
  return current;
}
