import type { Repeat } from './due';
import type { RunCondition } from './conditions';
import type { LegacyOvernightPlan, PlanItem } from '../overnight/plan';

export type TaskKind = 'prompt' | 'briefing' | 'overnight' | 'routine' | 'watch' | 'github' | 'coding' | 'youtube' | 'earnings' | 'news' | 'leads';

/** The steps of an overnight plan to run at the scheduled time, in order. Tasks saved before ordering hold the old shape, which still runs. */
export type OvernightPlanChoice = PlanItem[] | LegacyOvernightPlan;

export interface ScheduledTask {
  id: string;
  name: string;
  kind: TaskKind;
  /** What the AI is asked (a prompt task). Starting with /skill-name uses that skill. */
  prompt: string;
  /** A web page read (text only, nothing pressed) before the AI is asked. */
  url?: string;
  repeat: Repeat;
  hour: number;
  minute: number;
  weekday?: number;
  onceAt?: number;
  enabled: boolean;
  /** Defer a due task until the chosen device-power condition is satisfied. */
  condition?: RunCondition;
  /** Wait for a new successful occurrence of this prerequisite, in addition to the normal schedule. */
  afterTaskId?: string;
  /** Last prerequisite occurrence consumed by a successful run. */
  lastDependencyRunAt?: number;
  /** A routine runs these steps in order, each one given the answer before it. */
  steps?: string[];
  /** A watch only reports a change that mentions one of these words or phrases (comma separated). */
  onlyIf?: string;
  /** The changes a watch has reported, newest first. */
  history?: Array<{ at: number; chatId: string; line: string }>;
  /** A watch keeps the page text it saw last, to tell whether it changed. A GitHub watch keeps its last snapshot here too (digest/githubWatch.ts). */
  lastText?: string;
  /** A briefing task also makes the briefing as one audio file, so it is ready to play or share. */
  saveAudio?: boolean;
  /** An overnight task runs these steps (see overnight/scheduled.ts). */
  plan?: OvernightPlanChoice;
  /** A daily lead check: the kind of lead, optional Craigslist area and the project it belongs to. */
  lead?: { kind: 'clients' | 'jobs'; area?: string; projectId?: string };
  createdAt: number;
  /** The time it last finished for (a scheduled time, not "now"), so it runs once per scheduled time. */
  lastRunAt?: number;
  /** The last attempt, so a failed run is tried again later, not in a loop. */
  lastTriedAt?: number;
  lastError?: string;
  /** The chat holding the last result, and whether the person has opened it. */
  lastChatId?: string;
  resultSeen?: boolean;
}

