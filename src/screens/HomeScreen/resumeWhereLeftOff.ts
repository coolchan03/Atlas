/**
 * "Resume where you left off": picks the unfinished work a person can pick up from Home.
 * Everything here is pure and takes store snapshots from the caller. It never invents an item,
 * never starts work, and never shows the title or text of a private or locked chat.
 */
import type { WorkActionKind, WorkItem, WorkStatus } from '../../workcenter/types';
import { workSourceLabel } from '../../workcenter/aggregate';
import type { GenerationCheckpoint } from '../../services/generationCheckpoint';
import type { ApplicationPacket } from '../../jobs/assistant/applicationPacket';
import type { DownloadEntry } from '../../utils/downloadStatus';

export const RESUME_CARD_LIMIT = 3;

export type ResumeItemKind = 'work' | 'chat' | 'send' | 'download' | 'job' | 'overnight' | 'schedule';
export type ResumeActionLabel = 'Resume' | 'Retry' | 'Continue' | 'Open';

export interface ResumeWorkAction {
  item: WorkItem;
  kind: WorkActionKind;
}

export interface ResumeOpenTarget {
  screen: string;
  params?: Record<string, unknown>;
}

export interface ResumeItem {
  id: string;
  kind: ResumeItemKind;
  icon: string;
  title: string;
  meta: string;
  actionLabel: ResumeActionLabel;
  /** Lower comes first. */
  priority: number;
  updatedAt: number;
  tone?: 'error';
  /** Tapping the action runs this existing Work center control (Resume or Retry). */
  work?: ResumeWorkAction;
  /** Tapping the action opens the owning screen (no automatic work is started). */
  open?: ResumeOpenTarget;
}

export interface ResumeConversation {
  id: string;
  title?: string;
  projectId?: string | null;
  isPrivate?: boolean;
  pinVerifier?: string | null;
  protectedBlob?: string | null;
}

export interface ResumeProject {
  id: string;
  pinVerifier?: string | null;
  protectedBlob?: string | null;
  course?: string;
}

export interface ResumeQueuedSend {
  id: string;
  conversationId: string;
}

export interface ResumeOvernight {
  status: string;
  steps?: ReadonlyArray<{ state: string }>;
}

export interface ResumeScheduledTask {
  id: string;
  name: string;
  lastError?: string;
  enabled?: boolean;
  lastRunAt?: number;
  lastTriedAt?: number;
}

export interface ResumeInput {
  workItems?: readonly WorkItem[];
  conversations?: readonly ResumeConversation[];
  projects?: readonly ResumeProject[];
  checkpoint?: GenerationCheckpoint | null;
  queuedSends?: readonly ResumeQueuedSend[];
  packets?: Readonly<Record<string, ApplicationPacket>>;
  downloads?: Readonly<Record<string, DownloadEntry>>;
  overnight?: ResumeOvernight | null;
  scheduledTasks?: readonly ResumeScheduledTask[];
}

const clip = (text: string | undefined, max: number): string => {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

/**
 * True when a chat's title may be shown on Home: not private, not PIN-protected, and not inside
 * a locked or hidden course project. Fails closed when the chat names a project that is not loaded.
 */
export function canPreviewChat(chat: ResumeConversation, projects: readonly ResumeProject[] = []): boolean {
  if (chat.isPrivate || chat.pinVerifier || chat.protectedBlob) return false;
  if (!chat.projectId) return true;
  const project = projects.find((item) => item.id === chat.projectId);
  return !!project && !project.pinVerifier && !project.protectedBlob && project.course !== 'language';
}

const WORK_PRIORITY: Partial<Record<WorkStatus, number>> = { paused: 0, failed: 1, waiting_approval: 3, blocked: 3 };
const WORK_ICON: Partial<Record<WorkStatus, string>> = {
  paused: 'pause-circle', failed: 'alert-circle', waiting_approval: 'check-circle', blocked: 'alert-triangle',
};
const WORK_REASON: Partial<Record<WorkStatus, string>> = {
  paused: 'Paused', failed: 'Failed', waiting_approval: 'Waiting for your approval', blocked: 'Blocked',
};

function workOpenTarget(item: WorkItem): ResumeOpenTarget {
  if (item.status === 'waiting_approval') return { screen: 'Approvals' };
  if (item.source === 'team' && item.id.startsWith('team-')) {
    return { screen: 'TeamDetail', params: { teamId: item.id.slice(5) } };
  }
  if (item.source === 'task') return { screen: 'TaskCenter' };
  return { screen: 'WorkCenter' };
}

function workResumeItem(item: WorkItem): ResumeItem | null {
  const priority = WORK_PRIORITY[item.status];
  if (priority === undefined) return null;
  const statusText = item.status === 'paused' && item.interrupted
    ? 'Stopped when the app closed'
    : WORK_REASON[item.status] ?? item.statusLabel;
  const base: ResumeItem = {
    id: `work-${item.id}`,
    kind: 'work',
    icon: WORK_ICON[item.status] ?? 'activity',
    title: clip(item.title || workSourceLabel(item.source), 80),
    meta: `${workSourceLabel(item.source)} · ${statusText}`,
    actionLabel: 'Open',
    priority,
    updatedAt: item.updatedAt,
    ...(item.status === 'failed' || item.status === 'blocked' ? { tone: 'error' as const } : {}),
  };
  const control = item.status === 'waiting_approval'
    ? undefined
    : item.actions.find((entry) => entry.kind === 'resume') ?? item.actions.find((entry) => entry.kind === 'retry');
  if (!control) return { ...base, open: workOpenTarget(item) };
  return {
    ...base,
    actionLabel: control.kind === 'resume' ? 'Resume' : 'Retry',
    work: { item, kind: control.kind },
  };
}

/**
 * A chat's unfinished turns are one thing to the person: the chat. It shows once, opens that chat,
 * and only names it when the chat may be previewed. A turn whose chat was deleted is left out.
 */
function chatWorkItem(item: WorkItem, chat: ResumeConversation, projects: readonly ResumeProject[]): ResumeItem | null {
  const priority = WORK_PRIORITY[item.status];
  if (priority === undefined) return null;
  const name = canPreviewChat(chat, projects) && chat.title?.trim() ? clip(chat.title, 80) : 'Unfinished chat';
  const reason = item.status === 'paused' && item.interrupted ? 'Stopped when the app closed' : WORK_REASON[item.status] ?? item.statusLabel;
  return {
    id: `chat-${chat.id}`,
    kind: 'chat',
    icon: WORK_ICON[item.status] ?? 'message-circle',
    title: name,
    meta: `Chat · ${reason}`,
    actionLabel: 'Open',
    priority,
    updatedAt: item.updatedAt,
    ...(item.status === 'failed' || item.status === 'blocked' ? { tone: 'error' as const } : {}),
    open: { screen: 'Chat', params: { conversationId: chat.id } },
  };
}

function workItems(input: ResumeInput): ResumeItem[] {
  const conversations = input.conversations ?? [];
  const projects = input.projects ?? [];
  const newestFirst = [...(input.workItems ?? [])].sort((a, b) => b.updatedAt - a.updatedAt);
  return newestFirst.map((item) => {
    if (!item.chatId) return workResumeItem(item);
    const chat = conversations.find((entry) => entry.id === item.chatId);
    return chat ? chatWorkItem(item, chat, projects) : null;
  }).filter((item): item is ResumeItem => item !== null);
}

/** One row per chat: the first (newest work) wins over an older turn or a saved unfinished reply. */
function onePerId(items: ResumeItem[]): ResumeItem[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.id) && !!seen.add(item.id));
}

function checkpointItem(
  checkpoint: GenerationCheckpoint | null | undefined,
  conversations: readonly ResumeConversation[],
  projects: readonly ResumeProject[],
): ResumeItem | null {
  if (!checkpoint?.chatId) return null;
  const chat = conversations.find((item) => item.id === checkpoint.chatId);
  if (!chat) return null;
  const safe = canPreviewChat(chat, projects);
  const title = safe && chat.title?.trim() ? `Unfinished reply in ${clip(chat.title, 44)}` : 'Unfinished reply';
  return {
    id: `chat-${checkpoint.chatId}`,
    kind: 'chat',
    icon: 'message-circle',
    title,
    meta: 'The app closed while writing a reply. Open it to review and retry',
    actionLabel: 'Open',
    priority: 1,
    updatedAt: checkpoint.updatedAt ?? 0,
    open: { screen: 'Chat', params: { conversationId: checkpoint.chatId } },
  };
}

function queuedSendItems(
  queuedSends: readonly ResumeQueuedSend[],
  conversations: readonly ResumeConversation[],
  projects: readonly ResumeProject[],
): ResumeItem[] {
  const counts = new Map<string, number>();
  for (const send of queuedSends) counts.set(send.conversationId, (counts.get(send.conversationId) ?? 0) + 1);
  const items: ResumeItem[] = [];
  for (const [conversationId, count] of counts) {
    const chat = conversations.find((item) => item.id === conversationId);
    if (!chat) continue;
    const safe = canPreviewChat(chat, projects);
    const chatTitle = safe && chat.title?.trim() ? clip(chat.title, 44) : '';
    items.push({
      id: `send-${conversationId}`,
      kind: 'send',
      icon: 'send',
      title: count > 1 ? `${count} messages waiting to send` : 'Message waiting to send',
      meta: chatTitle ? `In ${chatTitle}. Open the chat to send it` : 'Open the chat to send it',
      actionLabel: 'Open',
      priority: 5,
      updatedAt: 0,
      open: { screen: 'Chat', params: { conversationId } },
    });
  }
  return items;
}

function packetMeta(packet: ApplicationPacket): string {
  switch (packet.status) {
    case 'needs_answers': {
      const count = packet.questions.length;
      return count > 0 ? `${count} question${count === 1 ? ' still needs answers' : 's still need answers'}` : 'Questions still need answers';
    }
    case 'ready_to_fill': return 'Ready to fill in';
    case 'filled': return 'Filled in. Check it before you submit';
    case 'needs_review': return 'Ready for your review';
    case 'paused': return 'Paused. Open to continue';
    case 'failed': return 'The last step failed. Open to try again';
    default: return 'Open to continue';
  }
}

function packetItems(packets: Readonly<Record<string, ApplicationPacket>> | undefined): ResumeItem[] {
  const items: ResumeItem[] = [];
  for (const packet of Object.values(packets ?? {})) {
    if (packet.status === 'submitted') continue;
    const company = (packet.company ?? '').trim();
    const job = (packet.jobTitle ?? '').trim() || 'Saved job';
    const withCompany = company && !job.toLowerCase().includes(company.toLowerCase()) ? `${job} at ${company}` : job;
    items.push({
      id: `job-${packet.jobId}`,
      kind: 'job',
      icon: 'briefcase',
      title: clip(`Application: ${withCompany}`, 80),
      meta: packetMeta(packet),
      actionLabel: 'Continue',
      priority: packet.status === 'failed' ? 2 : 4,
      updatedAt: packet.updatedAt ?? 0,
      ...(packet.status === 'failed' ? { tone: 'error' as const } : {}),
      open: { screen: 'Jobs' },
    });
  }
  return items;
}

function downloadItems(downloads: Readonly<Record<string, DownloadEntry>> | undefined): ResumeItem[] {
  const items: ResumeItem[] = [];
  for (const entry of Object.values(downloads ?? {})) {
    if (entry.status !== 'failed') continue;
    const name = clip(entry.fileName || entry.modelId || 'Model', 56);
    const why = entry.errorMessage ? clip(entry.errorMessage, 60) : '';
    items.push({
      id: `download-${entry.modelKey}`,
      kind: 'download',
      icon: 'download',
      title: `Download failed: ${name}`,
      meta: why ? `Download stopped: ${why}` : 'Open Downloads to try again',
      actionLabel: 'Open',
      priority: 2,
      updatedAt: entry.createdAt ?? 0,
      tone: 'error',
      open: { screen: 'DownloadManager' },
    });
  }
  return items;
}

function overnightItems(overnight: ResumeOvernight | null | undefined): ResumeItem[] {
  const steps = overnight?.steps ?? [];
  if (!overnight || !steps.length || overnight.status === 'running' || overnight.status === 'stopping') return [];
  const unfinished = steps.filter((step) => step.state !== 'done').length;
  const failed = steps.filter((step) => step.state === 'failed').length;
  if (overnight.status === 'stopped' && unfinished > 0) {
    return [{
      id: 'overnight-stopped',
      kind: 'overnight',
      icon: 'moon',
      title: 'Overnight plan stopped',
      meta: `${unfinished} step${unfinished === 1 ? '' : 's'} left. Open Schedule to continue`,
      actionLabel: 'Open',
      priority: 0,
      updatedAt: 0,
      open: { screen: 'Schedule' },
    }];
  }
  if (failed > 0) {
    return [{
      id: 'overnight-failed',
      kind: 'overnight',
      icon: 'moon',
      title: 'Overnight plan has failed steps',
      meta: `${failed} step${failed === 1 ? '' : 's'} failed. Open Schedule to review`,
      actionLabel: 'Open',
      priority: 2,
      updatedAt: 0,
      tone: 'error',
      open: { screen: 'Schedule' },
    }];
  }
  return [];
}

function scheduledItems(tasks: readonly ResumeScheduledTask[] | undefined): ResumeItem[] {
  const items: ResumeItem[] = [];
  for (const task of tasks ?? []) {
    if (!task.lastError || task.enabled === false) continue;
    items.push({
      id: `schedule-${task.id}`,
      kind: 'schedule',
      icon: 'clock',
      title: clip(`Scheduled task failed: ${task.name || 'Scheduled task'}`, 80),
      meta: 'Open Schedule to check it and run it again',
      actionLabel: 'Open',
      priority: 2,
      updatedAt: task.lastTriedAt ?? task.lastRunAt ?? 0,
      tone: 'error',
      open: { screen: 'Schedule' },
    });
  }
  return items;
}

/** Builds the ordered "Resume where you left off" list for Home. Pure. */
export function buildResumeItems(input: ResumeInput): ResumeItem[] {
  const conversations = input.conversations ?? [];
  const projects = input.projects ?? [];
  const checkpoint = checkpointItem(input.checkpoint, conversations, projects);
  const items: ResumeItem[] = [
    ...workItems(input),
    ...overnightItems(input.overnight),
    ...(checkpoint ? [checkpoint] : []),
    ...downloadItems(input.downloads),
    ...scheduledItems(input.scheduledTasks),
    ...packetItems(input.packets),
    ...queuedSendItems(input.queuedSends ?? [], conversations, projects),
  ];
  return onePerId(items).sort((a, b) => a.priority - b.priority || b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
}
