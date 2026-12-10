/**
 * Month-end checklist: an ordered list of steps. Automatic steps run in order and the run stops at every human check,
 * where the person must approve before the next step can start. Pure: the caller performs the automatic work and
 * then calls `completeStep`. Nothing is posted or filed here.
 */

export type StepKind = 'auto' | 'human';

export interface ChecklistStep { id: string; title: string; kind: StepKind }

export const MONTH_END_STEPS: readonly ChecklistStep[] = [
  { id: 'import', title: 'Import the month\'s bank statement', kind: 'auto' },
  { id: 'categorise', title: 'Categorise transactions', kind: 'auto' },
  { id: 'review-unsure', title: 'Review the transactions marked unsure', kind: 'human' },
  { id: 'reconcile', title: 'Reconcile against the statement balance', kind: 'auto' },
  { id: 'review-diff', title: 'Confirm any reconciliation difference', kind: 'human' },
  { id: 'receipts', title: 'Attach receipts to expense lines', kind: 'auto' },
  { id: 'accruals', title: 'Check unpaid invoices and bills', kind: 'human' },
  { id: 'summary', title: 'Build the month summary', kind: 'auto' },
  { id: 'close', title: 'Approve and lock the month', kind: 'human' },
];

export interface ChecklistState {
  completed: string[];
}

export type ChecklistStatus =
  | { kind: 'run'; step: ChecklistStep }
  | { kind: 'waiting'; step: ChecklistStep }
  | { kind: 'done' };

/** The first step not yet completed, and whether the run must stop there for a human. */
export function currentStatus(steps: readonly ChecklistStep[], state: ChecklistState): ChecklistStatus {
  const step = steps.find((s) => !state.completed.includes(s.id));
  if (!step) return { kind: 'done' };
  return step.kind === 'human' ? { kind: 'waiting', step } : { kind: 'run', step };
}

/**
 * Marks a step complete. Only the current step may be completed, so steps cannot be skipped. A human step needs
 * `approvedBy` to be set; without it the call is refused.
 */
export function completeStep(
  steps: readonly ChecklistStep[],
  state: ChecklistState,
  intent: { stepId: string; approvedBy?: string },
): ChecklistState {
  const status = currentStatus(steps, state);
  if (status.kind === 'done') throw new Error('The month-end checklist is already finished.');
  if (status.step.id !== intent.stepId) throw new Error(`Finish "${status.step.title}" first.`);
  if (status.step.kind === 'human' && !intent.approvedBy?.trim()) {
    throw new Error(`"${status.step.title}" needs a person to approve it.`);
  }
  return { completed: [...state.completed, intent.stepId] };
}

/** Automatic steps that can run now, before the next human check. */
export function autoStepsBeforeNextCheck(steps: readonly ChecklistStep[], state: ChecklistState): ChecklistStep[] {
  const pending = steps.filter((s) => !state.completed.includes(s.id));
  const out: ChecklistStep[] = [];
  for (const s of pending) {
    if (s.kind === 'human') break;
    out.push(s);
  }
  return out;
}
