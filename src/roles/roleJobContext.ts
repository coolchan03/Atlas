/**
 * The role step executor runs inside the role's ledger job (audit A01). The runner sets the job id before it
 * calls the step executor and clears it afterwards, so each tool call in the step is recorded in that job.
 * Only one role runs at a time, so one small module value is enough.
 */
let activeRoleJobId: string | undefined;

export function setActiveRoleJobId(id: string | undefined): void {
  activeRoleJobId = id;
}

export function getActiveRoleJobId(): string | undefined {
  return activeRoleJobId;
}
