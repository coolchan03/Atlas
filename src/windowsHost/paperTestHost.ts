/**
 * Typed bridge to the trusted Windows host's paper-test runner (audit A06). The host keeps the frozen experiment,
 * schedule, observations, truths, ledger and Task Scheduler state under its own data folder and validates every
 * request. These wrappers only carry plain JSON over the existing `atlasHost.ext` channel; they add no trust flags.
 */
import { callDesktop, desktopExtrasAvailable } from './host';

export interface PaperTestSchedule {
  enabled: boolean;
  paused: boolean;
  timezone: string;
  runAtLocal: string;
  failures?: number;
  lastRunDateKey?: string;
  lastRunAt?: string;
  nextRetryAt?: string;
  lastError?: string;
}

export interface PaperTestConfigView {
  configured: boolean;
  experiment: Record<string, unknown> | null;
  taskName: string;
  schedule: PaperTestSchedule;
  observationCount: number;
  truthCount: number;
}

export interface PaperTestTaskView {
  supported: boolean;
  registered: boolean;
  taskName: string | null;
  runAt?: string | null;
  timezone?: string | null;
  inSync?: boolean;
  lastRegisteredAt: string | null;
  lastError: string | null;
}

export interface PaperTestStatusView {
  available: boolean;
  configured: boolean;
  experimentId: string | null;
  taskName: string;
  schedule: PaperTestSchedule;
  task: PaperTestTaskView;
  lastRun: Record<string, unknown> | null;
  totals: { predictions: number; scores: number; open: number; runs: number };
  observations: number;
  truths: number;
  runtime?: { nodePath: string; nodeAvailable: boolean; reason?: string };
  warnings: string[];
}

export interface PaperTestSaveInput {
  experiment?: Record<string, unknown>;
  schedule?: Partial<PaperTestSchedule>;
  taskName?: string;
  observations?: Record<string, unknown>[];
  truths?: Record<string, unknown>[];
}

export interface PaperTestScheduleChange {
  mode?: 'on' | 'paused' | 'off';
  timezone?: string;
  runAtLocal?: string;
}

export interface PaperTestRunResult {
  ran: boolean;
  plan: { action: string; reason: string; runDateKey: string; catchUp?: boolean };
  addedPredictions: number;
  addedScores: number;
  reasons: string[];
}

export interface PaperTestRunView {
  result: PaperTestRunResult;
  status: PaperTestStatusView;
}

/** True when the desktop host bridge exists. The host itself reports Task Scheduler support in status(). */
export function paperTestHostAvailable(): boolean {
  return desktopExtrasAvailable();
}

export const paperTestHost = {
  status: (): Promise<PaperTestStatusView> => callDesktop('paper:status', {}),
  getConfig: (): Promise<PaperTestConfigView> => callDesktop('paper:config:get', {}),
  saveConfig: (input: PaperTestSaveInput): Promise<PaperTestConfigView> =>
    callDesktop('paper:config:save', input as unknown as Record<string, unknown>),
  setSchedule: (change: PaperTestScheduleChange): Promise<{ schedule: PaperTestSchedule; status: PaperTestStatusView }> =>
    callDesktop('paper:schedule:set', change as unknown as Record<string, unknown>),
  registerTask: (): Promise<Record<string, unknown>> => callDesktop('paper:task:register', {}),
  unregisterTask: (): Promise<Record<string, unknown>> => callDesktop('paper:task:unregister', {}),
  runNow: (): Promise<PaperTestRunView> => callDesktop('paper:run:now', {}),
};
