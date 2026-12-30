/**
 * How far the model on this device has got with the reply it is writing, counted from every token it produces.
 * A file written through a tool call shows no text in the chat while it is being written, so without this a long
 * file looked like a model that had stopped. The stall watchdog and the status line above the composer read it.
 */
import { create } from 'zustand';

export interface ReplyProgress {
  /** Tokens produced in this model turn, visible or not. */
  tokens: number;
  /** The file being written, once its name has appeared in the tool call. */
  file: string | null;
}

export const useReplyProgress = create<ReplyProgress>(() => ({ tokens: 0, file: null }));

/** The store is updated this often, so the screen does not redraw for every token. */
const PUBLISH_EVERY = 8;
const TAIL_CHARS = 400;
const FILE_NAME = /"(?:path|file_path|filepath|filename|file_name)"\s*:\s*"([^"\\\n]{1,120}\.[A-Za-z0-9]{1,8})"/;

let tokens = 0;
let tail = '';
let file: string | null = null;

export function resetReplyProgress(): void {
  tokens = 0;
  tail = '';
  file = null;
  useReplyProgress.setState({ tokens: 0, file: null });
}

export function noteReplyToken(piece: string): void {
  tokens += 1;
  tail = (tail + piece).slice(-TAIL_CHARS);
  const found = FILE_NAME.exec(tail)?.[1] ?? null;
  const changed = !!found && found !== file;
  if (changed) file = found;
  if (changed || tokens === 1 || tokens % PUBLISH_EVERY === 0) useReplyProgress.setState({ tokens, file });
}
