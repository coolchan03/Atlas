/**
 * Shelly states (audit H05): one map from an agent status to a plain text label, a theme tone, a picture pose and
 * whether she is shown in working attire. Text always carries the status; the picture only supports it. Working
 * attire is used only while she is actually working, never for idle, error, approval, offline, paused or done.
 */
import type { ShellyVariant } from '../assistant/ShellyArt';
import type { StatusTone } from './system';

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

export const AGENT_STATUS_META: Record<AgentStatus, AgentStatusMeta> = {
  idle: { status: 'idle', label: 'Ready', hint: 'Nothing is running. Send a message to start.', tone: 'neutral', variant: 'mascot', workingAttire: false },
  thinking: { status: 'thinking', label: 'Thinking', hint: 'Working out the next step.', tone: 'info', variant: 'planning', workingAttire: true },
  reading: { status: 'reading', label: 'Reading', hint: 'Reading a page, document or file.', tone: 'info', variant: 'research', workingAttire: true },
  writing: { status: 'writing', label: 'Writing', hint: 'Writing a reply or a document.', tone: 'info', variant: 'writing', workingAttire: true },
  working: { status: 'working', label: 'Working', hint: 'Using a tool or running a task.', tone: 'info', variant: 'coding', workingAttire: true },
  error: { status: 'error', label: 'Needs attention', hint: 'Something failed. Read the message and try again.', tone: 'error', variant: 'alert', workingAttire: false },
  approval: { status: 'approval', label: 'Waiting for your approval', hint: 'Atlantis asked before doing something. Say yes or no in the prompt.', tone: 'warning', variant: 'warning', workingAttire: false },
  offline: { status: 'offline', label: 'Offline', hint: 'No internet connection. On-device features still work.', tone: 'neutral', variant: 'sleeping', workingAttire: false },
  paused: { status: 'paused', label: 'Paused', hint: 'The task is stopped for now. Resume it when you are ready.', tone: 'warning', variant: 'sleeping', workingAttire: false },
  done: { status: 'done', label: 'Done', hint: 'The task finished.', tone: 'success', variant: 'celebrate', workingAttire: false },
};

/** A short, always-present text label for a status. */
export const statusLabel = (status: AgentStatus): string => AGENT_STATUS_META[status].label;

/** True when Shelly may wear working attire in this state. */
export const usesWorkingAttire = (status: AgentStatus): boolean => AGENT_STATUS_META[status].workingAttire;

/** Maps the common progress words used by live runs to a Shelly status. */
export function statusFromPhase(phase: string | null | undefined): AgentStatus {
  const text = (phase ?? '').toLowerCase();
  if (!text) return 'idle';
  if (/paus/.test(text)) return 'paused';
  if (/approv|permission|waiting for you|confirm/.test(text)) return 'approval';
  if (/fail|error|stuck/.test(text)) return 'error';
  if (/offline|disconnected/.test(text)) return 'offline';
  if (/done|complete|finish|success/.test(text)) return 'done';
  if (/read|search|look|browse|fetch/.test(text)) return 'reading';
  if (/writ|draft|edit|document/.test(text)) return 'writing';
  if (/think|plan|reason/.test(text)) return 'thinking';
  return 'working';
}
