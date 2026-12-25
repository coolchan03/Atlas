/**
 * Receipts for role steps: one small saved record for each tool call a role makes, so a role that was interrupted can tell
 * what already ran and never silently repeat a change. Pure helpers; the runner saves the list with its state.
 */
import type { ToolRiskClass } from '../services/tools/toolPolicy';

export interface RoleReceipt {
  id: string;
  /** Stable key for the call: task, attempt and call number in that attempt. */
  key: string;
  taskId: string;
  attempt: number;
  tool: string;
  /** A short hash of the arguments, so a person can tell two calls apart without saving the whole input. */
  argsHash: string;
  risk: ToolRiskClass;
  status: 'ok' | 'error' | 'refused' | 'done';
  at: number;
  /** The first part of the result, for the workbench and audit view. */
  resultPreview: string;
}

/** True when the risk class can change files, send data, spend money or run code. */
export const isSideEffectRisk = (risk: ToolRiskClass): boolean => risk !== 'read' && risk !== 'network';

/** A small, stable hash of any JSON-like value. Not for secrets: only for comparing tool arguments. */
export function argsHash(value: unknown): string {
  let text: string;
  try {
    text = JSON.stringify(value, Object.keys(value && typeof value === 'object' ? value as Record<string, unknown> : {}).sort());
  } catch {
    text = String(value);
  }
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** A short, plain-text preview of a tool result for a receipt. */
export function receiptPreview(content: unknown, limit = 180): string {
  const text = typeof content === 'string' ? content : String(content ?? '');
  const oneLine = text.replace(/\s+/g, ' ').trim();
  return oneLine.length > limit ? `${oneLine.slice(0, limit - 1)}…` : oneLine;
}

/** The side-effect tools a receipt lists, in order, without repeats. */
export function committedTools(receipts: readonly RoleReceipt[] | undefined, taskId: string): string[] {
  if (!receipts) return [];
  return [...new Set(receipts
    .filter((r) => r.taskId === taskId && r.status === 'ok' && isSideEffectRisk(r.risk))
    .map((r) => r.tool))];
}
