/**
 * Plans: an ordered list of steps the phone runs for you, each with its own start rule, and stop rules for the whole plan.
 * Pure: no native calls and no store here, so the rules are tested on their own. The runner calls `dueStep` and performs the step.
 *
 * What a step can do:
 *  - ask the AI something (prompt), keeping the answer as a chat
 *  - open a link in the browser (https or http)
 *  - start a phone action: call or text a number, write an email, show a place on the map, or open an app by its package name
 *  - wait (a pause before the next step)
 * What no step can do: change system settings, change device admin or accessibility, install or uninstall apps, or send data
 * anywhere other than the link or action the person wrote. `checkPhoneAction` enforces that.
 */

export type PhoneAction =
  | { kind: 'open_url'; url: string }
  | { kind: 'call'; number: string }
  | { kind: 'text'; number: string; body?: string }
  | { kind: 'email'; to: string; subject?: string; body?: string }
  | { kind: 'map'; query: string }
  | { kind: 'open_app'; packageName: string };

export type StepAction =
  | { kind: 'prompt'; prompt: string }
  | { kind: 'wait' }
  | { kind: 'phone'; action: PhoneAction };

/** When a step may start. `after_previous` waits for the step above it to finish. */
export type StepStart =
  | { kind: 'time'; hour: number; minute: number }
  | { kind: 'after_previous' }
  | { kind: 'event'; event: PhoneEvent };

/** Activity the phone reports. A step with an event start waits until the event happens. */
export type PhoneEvent = 'charging' | 'wifi' | 'app_open';

export interface PlanStep {
  id: string;
  title: string;
  action: StepAction;
  start: StepStart;
  /** Seconds to pause after this step, before the next one may start (a `wait` step uses this as its whole length). */
  pauseSeconds?: number;
}

/** When the whole plan stops, whichever comes first. */
export type StopRule =
  | { kind: 'until'; hour: number; minute: number }
  | { kind: 'after_steps'; count: number }
  | { kind: 'battery_below'; percent: number };

export interface Plan {
  id: string;
  name: string;
  steps: PlanStep[];
  stop: StopRule[];
  enabled: boolean;
}

export interface PlanProgress {
  /** Step ids finished today (or in this run), in the order they finished. The runner clears it each day. */
  done: string[];
}

export interface PhoneState {
  now: number;
  batteryPercent: number;
  events: ReadonlySet<PhoneEvent>;
}

// --- Phone-action gate ---------------------------------------------------------------------------------------------------------

/** Package names of the system's own settings and device-management apps. Launching these would change system settings. */
const SYSTEM_PACKAGES = [
  'com.android.settings', 'com.android.systemui', 'com.android.packageinstaller', 'com.google.android.packageinstaller',
  'com.android.vending', 'com.android.devicepolicy', 'com.android.managedprovisioning',
];

export type GateResult = { ok: true } | { ok: false; reason: string };

/** Whether a phone action may run. Links are allowed only over http or https, and nothing may open a settings screen. */
export function checkPhoneAction(action: PhoneAction): GateResult {
  switch (action.kind) {
    case 'open_url': {
      if (!/^https?:\/\//i.test(action.url)) return { ok: false, reason: 'Only web links (http or https) can be opened from a plan.' };
      if (/^https?:\/\/[^/]*android\.settings/i.test(action.url)) return { ok: false, reason: 'Settings screens cannot be opened from a plan.' };
      return { ok: true };
    }
    case 'open_app': {
      const pkg = action.packageName.trim().toLowerCase();
      if (!/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/.test(pkg)) return { ok: false, reason: 'That is not a valid app package name.' };
      if (SYSTEM_PACKAGES.some(p => pkg === p || pkg.startsWith(`${p}.`))) return { ok: false, reason: 'System apps such as Settings cannot be opened from a plan.' };
      return { ok: true };
    }
    case 'call':
    case 'text': {
      if (!/^\+?[0-9 ()-]{3,20}$/.test(action.number)) return { ok: false, reason: 'That is not a phone number.' };
      return { ok: true };
    }
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(action.to) ? { ok: true } : { ok: false, reason: 'That is not an email address.' };
    case 'map':
      return action.query.trim() ? { ok: true } : { ok: false, reason: 'A map needs a place or an address.' };
    default:
      return { ok: false, reason: 'Unknown action.' };
  }
}

/** The step's action passes the gate (prompts and pauses always do). */
export function checkStep(step: PlanStep): GateResult {
  return step.action.kind === 'phone' ? checkPhoneAction(step.action.action) : { ok: true };
}

// --- Due rules -----------------------------------------------------------------------------------------------------------------

const minutesOfDay = (d: Date): number => d.getHours() * 60 + d.getMinutes();

/** Whether the plan's stop rules say it has ended. */
export function planStopped(plan: Plan, progress: PlanProgress, phone: PhoneState): boolean {
  const day = new Date(phone.now);
  return plan.stop.some(rule => {
    switch (rule.kind) {
      case 'until': return minutesOfDay(day) >= rule.hour * 60 + rule.minute;
      case 'after_steps': return progress.done.length >= rule.count;
      case 'battery_below': return phone.batteryPercent < rule.percent;
    }
  });
}

/** Whether one step's start rule is met now. `previousDone` is whether the step above it has finished. */
export function startReady(step: PlanStep, previousDone: boolean, phone: PhoneState): boolean {
  switch (step.start.kind) {
    case 'after_previous': return previousDone;
    case 'event': return previousDone && phone.events.has(step.start.event);
    case 'time': {
      const at = new Date(phone.now);
      at.setHours(step.start.hour, step.start.minute, 0, 0);
      return previousDone && phone.now >= at.getTime();
    }
  }
}

/**
 * The step to run now, or null. Steps run in the order they are listed: a step waits for every step above it, so the plan's
 * order is the order the person set. A plan that has stopped runs nothing.
 */
export function dueStep(plan: Plan, progress: PlanProgress, phone: PhoneState): PlanStep | null {
  if (!plan.enabled || planStopped(plan, progress, phone)) return null;
  for (let i = 0; i < plan.steps.length; i++) {
    const step = plan.steps[i];
    if (progress.done.includes(step.id)) continue;
    const previousDone = i === 0 || progress.done.includes(plan.steps[i - 1].id);
    if (!checkStep(step).ok) return null; // a refused step stops the plan here: the person must fix it
    return startReady(step, previousDone, phone) ? step : null;
  }
  return null;
}
