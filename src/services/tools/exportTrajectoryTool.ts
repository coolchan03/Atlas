/**
 * The export_trajectory tool: saves one chat, or several chats, as a trajectory file (JSON or JSONL) for review,
 * backup or sharing. The file holds every message, tool call and tool result. The person is asked before saving.
 */
import type { ToolDefinition } from './types';
import { useChatStore } from '../../stores/chatStore';
import { writeTrajectoryExport } from '../trajectoryExport';

export const EXPORT_TRAJECTORY_TOOL_SPECS: ToolDefinition[] = [{
  id: 'export_trajectory',
  name: 'export_trajectory',
  displayName: 'Export chat trajectory',
  icon: 'download',
  description: 'Save a chat as a trajectory file with every message, tool call and tool result, for review, backup or sharing. Give chat ids (comma separated) to export several chats in one batch; leave it empty to export this chat. format is json (default) or jsonl. The file is saved under trajectories/ and the person is asked first.',
  parameters: {
    chat_ids: { type: 'string', description: 'Optional comma separated chat ids; leave empty to export this chat' },
    format: { type: 'string', description: 'json (default) or jsonl', enum: ['json', 'jsonl'] },
  },
}];

export const EXPORT_TRAJECTORY_TOOL_IDS = new Set(EXPORT_TRAJECTORY_TOOL_SPECS.map((spec) => spec.id));

/** Runs the export_trajectory tool and returns one plain sentence with the saved path. */
export async function runExportTrajectoryTool(args: Record<string, unknown>, conversationId?: string): Promise<string> {
  const raw = typeof args.chat_ids === 'string' ? args.chat_ids.trim() : '';
  const ids = raw ? raw.split(',').map((id) => id.trim()).filter(Boolean) : (conversationId ? [conversationId] : []);
  if (!ids.length) throw new Error('There is no active chat to export.');
  const chats = useChatStore.getState().conversations.filter((c) => ids.includes(c.id));
  if (!chats.length) throw new Error('No chat was found for the given ids.');
  const format = args.format === 'jsonl' ? 'jsonl' as const : 'json' as const;
  const out = await writeTrajectoryExport(chats.length === 1 ? chats[0] : chats, { format });
  return `Saved ${out.chats} chat${out.chats === 1 ? '' : 's'} (${out.messages} messages) as ${format.toUpperCase()} to ${out.path}.`;
}
