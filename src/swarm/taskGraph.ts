/** Pure task graph validation and wave planning. Keeps orchestration deterministic. */
import { SwarmGraphError } from './errors';
import type { SwarmTask } from './types';

export interface SwarmWaves {
  waves: string[][];
  order: string[];
}

function taskShapeProblem(tasks: readonly SwarmTask[]): string | null {
  if (!Array.isArray(tasks) || tasks.length === 0) return 'Add at least one task.';
  const ids = new Set<string>();
  for (const task of tasks) {
    if (!task || typeof task.id !== 'string' || !task.id.trim()) return 'Every task needs a non-empty id.';
    if (ids.has(task.id)) return `Task id "${task.id}" is used more than once.`;
    ids.add(task.id);
  }
  for (const task of tasks) {
    const deps = task.dependsOn ?? [];
    if (!Array.isArray(deps)) return `Task "${task.id}" has an invalid dependency list.`;
    for (const dep of deps) {
      if (dep === task.id) return `Task "${task.id}" cannot depend on itself.`;
      if (!ids.has(dep)) return `Task "${task.id}" depends on unknown task "${dep}".`;
    }
  }
  return null;
}

/** Returns the ids left with a dependency after Kahn's algorithm, or an empty list when acyclic. */
function cycleIds(tasks: readonly SwarmTask[]): string[] {
  const indegree = new Map<string, number>();
  const children = new Map<string, string[]>();
  for (const task of tasks) {
    indegree.set(task.id, new Set<string>(task.dependsOn ?? []).size);
    children.set(task.id, []);
  }
  for (const task of tasks) {
    for (const dep of new Set<string>(task.dependsOn ?? [])) children.get(dep)?.push(task.id);
  }
  const ready = tasks.filter((task) => (indegree.get(task.id) ?? 0) === 0).map((task) => task.id);
  let visited = 0;
  while (ready.length > 0) {
    const id = ready.shift() as string;
    visited += 1;
    for (const child of children.get(id) ?? []) {
      const next = (indegree.get(child) ?? 0) - 1;
      indegree.set(child, next);
      if (next === 0) ready.push(child);
    }
  }
  if (visited === tasks.length) return [];
  return tasks.filter((task) => (indegree.get(task.id) ?? 0) > 0).map((task) => task.id);
}

/** Checks ids, dependencies and cycles. Returns a readable error message or null. */
export function taskGraphProblem(tasks: readonly SwarmTask[]): string | null {
  const shape = taskShapeProblem(tasks);
  if (shape) return shape;
  const cycle = cycleIds(tasks);
  return cycle.length > 0 ? `Task graph has a cycle: ${cycle.join(', ')}.` : null;
}

export function validateTaskGraph(tasks: readonly SwarmTask[]): void {
  const problem = taskGraphProblem(tasks);
  if (problem) throw new SwarmGraphError(problem);
}

/** Groups tasks into waves. In each wave every dependency is in an earlier wave. */
export function buildTaskWaves(tasks: readonly SwarmTask[]): SwarmWaves {
  validateTaskGraph(tasks);
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const depth = new Map<string, number>();
  const depthOf = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const task = byId.get(id);
    const value = task && task.dependsOn?.length ? 1 + Math.max(...task.dependsOn.map(depthOf)) : 0;
    depth.set(id, value);
    return value;
  };
  const waves: string[][] = [];
  for (const task of tasks) {
    const level = depthOf(task.id);
    if (!waves[level]) waves[level] = [];
    waves[level].push(task.id);
  }
  return { waves, order: waves.flat() };
}
