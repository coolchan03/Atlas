/**
 * Tools for saved file checkpoints. list_checkpoints shows the copies kept before changes;
 * checkpoint_diff shows what changed since one; restore_checkpoint puts a file back to one.
 * The saved text and the list live in src/services/checkpoints/fileCheckpoints.ts.
 */
import type { ToolDefinition } from './types';
import {
  diffFileCheckpoint, listFileCheckpoints, restoreFileCheckpoint, type FileCheckpoint,
} from '../checkpoints/fileCheckpoints';

export const CHECKPOINT_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'list_checkpoints',
    name: 'list_checkpoints',
    displayName: 'List file checkpoints',
    icon: 'save',
    description: 'List the saved copies of workspace files taken before Atlas changed them, newest first. Each line gives the checkpoint id, the file path, the time, what the change was and the size. Use it when the person asks what changed, wants an older version back, or before restoring a file. Optionally pass a file path to see only that file, and a limit (default 10, at most 50).',
    parameters: {
      path: { type: 'string', description: 'Only show checkpoints for this file path' },
      limit: { type: 'string', description: 'How many checkpoints to show (default 10, at most 50)' },
    },
  },
  {
    id: 'checkpoint_diff',
    name: 'checkpoint_diff',
    displayName: 'Compare with a checkpoint',
    icon: 'git-compare',
    description: 'Show what changed between a saved checkpoint and the file now, as added and removed lines. Give the checkpoint id from list_checkpoints.',
    parameters: {
      checkpoint_id: { type: 'string', description: 'The checkpoint id from list_checkpoints', required: true },
    },
  },
  {
    id: 'restore_checkpoint',
    name: 'restore_checkpoint',
    displayName: 'Restore a file checkpoint',
    icon: 'rotate-ccw',
    description: 'Put a workspace file back to a saved checkpoint. The state before the restore is kept as a new checkpoint, so the restore can be taken back. Give the checkpoint id from list_checkpoints. This changes the file and asks the person first.',
    parameters: {
      checkpoint_id: { type: 'string', description: 'The checkpoint id from list_checkpoints', required: true },
    },
  },
];

/** The ids the dispatcher answers. Taken from the tool specs, so a tool is defined in one place. */
export const CHECKPOINT_TOOL_IDS = new Set(CHECKPOINT_TOOL_SPECS.map((spec) => spec.id));

function describe(entry: FileCheckpoint): string {
  const what = entry.existed ? `${entry.chars} characters` : 'file did not exist';
  return `${entry.id}  ${new Date(entry.at).toISOString()}  ${entry.path}  (${entry.note}; ${what})`;
}

function listTool(args: Record<string, unknown>): string {
  const path = typeof args.path === 'string' && args.path.trim() ? args.path.trim() : undefined;
  const rawLimit = Number(args.limit);
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 50) : 10;
  const entries = listFileCheckpoints(path ? { path } : {}).slice(0, limit);
  if (!entries.length) return path ? `No saved checkpoints for ${path}.` : 'No saved checkpoints yet. Checkpoints are saved before Atlas changes a file.';
  const lines = entries.map((e) => `- ${describe(e)}`);
  return ['Saved checkpoints (newest first):', ...lines].join('\n');
}

function requireId(args: Record<string, unknown>): string {
  const id = typeof args.checkpoint_id === 'string' ? args.checkpoint_id.trim() : '';
  if (!id) throw new Error('Missing required parameter: checkpoint_id');
  return id;
}

/** The tool call's arguments in, the reply text out. */
export async function runCheckpointTool(name: string, args: Record<string, unknown>): Promise<string> {
  if (name === 'list_checkpoints') return listTool(args);
  if (name === 'checkpoint_diff') return diffFileCheckpoint(requireId(args));
  if (name === 'restore_checkpoint') return restoreFileCheckpoint(requireId(args));
  throw new Error(`Unknown checkpoint tool: ${name}`);
}
