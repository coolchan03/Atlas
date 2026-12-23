/**
 * Shelly states (audit H05 and the product blueprint addendum): one map from an agent status to a plain text label,
 * a theme tone, a picture pose and whether she is shown in working attire. Text always carries the status; the
 * picture only supports it. Working attire is used only while she is actually working, never for idle, error,
 * approval, offline, paused or done.
 *
 * The 18-state table is the single source. The shorter 10-status table and the phase words are derived from it,
 * so the two can never disagree.
 */
import type { ShellyVariant } from '../characters/shellyVariants';
import type { StatusTone } from './system';

/** The 18 Shelly states of the blueprint addendum. */
export type ShellyStateId =
  | 'idle'
  | 'thinking'
  | 'reading'
  | 'writing'
  | 'working'
  | 'planning'
  | 'approval'
  | 'paused'
  | 'offline'
  | 'warning'
  | 'error'
  | 'done'
  | 'searching'
  | 'coding'
  | 'voice'
  | 'learning'
  | 'settings'
  | 'syncing';

export const SHELLY_STATE_IDS: ShellyStateId[] = [
  'idle',
  'thinking',
  'reading',
  'writing',
  'working',
  'planning',
  'approval',
  'paused',
  'offline',
  'warning',
  'error',
  'done',
  'searching',
  'coding',
  'voice',
  'learning',
  'settings',
  'syncing',
];

export interface ShellyStateMeta {
  id: ShellyStateId;
  label: string;
  hint: string;
  tone: StatusTone;
  variant: ShellyVariant;
  /** True only for active working states, when working attire is right. */
  workingAttire: boolean;
}

export const SHELLY_STATE_META: Record<ShellyStateId, ShellyStateMeta> = {
  idle: { id: 'idle', label: 'Ready', hint: 'Nothing is running. Send a message to start.', tone: 'neutral', variant: 'mascot', workingAttire: false },
  thinking: { id: 'thinking', label: 'Thinking', hint: 'Working out the next step.', tone: 'info', variant: 'planning', workingAttire: true },
  reading: { id: 'reading', label: 'Reading', hint: 'Reading a page, document or file.', tone: 'info', variant: 'research', workingAttire: true },
  writing: { id: 'writing', label: 'Writing', hint: 'Writing a reply or a document.', tone: 'info', variant: 'writing', workingAttire: true },
  working: { id: 'working', label: 'Working', hint: 'Using a tool or running a task.', tone: 'info', variant: 'desk', workingAttire: true },
  planning: { id: 'planning', label: 'Planning', hint: 'Breaking the task into steps and checking the approach.', tone: 'info', variant: 'planning', workingAttire: true },
  approval: { id: 'approval', label: 'Waiting for your approval', hint: 'Atlantis asked before doing something. Say yes or no in the prompt.', tone: 'warning', variant: 'warning', workingAttire: false },
  paused: { id: 'paused', label: 'Paused', hint: 'The task is stopped for now. Resume it when you are ready.', tone: 'warning', variant: 'sleeping', workingAttire: false },
  offline: { id: 'offline', label: 'Offline', hint: 'No internet connection. On-device features still work.', tone: 'neutral', variant: 'sleeping', workingAttire: false },
  warning: { id: 'warning', label: 'Warning', hint: 'Check the message before you continue.', tone: 'warning', variant: 'urgent', workingAttire: false },
  error: { id: 'error', label: 'Failed', hint: 'Something failed. Read the message and try again.', tone: 'error', variant: 'alert', workingAttire: false },
  done: { id: 'done', label: 'Done', hint: 'The task finished.', tone: 'success', variant: 'celebrate', workingAttire: false },
  searching: { id: 'searching', label: 'Searching the web', hint: 'Finding pages and sources for the question.', tone: 'info', variant: 'research', workingAttire: true },
  coding: { id: 'coding', label: 'Coding', hint: 'Reading, writing or testing code.', tone: 'info', variant: 'coding', workingAttire: true },
  voice: { id: 'voice', label: 'Voice mode', hint: 'Listening or speaking in a voice session.', tone: 'info', variant: 'joyful', workingAttire: false },
  learning: { id: 'learning', label: 'Learning', hint: 'Teaching, explaining or studying a topic.', tone: 'info', variant: 'learning', workingAttire: false },
  settings: { id: 'settings', label: 'Organizing', hint: 'Changing settings or sorting the workspace.', tone: 'neutral', variant: 'settings', workingAttire: false },
  syncing: { id: 'syncing', label: 'Syncing', hint: 'Uploading, downloading or syncing files.', tone: 'info', variant: 'review', workingAttire: false },
};

/** Maps live phase words to one of the 18 Shelly states. */
export function shellyStateFromPhase(phase: string | null | undefined): ShellyStateId {
  const text = (phase ?? '').toLowerCase();
  if (!text) return 'idle';
  if (/paus/.test(text)) return 'paused';
  if (/approv|permission|waiting for you|confirm/.test(text)) return 'approval';
  if (/offline|disconnected/.test(text)) return 'offline';
  if (/warn|attention/.test(text)) return 'warning';
  if (/fail|error|stuck/.test(text)) return 'error';
  if (/done|complete|finish|success/.test(text)) return 'done';
  if (/sync|upload|download|transfer/.test(text)) return 'syncing';
  if (/voice|call|speak|listen|microphone/.test(text)) return 'voice';
  if (/teach|explain|learn|study/.test(text)) return 'learning';
  if (/setting|organi[sz]|tidy/.test(text)) return 'settings';
  if (/cod|program|debug|test|refactor/.test(text)) return 'coding';
  if (/search|research|browse|web|look up/.test(text)) return 'searching';
  if (/read|fetch|open|document|file/.test(text)) return 'reading';
  if (/writ|draft|edit|compose/.test(text)) return 'writing';
  if (/plan|analy|break down/.test(text)) return 'planning';
  if (/think|reason|reflect/.test(text)) return 'thinking';
  return 'working';
}

export type AgentStatus = 'idle' | 'thinking' | 'reading' | 'writing' | 'working' | 'error' | 'approval' | 'offline' | 'paused' | 'done';

export interface AgentStatusMeta {
  status: AgentStatus;
  /** Plain status text shown beside (or instead of) any picture. */
  label: string;
  /** One sentence that says what the person can expect or do. */
  hint: string;
  tone: StatusTone;
  /** Shelly picture that fits the state. */
  variant: ShellyVariant;
  /** True only for active working states, when working attire is right. */
  workingAttire: boolean;
}

export const AGENT_STATUS_ORDER: AgentStatus[] = ['idle', 'thinking', 'reading', 'writing', 'working', 'approval', 'paused', 'offline', 'error', 'done'];

/** One Shelly state for each of the 10 shorter statuses. */
const AGENT_STATUS_SOURCE: Record<AgentStatus, ShellyStateId> = {
  idle: 'idle',
  thinking: 'thinking',
  reading: 'reading',
  writing: 'writing',
  working: 'working',
  error: 'error',
  approval: 'approval',
  offline: 'offline',
  paused: 'paused',
  done: 'done',
};

/** Derived from SHELLY_STATE_META so labels, tones, poses and working attire always match the 18-state table. */
export const AGENT_STATUS_META: Record<AgentStatus, AgentStatusMeta> = Object.fromEntries(
  AGENT_STATUS_ORDER.map((status) => {
    const meta = SHELLY_STATE_META[AGENT_STATUS_SOURCE[status]];
    return [status, {
      status,
      label: meta.label,
      hint: meta.hint,
      tone: meta.tone,
      variant: meta.variant,
      workingAttire: meta.workingAttire,
    }];
  }),
) as Record<AgentStatus, AgentStatusMeta>;

/** How each of the 18 states folds into the 10 shorter statuses. */
const AGENT_STATUS_BY_SHELLY_STATE: Record<ShellyStateId, AgentStatus> = {
  idle: 'idle',
  thinking: 'thinking',
  planning: 'thinking',
  voice: 'thinking',
  reading: 'reading',
  searching: 'reading',
  learning: 'reading',
  writing: 'writing',
  working: 'working',
  coding: 'working',
  syncing: 'working',
  settings: 'working',
  approval: 'approval',
  warning: 'approval',
  paused: 'paused',
  offline: 'offline',
  error: 'error',
  done: 'done',
};

/** A short, always-present text label for a status. */
export const statusLabel = (status: AgentStatus): string => AGENT_STATUS_META[status].label;

/** True when Shelly may wear working attire in this state. */
export const usesWorkingAttire = (status: AgentStatus): boolean => AGENT_STATUS_META[status].workingAttire;

/** Maps the common progress words used by live runs to a Shelly status. Derived from the 18-state mapper. */
export function statusFromPhase(phase: string | null | undefined): AgentStatus {
  return AGENT_STATUS_BY_SHELLY_STATE[shellyStateFromPhase(phase)];
}
