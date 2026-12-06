import type { LongJob, LongUnit } from './types';

export interface LongRunPlanEdit {
  instruction: string;
  pauseOnPowerPressure?: boolean;
  removeUnitIds?: readonly string[];
  folder?: string;
}
export interface PreparedPlanAddition {
  units: LongUnit[];
  sourceProjectIds: string[];
}
export function assertRunnablePlan(job: Pick<LongJob, 'instruction' | 'units'>): void {
  if (!job.instruction.trim()) throw new Error('Say what to do with the documents.');
  if (!job.units.length) throw new Error('Choose at least one document.');
}
/** All changes are applied together. Never silently rewrite a finished result or reuse its ID. */
export function reviseLongRunPlan(job: LongJob, edit: LongRunPlanEdit, added: PreparedPlanAddition = { units: [], sourceProjectIds: [] }): LongJob {
  if (job.status !== 'paused') throw new Error('Pause the run before editing its plan.');
  const removed = new Set(edit.removeUnitIds ?? []);
  if ([...removed].some(id => !job.units.some(u => u.id === id) || !!job.results[id])) {
    throw new Error('Only pending documents can be removed.');
  }
  const ids = new Set(job.units.map(u => u.id));
  for (const u of added.units) {
    if (ids.has(u.id)) throw new Error('A document ID already belongs to this run.');
    ids.add(u.id);
  }
  const units = [...job.units.filter(u => !removed.has(u.id)), ...added.units].map(u =>
    u.duplicateOf && removed.has(u.duplicateOf) ? { ...u, duplicateOf: undefined } : u);
  const instruction = edit.instruction.trim();
  if (!job.savedDraft) assertRunnablePlan({ instruction, units });
  if (job.savedDraft && !instruction && !units.length) throw new Error('Keep an instruction or at least one document in the saved plan.');
  const taskChanged = job.instruction !== instruction;
  const sourcesChanged = removed.size > 0 || added.units.length > 0;
  const results = taskChanged ? Object.fromEntries(Object.entries(job.results).map(([id, result]) =>
    [id, { ...result, instructionUsed: result.instructionUsed ?? job.instruction }])) : job.results;
  const next: LongJob = {
    ...job, instruction, units, results,
    pauseOnPowerPressure: edit.pauseOnPowerPressure ?? job.pauseOnPowerPressure,
    sourceProjectIds: [...new Set([...(job.sourceProjectIds ?? []), ...added.sourceProjectIds])],
    folder: job.folder ?? edit.folder, updatedAt: Date.now(),
    note: job.savedDraft ? 'Saved draft. Start when ready.' : 'Changes saved. Tap Resume to carry on.',
  };
  if (taskChanged || sourcesChanged) {
    return { ...next, overview: undefined, conflicts: undefined, glossary: undefined, closingPasses: undefined, reportPath: undefined,
      posted: next.posted.filter(key => !['overview', 'conflicts', 'glossary'].includes(key)) };
  }
  return next;
}
