import type { ScheduledTask } from './store';

/** Refuse missing predecessors and cycles, including chains imported from older backups. */
export function dependencyChoice(id: string | undefined, predecessor: string, tasks: ScheduledTask[]): boolean {
  const visited = new Set(id ? [id] : []);
  let next: string | undefined = predecessor;
  while (next !== undefined) {
    if (!next || visited.has(next)) return false;
    visited.add(next);
    const task = tasks.find(t => t.id === next);
    if (!task) return false;
    next = task.afterTaskId;
  }
  return true;
}

/** A predecessor's last successful occurrence is a one-use admission token, not its answer text. */
export function dependencyBlock(task: ScheduledTask, tasks: ScheduledTask[]): string | undefined {
  if (task.afterTaskId === undefined) return undefined;
  if (!dependencyChoice(task.id, task.afterTaskId, tasks)) return 'Task dependency is invalid. Edit this task.';
  const parent = tasks.find(t => t.id === task.afterTaskId);
  const latest = parent?.lastRunAt;
  const consumed = task.lastDependencyRunAt ?? 0;
  if (typeof latest !== 'number' || !Number.isFinite(latest) || !Number.isFinite(consumed) || latest <= consumed) {
    return 'Waiting for a new successful prerequisite run.';
  }
  return undefined;
}
