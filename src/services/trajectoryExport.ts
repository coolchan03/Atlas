/**
 * Trajectory export.
 *
 * A trajectory is the full record of a chat: every message in order, with reasoning, tool calls, tool results,
 * timestamps and attachment references. It can be saved as JSON (one file) or JSONL (one record per line, for
 * analysis tools), for one chat or for a batch of chats with a shared summary of tool use.
 *
 * This module is pure so it can be tested without a device. Saving to disk is done by a caller-supplied writer, or
 * by `writeTrajectoryToDevice`, which asks the person before it writes.
 */
import type { Conversation, Message, MediaAttachment } from '../types';

export const TRAJECTORY_FORMAT = 'atlas-trajectory';
export const BATCH_FORMAT = 'atlas-trajectory-batch';
export const TRAJECTORY_VERSION = 1;

export type ExportFormat = 'json' | 'jsonl';

export interface ExportedAttachment {
  id: string;
  type: MediaAttachment['type'];
  fileName?: string;
  mimeType?: string;
  uri?: string;
  fileSize?: number;
  width?: number;
  height?: number;
}

export interface ExportedToolCall {
  id?: string;
  name: string;
  arguments: string;
}

export interface ExportedMessage {
  index: number;
  id: string;
  role: Message['role'];
  content: string;
  timestamp: number;
  reasoning?: string;
  toolCalls?: ExportedToolCall[];
  toolName?: string;
  toolCallId?: string;
  attachments?: ExportedAttachment[];
  generationTimeMs?: number;
  audioPath?: string;
  isSystemInfo?: boolean;
}

export interface TrajectorySummary {
  messages: number;
  userMessages: number;
  assistantMessages: number;
  toolCalls: number;
  toolResults: number;
  tools: Array<{ name: string; calls: number }>;
  attachments: number;
  characters: number;
}

export interface Trajectory {
  format: typeof TRAJECTORY_FORMAT;
  version: number;
  exportedAt: string;
  chat: {
    id: string;
    title: string;
    modelId: string;
    projectId?: string;
    agentId?: string | null;
    kind?: string;
    createdAt: string;
    updatedAt: string;
  };
  summary: TrajectorySummary;
  messages: ExportedMessage[];
}

export interface BatchTrajectory {
  format: typeof BATCH_FORMAT;
  version: number;
  exportedAt: string;
  summary: {
    chats: number;
    messages: number;
    toolCalls: number;
    tools: Array<{ name: string; calls: number }>;
  };
  chats: Trajectory[];
}

function exportAttachment(item: MediaAttachment): ExportedAttachment {
  const out: ExportedAttachment = { id: item.id, type: item.type };
  if (item.fileName) out.fileName = item.fileName;
  if (item.mimeType) out.mimeType = item.mimeType;
  if (item.uri) out.uri = item.uri;
  if (typeof item.fileSize === 'number') out.fileSize = item.fileSize;
  if (typeof item.width === 'number') out.width = item.width;
  if (typeof item.height === 'number') out.height = item.height;
  return out;
}

/** One message as exported: everything needed to replay the turn, without live streaming flags. */
export function exportMessage(message: Message, index: number): ExportedMessage {
  const out: ExportedMessage = {
    index,
    id: message.id,
    role: message.role,
    content: typeof message.content === 'string' ? message.content : '',
    timestamp: message.timestamp,
  };
  if (message.reasoningContent) out.reasoning = message.reasoningContent;
  if (message.toolCalls?.length) {
    out.toolCalls = message.toolCalls.map((call) => ({
      ...(call.id ? { id: call.id } : {}),
      name: call.name,
      arguments: typeof call.arguments === 'string' ? call.arguments : JSON.stringify(call.arguments ?? ''),
    }));
  }
  if (message.toolName) out.toolName = message.toolName;
  if (message.toolCallId) out.toolCallId = message.toolCallId;
  if (message.attachments?.length) out.attachments = message.attachments.map(exportAttachment);
  if (typeof message.generationTimeMs === 'number') out.generationTimeMs = message.generationTimeMs;
  if (message.audioPath) out.audioPath = message.audioPath;
  if (message.isSystemInfo) out.isSystemInfo = true;
  return out;
}

/** Counts of messages, tool calls and tools used in one exported chat. */
export function summarizeMessages(messages: ExportedMessage[]): TrajectorySummary {
  const toolCounts = new Map<string, number>();
  let userMessages = 0;
  let assistantMessages = 0;
  let toolCalls = 0;
  let toolResults = 0;
  let attachments = 0;
  let characters = 0;
  for (const message of messages) {
    if (message.role === 'user') userMessages++;
    if (message.role === 'assistant') assistantMessages++;
    if (message.role === 'tool') toolResults++;
    attachments += message.attachments?.length ?? 0;
    characters += message.content.length;
    for (const call of message.toolCalls ?? []) {
      toolCalls++;
      toolCounts.set(call.name, (toolCounts.get(call.name) ?? 0) + 1);
    }
  }
  const tools = [...toolCounts.entries()].map(([name, calls]) => ({ name, calls })).sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name));
  return { messages: messages.length, userMessages, assistantMessages, toolCalls, toolResults, tools, attachments, characters };
}

export interface TrajectoryOptions { exportedAt?: string }

/** Builds the full record of one chat. */
export function buildTrajectory(conversation: Conversation, options: TrajectoryOptions = {}): Trajectory {
  const exportedAt = options.exportedAt ?? new Date().toISOString();
  const messages = conversation.messages.map(exportMessage);
  return {
    format: TRAJECTORY_FORMAT,
    version: TRAJECTORY_VERSION,
    exportedAt,
    chat: {
      id: conversation.id,
      title: conversation.title,
      modelId: conversation.modelId,
      ...(conversation.projectId ? { projectId: conversation.projectId } : {}),
      ...(conversation.agentId !== undefined ? { agentId: conversation.agentId } : {}),
      ...(conversation.kind ? { kind: conversation.kind } : {}),
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
    },
    summary: summarizeMessages(messages),
    messages,
  };
}

/** A JSON string of one trajectory. */
export function trajectoryToJson(trajectory: Trajectory): string {
  return JSON.stringify(trajectory, null, 2);
}

/** One JSONL record for the header. */
export function trajectoryHeaderLine(trajectory: Trajectory): string {
  return JSON.stringify({
    type: 'trajectory',
    format: trajectory.format,
    version: trajectory.version,
    exportedAt: trajectory.exportedAt,
    chat: trajectory.chat,
    summary: trajectory.summary,
  });
}

/** A JSONL string: the header line, then one line per message. */
export function trajectoryToJsonl(trajectory: Trajectory): string {
  const lines = [trajectoryHeaderLine(trajectory)];
  for (const message of trajectory.messages) lines.push(JSON.stringify({ type: 'message', chatId: trajectory.chat.id, ...message }));
  return `${lines.join('\n')}\n`;
}

/** Builds one batch export from several chats, with a shared summary of tool use. */
export function buildBatchExport(conversations: Conversation[], options: TrajectoryOptions = {}): BatchTrajectory {
  const exportedAt = options.exportedAt ?? new Date().toISOString();
  const chats = conversations.map((conversation) => buildTrajectory(conversation, { exportedAt }));
  const toolCounts = new Map<string, number>();
  let messages = 0;
  let toolCalls = 0;
  for (const chat of chats) {
    messages += chat.summary.messages;
    toolCalls += chat.summary.toolCalls;
    for (const tool of chat.summary.tools) toolCounts.set(tool.name, (toolCounts.get(tool.name) ?? 0) + tool.calls);
  }
  const tools = [...toolCounts.entries()].map(([name, calls]) => ({ name, calls })).sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name));
  return {
    format: BATCH_FORMAT,
    version: TRAJECTORY_VERSION,
    exportedAt,
    summary: { chats: chats.length, messages, toolCalls, tools },
    chats,
  };
}

/** A JSONL string for a batch: header, then each chat's header and its messages. */
export function batchToJsonl(batch: BatchTrajectory): string {
  const lines = [JSON.stringify({
    type: 'batch', format: batch.format, version: batch.version, exportedAt: batch.exportedAt, summary: batch.summary,
  })];
  for (const chat of batch.chats) {
    lines.push(trajectoryHeaderLine(chat));
    for (const message of chat.messages) lines.push(JSON.stringify({ type: 'message', chatId: chat.chat.id, ...message }));
  }
  return `${lines.join('\n')}\n`;
}

/** A file name that is safe on every platform: no slashes, spaces or punctuation. */
export function safeExportName(text: string, fallback: string): string {
  const slug = String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return slug || fallback;
}

function fileStamp(exportedAt: string): string {
  const date = new Date(exportedAt);
  return Number.isNaN(date.getTime()) ? 'export' : date.toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

export interface SerializedExport {
  filename: string;
  content: string;
  mimeType: string;
  chats: number;
  messages: number;
}

/** Turns one chat or a list of chats into a named file ready to write or share. */
export function serializeTrajectoryExport(
  conversations: Conversation | Conversation[],
  options: TrajectoryOptions & { format?: ExportFormat; name?: string } = {},
): SerializedExport {
  const list = Array.isArray(conversations) ? conversations : [conversations];
  const format = options.format === 'jsonl' ? 'jsonl' : 'json';
  const stamp = fileStamp(options.exportedAt ?? new Date().toISOString());
  const mimeType = format === 'jsonl' ? 'application/x-ndjson' : 'application/json';
  const first = list[0];
  const base = list.length === 1 && first
    ? `atlas-chat-${safeExportName(options.name ?? first.title, first.id.slice(0, 8))}`
    : `atlas-chats-${safeExportName(options.name ?? String(list.length), 'batch')}`;
  if (list.length === 1 && first) {
    const trajectory = buildTrajectory(first, { exportedAt: options.exportedAt });
    return {
      filename: `${base}-${stamp}.${format === 'jsonl' ? 'jsonl' : 'json'}`,
      content: format === 'jsonl' ? trajectoryToJsonl(trajectory) : trajectoryToJson(trajectory),
      mimeType,
      chats: 1,
      messages: trajectory.summary.messages,
    };
  }
  const batch = buildBatchExport(list, { exportedAt: options.exportedAt });
  return {
    filename: `${base}-${stamp}.${format === 'jsonl' ? 'jsonl' : 'json'}`,
    content: format === 'jsonl' ? batchToJsonl(batch) : JSON.stringify(batch, null, 2),
    mimeType,
    chats: batch.summary.chats,
    messages: batch.summary.messages,
  };
}

export type ExportWriter = (path: string, content: string) => Promise<unknown>;

export interface WriteExportOptions extends TrajectoryOptions {
  format?: ExportFormat;
  name?: string;
  /** Where the file goes. Defaults to `trajectories/<filename>`. */
  path?: string;
  /** Writer to use. The default asks before writing through Atlantis file tools. */
  write?: ExportWriter;
}

/** Writes a trajectory file and returns its path and size. */
export async function writeTrajectoryExport(
  conversations: Conversation | Conversation[],
  options: WriteExportOptions = {},
): Promise<{ path: string; filename: string; content: string; chats: number; messages: number; written: unknown }> {
  const file = serializeTrajectoryExport(conversations, options);
  const path = options.path ?? `trajectories/${file.filename}`;
  const base = { path, filename: file.filename, content: file.content, chats: file.chats, messages: file.messages };
  if (options.write) return { ...base, written: await options.write(path, file.content) };
  const { writeFile } = require('../atlasTools/deviceTools') as { writeFile: (path: string, content: string) => Promise<string> };
  const written = await writeFile(path, file.content);
  if (typeof written === 'string' && !written.startsWith('Saved ')) {
    throw new Error(written);
  }
  return { ...base, written };
}
