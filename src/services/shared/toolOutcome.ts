/**
 * Shared tool-outcome adapter (audit H30).
 *
 * Chat, team members, roles and scheduled runs all receive raw tool results from different callers. This module turns any
 * of those shapes into one frozen outcome and one model-facing sentence, using the same normalisation and error
 * classification as the gate (`toolResult.ts`), so "did it work?" means the same thing on every path.
 */
import { normalizeToolResult } from '../tools/toolResult';
import type { ToolCall, ToolErrorCategory, ToolResult } from '../tools/types';

export type SharedOutcomeStatus = 'ok' | 'empty' | 'error' | 'refused';

export interface SharedToolOutcome {
  readonly tool: string;
  readonly status: SharedOutcomeStatus;
  readonly ok: boolean;
  readonly content: string;
  readonly error?: string;
  readonly errorCategory?: ToolErrorCategory;
  readonly refused: boolean;
  readonly durationMs?: number;
  /** Text to show a model: never empty, and it says plainly when a call failed or was refused. */
  readonly modelText: string;
}

/** Wording used when a person, a scope or a policy refused a call, so it is never counted as an ordinary failure. */
const REFUSAL_TEXT = /\b(did not allow|not allowed|denied|refused|not approved|not permitted|was not run|not one of this member|not in the scope|read-only)\b/i;

export const isRefusalText = (text: string | undefined): boolean => REFUSAL_TEXT.test(String(text ?? ''));

interface ModelTextInput { tool: string; status: SharedOutcomeStatus; error?: string; category?: ToolErrorCategory; content: string }

function modelTextFor(input: ModelTextInput): string {
  const { tool, status, error, category, content } = input;
  if (status === 'refused') return `Tool "${tool}" was refused: ${error ?? 'not allowed'}. It did not run - do not assume it succeeded.`;
  if (status === 'error') return `Tool "${tool}" failed (${category ?? 'internal'}): ${error ?? 'unknown error'}. It returned no data - do not assume it succeeded.`;
  if (status === 'empty') return `Tool "${tool}" ran but returned no content.`;
  return content;
}

/** One outcome from any partial ToolResult shape. Refusals are separated from failures by their wording. */
export function sharedOutcomeFromResult(tool: string, raw: Partial<ToolResult>): SharedToolOutcome {
  const name = tool || raw.name || 'tool';
  const call: ToolCall = { name, arguments: {} };
  const source: ToolResult = {
    name,
    content: typeof raw.content === 'string' ? raw.content : '',
    durationMs: typeof raw.durationMs === 'number' ? raw.durationMs : 0,
    ...(typeof raw.toolCallId === 'string' ? { toolCallId: raw.toolCallId } : {}),
    ...(typeof raw.error === 'string' && raw.error ? { error: raw.error } : {}),
    ...(raw.errorCategory ? { errorCategory: raw.errorCategory } : {}),
  };
  const normalized = normalizeToolResult(call, source);
  const errorText = normalized.error ?? (normalized.status === 'error' ? normalized.content : undefined);
  const refused = normalized.status === 'error' && isRefusalText(`${errorText ?? ''} ${normalized.content}`);
  const status: SharedOutcomeStatus = refused ? 'refused' : normalized.status === 'error' ? 'error' : normalized.status === 'empty' ? 'empty' : 'ok';
  const ok = status === 'ok';
  const content = normalized.content ?? '';
  const modelText = modelTextFor({ tool: name, status, error: errorText, category: normalized.errorCategory, content });
  return Object.freeze({
    tool: name, status, ok, content,
    ...(errorText ? { error: errorText } : {}),
    ...(normalized.errorCategory ? { errorCategory: normalized.errorCategory } : {}),
    refused,
    durationMs: normalized.durationMs,
    modelText,
  });
}

/** True when two outcomes report the same result in the same words (parity check across execution paths). */
export function outcomesAgree(a: SharedToolOutcome, b: SharedToolOutcome): boolean {
  return a.status === b.status && a.ok === b.ok && a.refused === b.refused && a.content === b.content
    && (a.error ?? '') === (b.error ?? '') && a.modelText === b.modelText;
}
