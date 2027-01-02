/**
 * The first-run checklist: five short steps a new phone can do in any order. A step is shown until it is done or
 * the person skips it. Done is read from the app's own state (a model, a project, a skill, a paired phone, a backup),
 * so a step disappears the moment the thing it asks for exists. Nothing here stores progress of its own.
 */

export type FirstRunStepId = 'pickModel' | 'addProject' | 'trySkill' | 'pairDevice' | 'backupLocation';

export interface FirstRunFacts {
  hasModel: boolean;
  hasProject: boolean;
  hasSkill: boolean;
  hasPairedDevice: boolean;
  hasBackup: boolean;
}

export interface FirstRunStep {
  id: FirstRunStepId;
  title: string;
  subtitle: string;
}

export const FIRST_RUN_STEPS: readonly FirstRunStep[] = [
  { id: 'pickModel', title: 'Pick a model', subtitle: 'Download one that fits this phone' },
  { id: 'addProject', title: 'Add a project', subtitle: 'Keep chats and documents together' },
  { id: 'trySkill', title: 'Try a skill', subtitle: 'Add one from the built-in library' },
  { id: 'pairDevice', title: 'Pair a second device', subtitle: 'Sync chats over the local network' },
  { id: 'backupLocation', title: 'Set a backup location', subtitle: 'Save an encrypted backup somewhere safe' },
];

/** Whether the app's own state already has the thing each step asks for. */
export function isFirstRunStepDone(id: FirstRunStepId, facts: FirstRunFacts): boolean {
  switch (id) {
    case 'pickModel': return facts.hasModel;
    case 'addProject': return facts.hasProject;
    case 'trySkill': return facts.hasSkill;
    case 'pairDevice': return facts.hasPairedDevice;
    case 'backupLocation': return facts.hasBackup;
  }
}

/** The steps still to show: not done and not skipped, in their fixed order. */
export function pendingFirstRunSteps(facts: FirstRunFacts, skipped: readonly string[]): FirstRunStep[] {
  return FIRST_RUN_STEPS.filter((step) => !isFirstRunStepDone(step.id, facts) && !skipped.includes(step.id));
}
