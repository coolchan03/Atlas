/** Task Center filters: which tasks each tab shows, and the counts on the tabs. Pure. */
import type { Task } from './taskRegistry';

export type TaskFilter = 'all' | 'active' | 'queued' | 'done' | 'failed';

export const TASK_FILTERS: Array<{ id: TaskFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Running' },
  { id: 'queued', label: 'Waiting' },
  { id: 'done', label: 'Finished' },
  { id: 'failed', label: 'Failed' },
];

const MATCH: Record<TaskFilter, (s: Task['status']) => boolean> = {
  all: () => true,
  active: (s) => s === 'running',
  queued: (s) => s === 'queued',
  done: (s) => s === 'done',
  failed: (s) => s === 'failed' || s === 'interrupted' || s === 'cancelled',
};

export const filterTasks = <T extends Pick<Task, 'status'>>(tasks: T[], f: TaskFilter): T[] => tasks.filter((t) => MATCH[f](t.status));

export function taskCounts(tasks: Array<Pick<Task, 'status'>>): Record<TaskFilter, number> {
  return Object.fromEntries(TASK_FILTERS.map((f) => [f.id, filterTasks(tasks, f.id).length])) as Record<TaskFilter, number>;
}

/** Tasks whose link points into one project, for a project's own task list. */
export const tasksForProject = <T extends { link?: { params?: Record<string, unknown> } }>(tasks: T[], projectId: string): T[] =>
  tasks.filter((t) => t.link?.params?.projectId === projectId);
