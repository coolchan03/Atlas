/**
 * What a light role may do when it is driven from a phone (Android remote control). A light role is one the phone watches and steers;
 * it never runs the heavy work itself. The table is the single source of truth: anything not listed is refused. Pure, so the rule
 * is tested without a device and both the phone UI and the role host can ask the same question.
 */

export type LightRoleAction =
  | 'viewStatus'
  | 'viewOutput'
  | 'pause'
  | 'resume'
  | 'stop'
  | 'answerQuestion'
  | 'approveToolCall'
  | 'startRole'
  | 'editRoleSettings'
  | 'readSecrets'
  | 'runTools'
  | 'writeFiles';

/** Actions a light role may take from a phone. Starting roles, changing settings, secrets, tools and file writes stay on the host. */
const PHONE_ALLOWED: ReadonlySet<LightRoleAction> = new Set<LightRoleAction>([
  'viewStatus',
  'viewOutput',
  'pause',
  'resume',
  'stop',
  'answerQuestion',
  'approveToolCall',
]);

export type LightRoleDecision = { allowed: true } | { allowed: false; reason: string };

export function canLightRoleDoFromPhone(action: LightRoleAction): LightRoleDecision {
  if (PHONE_ALLOWED.has(action)) return { allowed: true };
  return { allowed: false, reason: `${action} runs on the host, not from a phone` };
}

/** The actions a phone may take, in a fixed order, for building its control list. */
export function phoneActions(): LightRoleAction[] {
  return (['viewStatus', 'viewOutput', 'pause', 'resume', 'stop', 'answerQuestion', 'approveToolCall'] as LightRoleAction[])
    .filter((a) => PHONE_ALLOWED.has(a));
}
