/**
 * One approval for a coding task: the person's yes to the coding_task tool covers the files that task writes, so the
 * per-file write prompt is skipped for that run. The tool gate marks one approval just before the task runs; the coding
 * engine takes it once at the start of the run. A direct run with no tool approval has no mark and still asks per file.
 */
let pending = 0;

/** Marks that one coding_task run was approved, so its file writes need no second question. */
export function approveCodingWrites(): void { pending += 1; }

/** Takes the approval for the run that is starting. True only when a run was approved. */
export function takeCodingWriteApproval(): boolean {
  if (pending < 1) return false;
  pending -= 1;
  return true;
}

/** Drops any unused approval (tests and a cancelled turn). */
export function clearCodingWriteApprovals(): void { pending = 0; }
