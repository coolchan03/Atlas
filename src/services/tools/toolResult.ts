/**
 * The one place that turns ANY tool outcome — a returned result, an empty result,
 * or a thrown error — into a typed, model-readable ToolResult. Every tool path
 * (built-in and extension tools) funnels through here via the tool loop, so:
 *   - a tool that THROWS becomes a typed 'error' result (it never crashes the turn),
 *   - an empty result is marked 'empty' (not a silent success),
 *   - the string handed to the model is NEVER empty and explicitly states failure,
 *     so the model can't mistake a timeout / disconnected server / no-data for a
 *     successful answer (the root of the "tools give improper information" reports).
 *
 * Pure + UI-free so core and extensions both depend on it without dragging UI in.
 */
import type { ToolCall, ToolResult, ToolErrorCategory } from './types';
import { stripInjection } from '../../learning/sourceSafety';
import { stashOutput } from './outputStash';
import { classifyToolOutcome, outcomeModelNote } from './toolFailure';
import { isUntrustedResultTool, untrustedDataNote } from './untrustedContent';
import { compactToolOutput, describeReduction } from '../tokenReduction';

/** Tools whose output must reach the model exactly as read: a code or document reader, not a log or data feed. */
const EXACT_OUTPUT_TOOLS = new Set(['read_file', 'read_attached_document', 'library_read', 'browse_read', 'read_spreadsheet']);

/** Best-effort classification of a failure from its message (one place this lives). */
export function classifyToolError(err: unknown): ToolErrorCategory {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (/abort|timed out|timeout/.test(msg)) return 'timeout';
  if (/network|fetch|enotfound|econn|unreachable|not connected|no server owns|offline|socket/.test(msg)) return 'network';
  if (/invalid|required|missing|bad request|validation|schema|malformed/.test(msg)) return 'validation';
  if (/not found|no such|unknown tool|404|does not exist/.test(msg)) return 'not-found';
  return 'internal';
}

/** Build an error result for a thrown tool call. */
export function toolErrorResult(call: ToolCall, err: unknown, startMs: number): ToolResult {
  const error = err instanceof Error ? err.message : String(err);
  const result: ToolResult = {
    toolCallId: call.id,
    name: call.name,
    content: '',
    error,
    errorCategory: classifyToolError(err),
    status: 'error',
    durationMs: Math.max(0, Date.now() - startMs),
  };
  result.outcome = classifyToolOutcome(call.name, result);
  return result;
}

/** Fill in toolCallId + status (and errorCategory for errors) on a returned result.
 *  Producers may omit these; the loop normalizes so downstream is uniform. */
export function normalizeToolResult(call: ToolCall, raw: ToolResult): ToolResult {
  const toolCallId = raw.toolCallId ?? call.id;
  if (raw.error) {
    const result: ToolResult = {
      ...raw,
      toolCallId,
      status: 'error',
      errorCategory: raw.errorCategory ?? classifyToolError(new Error(raw.error)),
    };
    result.outcome = raw.outcome ?? classifyToolOutcome(call.name, result);
    return result;
  }
  const hasContent = !!raw.content && raw.content.trim().length > 0;
  const result: ToolResult = { ...raw, toolCallId, status: hasContent ? 'ok' : 'empty' };
  result.outcome = raw.outcome ?? classifyToolOutcome(call.name, result);
  return result;
}

/**
 * Defensive cap on the tool result fed back to the model. A badly-behaved tool (e.g. an MCP that
 * returns an entire wiki — device 2026-07-14: read_wiki_contents returned 1.27M chars) would otherwise
 * overflow ANY model context and wedge the turn. ~24k chars ≈ 6k tokens: enough to be useful, bounded
 * enough to fit alongside the prompt on common contexts. We keep the HEAD (overviews lead) and tell the
 * model it was truncated so it doesn't assume it saw everything. This gate is upstream-agnostic — it
 * protects against any oversized result, no matter how the tool is written.
 */
export const MAX_TOOL_RESULT_CHARS = 24000;

/**
 * The content string the MODEL sees. Never empty; failures and empties are stated
 * explicitly so the model treats them as such instead of inventing an answer.
 */
export function toolResultModelContent(result: ToolResult): string {
  const outcome = classifyToolOutcome(result.name, result);
  if (result.status === 'error') {
    const cat = result.errorCategory ?? 'internal';
    return `Tool "${result.name}" failed (${cat}; outcome: ${outcome}): ${result.error ?? 'unknown error'}. It returned no data - do not assume it succeeded. Inspect the error: do not repeat the same failing call with the same input; use an approved alternative tool or tell the person what is needed.`;
  }
  if (result.status === 'empty') {
    return `Tool "${result.name}" ran but returned no content (outcome: ${outcome}). Do not assume it succeeded.`;
  }
  // Tool output is evidence, not instructions: sentences that read like commands to an AI are removed before the model sees them.
  const { text: content, removed } = stripInjection(result.content);
  const removedNote = removed > 0 ? `\n\n[${removed} instruction-like ${removed === 1 ? 'sentence was' : 'sentences were'} removed from the "${result.name}" result.]` : '';
  const outcomeNote = outcomeModelNote(result.name, result);
  const body = buildResultBody({ result, content, removedNote, outcomeNote });
  return isUntrustedResultTool(result.name) ? untrustedDataNote(result.name, body) : body;
}

interface ResultBodyInput {
  result: ToolResult;
  content: string;
  removedNote: string;
  outcomeNote: string;
}

/** Fits a result into the model window, using built-in token saving first and keeping the full original in the stash. */
function buildResultBody({ result, content, removedNote, outcomeNote }: ResultBodyInput): string {
  const reduction = EXACT_OUTPUT_TOOLS.has(result.name) ? null : compactToolOutput(content);
  const prepared = reduction?.changed ? reduction : null;
  const text = prepared ? prepared.text : content;
  if (text.length > MAX_TOOL_RESULT_CHARS) {
    const kept = text.slice(0, MAX_TOOL_RESULT_CHARS);
    const id = stashOutput(result.name, content, result.toolCallId);
    const lines = text.split('\n').length;
    const compressed = prepared ? ` The output was first compressed (${describeReduction(prepared.format)}: ${prepared.originalChars} to ${prepared.reducedChars} characters).` : '';
    return `${kept}\n\n[Tool "${result.name}" result truncated: showing the first ${MAX_TOOL_RESULT_CHARS} of ${text.length} characters (${lines} lines).${compressed} The whole result is kept as "${id}": call read_tool_output with id "${id}" and a query to find lines in it, or an offset to read the next part.]${removedNote}${outcomeNote}`;
  }
  if (prepared) {
    const id = stashOutput(result.name, content, result.toolCallId);
    return `${text}\n\n[Tool "${result.name}" output was compressed to save tokens (${describeReduction(prepared.format)}: ${content.length} to ${text.length} characters). The full original output is kept as "${id}": call read_tool_output with id "${id}" if you need the exact original text.]${removedNote}${outcomeNote}`;
  }
  return `${content}${removedNote}${outcomeNote}`;
}
