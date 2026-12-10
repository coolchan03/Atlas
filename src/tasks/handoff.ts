/**
 * Hand-off: a task that needs a person's decision stores its question and waits. The person's answer puts the task back
 * in line, and the next run receives the answer. Pure, built on the task queue: only a waiting task can be answered.
 */
import type { TaskQueue } from './taskQueue';

/** The questions still waiting for the person, in queue order, so the person can see what the queue needs from them. */
export function waitingQuestions(queue: TaskQueue): { id: string; question: string }[] {
  return queue.tasks
    .filter((t) => t.status === 'waiting' && t.question !== undefined)
    .map((t) => ({ id: t.id, question: t.question as string }));
}

/**
 * Stores the answer and puts a waiting task back to pending. Any other task, or an empty answer, returns the queue unchanged.
 * The attempt count is kept, so answering does not give a task extra tries.
 */
export function answerTask(queue: TaskQueue, id: string, answer: string): TaskQueue {
  const trimmed = answer.trim();
  if (!trimmed) return queue;
  if (!queue.tasks.some((t) => t.id === id && t.status === 'waiting')) return queue;
  return {
    tasks: queue.tasks.map((t) =>
      t.id === id ? { ...t, status: 'pending', answer: trimmed, question: undefined } : t,
    ),
  };
}
