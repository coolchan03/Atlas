/** A learning path from a goal: prerequisites, a week-by-week plan and checkpoints. Pure; the goal's content comes from the caller. */
export interface PathWeek { week: number; focus: string; hours: number }
export interface PathCheckpoint { week: number; check: string }
export interface LearningPath {
  goal: string;
  prerequisites: string[];
  weeks: PathWeek[];
  checkpoints: PathCheckpoint[];
}

const STAGES = ['Foundations', 'Core practice', 'Applied work', 'Review and recall'] as const;

/** Spreads the stages over the weeks, with a checkpoint every two weeks and one at the end. */
export function buildLearningPath(goal: string, weeks: number, opts: { hoursPerWeek?: number; prerequisites?: string[] } = {}): LearningPath {
  const { hoursPerWeek = 3, prerequisites = [] } = opts;
  if (!goal.trim()) throw new Error('Name the goal first.');
  if (!Number.isInteger(weeks) || weeks < 1) throw new Error('A path needs at least one week.');
  const plan: PathWeek[] = Array.from({ length: weeks }, (_, i) => {
    const stage = STAGES[Math.min(STAGES.length - 1, Math.floor((i * STAGES.length) / weeks))];
    return { week: i + 1, focus: `${stage}: ${goal.trim()}`, hours: hoursPerWeek };
  });
  const checkpoints: PathCheckpoint[] = plan
    .filter((w) => w.week % 2 === 0 || w.week === weeks)
    .map((w) => ({ week: w.week, check: `Week ${w.week}: explain what you learned for "${goal.trim()}" without notes` }));
  return { goal: goal.trim(), prerequisites, weeks: plan, checkpoints };
}
