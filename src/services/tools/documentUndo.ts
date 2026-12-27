/**
 * Dry-run previews for document and file changes (audit AG-021). Before an approval prompt, the person sees the
 * lines that will change. One-click undo uses the existing file checkpoints (list_checkpoints, checkpoint_diff,
 * restore_checkpoint); each write keeps the previous text, and a restore keeps its own safety copy.
 */
import { changesText } from '../../coding/lineDiff';
import type { ToolCall } from './types';

export type ReadCurrentText = (path: string) => Promise<string | null>;

export interface DryRunOptions {
  /** Test seam: returns the current text, or null when the file does not exist yet. */
  read?: ReadCurrentText;
}

const MAX_PREVIEW_CHARS = 900;

async function defaultRead(path: string): Promise<string | null> {
  try {
    const DT = require('../../atlasTools/deviceTools') as { readFile: (path: string, offset?: number) => Promise<string> };
    const text = await DT.readFile(path, 0);
    return typeof text === 'string' ? text : null;
  } catch { return null; }
}

function textChange(call: ToolCall): { path: string; before: string; after: string; append?: boolean } | null {
  const args = call.arguments ?? {};
  const path = typeof args.path === 'string' ? args.path.trim() : '';
  if (call.name === 'write_file') {
    const content = typeof args.content === 'string' ? args.content : '';
    return path ? { path, before: '', after: content } : null;
  }
  if (call.name === 'manage_document' && (args.action === 'save' || args.action === 'edit')) {
    if (typeof args.content !== 'string') return null;
    return { path, before: '', after: args.content, ...(args.append === true || args.append === 'true' ? { append: true } : {}) };
  }
  return null;
}

function editSummary(call: ToolCall): string | null {
  const args = call.arguments ?? {};
  const path = typeof args.path === 'string' ? args.path.trim() : '';
  const edits = Array.isArray(args.edits) ? args.edits : [];
  if (!path || !edits.length) return null;
  const lines = edits.slice(0, 8).map((edit) => {
    const item = (edit ?? {}) as { old?: unknown; new?: unknown; cell?: unknown; value?: unknown };
    if (typeof item.cell === 'string') return `- ${item.cell}: ${String(item.value ?? '')}`;
    return `- "${String(item.old ?? '').slice(0, 80)}" -> "${String(item.new ?? '').slice(0, 80)}"`;
  });
  return `Change preview for ${path}: ${edits.length} edit${edits.length === 1 ? '' : 's'}\n${lines.join('\n')}`;
}

function clipPreview(text: string): string {
  const clean = text.trim();
  if (clean.length <= MAX_PREVIEW_CHARS) return clean;
  return `${clean.slice(0, MAX_PREVIEW_CHARS - 1)}…`;
}

/**
 * Builds a plain-language diff preview for a file or document change. Returns undefined for tools that do not
 * change text files. If the current file cannot be read, the preview says so instead of guessing. Never writes.
 */
export async function dryRunForCall(call: ToolCall, options: DryRunOptions = {}): Promise<string | undefined> {
  const edits = editSummary(call);
  if (edits) return clipPreview(edits);
  const change = textChange(call);
  if (!change) return undefined;
  const read = options.read ?? defaultRead;
  let current: string | null;
  try { current = await read(change.path); } catch { current = null; }
  const baseline = current ?? '';
  const after = change.append ? `${baseline}${change.after}` : change.after;
  if (baseline === after) return `Change preview for ${change.path || 'the document'}: no change (the new text matches the current file).`;
  const diff = changesText([{ path: change.path || 'document', before: current, after }], 20);
  const header = current === null ? `Change preview for ${change.path || 'a new document'} (current file not found; shown as a new file):` : `Change preview for ${change.path}:`;
  return clipPreview(`${header}\n${diff}`);
}

/** True when a change can be undone with the file checkpoint list. Pure. */
export function isUndoableTool(call: Pick<ToolCall, 'name' | 'arguments'>): boolean {
  if (call.name === 'write_file') return true;
  if (call.name === 'create_document' || call.name === 'create_spreadsheet' || call.name === 'create_presentation') return true;
  if (call.name !== 'manage_document') return false;
  const action = String(call.arguments?.action ?? '').toLowerCase();
  return action === 'save' || action === 'edit' || action === 'create';
}
