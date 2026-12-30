/**
 * Shared shapes for the Work center (audit H07): every queued, running, blocked, waiting, failed and finished
 * task from chat, goal, long run, teams, roles, coding and scheduled work in one list. Pure types.
 */
import type { CompletionContract } from './completion';
import type { ProgressReport } from './progress';

/** The one durable status a task shows in the Work center. */
export type WorkStatus = 'queued' | 'running' | 'waiting_approval' | 'paused' | 'blocked' | 'failed' | 'done' | 'stopped';

/** Where the task comes from. */
export type WorkSource = 'execution' | 'team' | 'role' | 'task';

/** Controls the Work center can offer for a task. */
export type WorkActionKind = 'pause' | 'resume' | 'stop' | 'retry';

export interface WorkAction {
  kind: WorkActionKind;
  label: string;
}

/** One task in the Work center, built from the durable ledger or a read-only adapter around an existing store. */
export interface WorkItem {
  id: string;
  source: WorkSource;
  title: string;
  status: WorkStatus;
  statusLabel: string;
  /** The agent or role the work belongs to, in plain words. */
  owner?: string;
  ownerAgentId?: string;
  /** Set for a chat turn's job: the chat it belongs to, so the item can open that chat. */
  chatId?: string;
  detail?: string;
  updatedAt: number;
  /** Checkpoint version, step or saved point, in plain words. */
  checkpoint?: string;
  /** True when the app closed while this work was running (or it stalled with no progress). */
  interrupted?: boolean;
  stalled?: boolean;
  progress: ProgressReport;
  completion: CompletionContract;
  actions: WorkAction[];
  artifact?: string;
  evidence: string[];
  /** Short lines for the tool steps kept in the ledger, so folded chat work stays readable here. */
  toolSteps?: string[];
  error?: string;
}

export const WORK_STATUS_LABEL: Record<WorkStatus, string> = {
  queued: 'Waiting',
  running: 'Running',
  waiting_approval: 'Waiting for your approval',
  paused: 'Paused',
  blocked: 'Blocked',
  failed: 'Failed',
  done: 'Done',
  stopped: 'Stopped',
};

export const WORK_SOURCE_LABEL: Record<WorkSource, string> = {
  execution: 'Agent job',
  team: 'Team',
  role: 'Role worker',
  task: 'Device task',
};

/** The Work center tabs, in the order the audit asks for: active first, then problems, then finished. */
export type WorkFilter = 'all' | 'active' | 'waiting_approval' | 'blocked' | 'failed' | 'done';
