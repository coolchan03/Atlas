/**
 * Outcome classes for tool calls (audit AG-012). A tool error is not a task verdict: the model must see why a
 * call failed, must not loop on the same failing call, and must not claim completion from a failed or unverified
 * result. Pure helpers plus a small retry guard owned by one turn.
 */
import type { ToolCall, ToolOutcomeKind, ToolResult } from './types';
import { stableJson } from '../toolLoopGuard';

export type { ToolOutcomeKind };

const FAILURE_OUTCOMES = new Set<ToolOutcomeKind>(['tool_disabled', 'permission_denied', 'timed_out', 'not_found', 'failed', 'incomplete']);
const BLOCKING_OUTCOMES = new Set<ToolOutcomeKind>([...FAILURE_OUTCOMES, 'unverified', 'needs_user']);

/** True when the call did not do its work, so the model should inspect the error and try something else. */
export const isFailureOutcome = (kind: ToolOutcomeKind | undefined): boolean => !!kind && FAILURE_OUTCOMES.has(kind);

/** True when the final answer must not present the task as complete. */
export const isBlockingOutcome = (kind: ToolOutcomeKind | undefined): boolean => !!kind && BLOCKING_OUTCOMES.has(kind);

/** Plain message for an error, mapped to one outcome class. Pure. */
export function classifyFailureMessage(message: string): ToolOutcomeKind {
  const text = String(message || '').toLowerCase();
  if (/did not answer|needs[_ ]user|needs (?:the )?person|needs the user|waiting for (?:the )?(?:person|user)|human (?:needed|decision)|declined to open|the user declined/.test(text)) return 'needs_user';
  if (/not enabled|unknown tool|tool does not exist|no such tool|not offered|cannot run|does not run on this build|not available on this build|tool use is turned off|turned off by the kill switch|tool call limit|stopped calling tools/.test(text)) return 'tool_disabled';
  if (/did not allow|not allowed|denied|deny\b|permission|approval|refused|not permitted|unauthori[sz]ed|forbidden|never grants permission|instructions aimed at the ai|fetched text|person's message did not ask|elevated|secret|exfiltration|writable root/.test(text)) return 'permission_denied';
  if (/timed out|timeout|time limit|took too long|aborted|abort\b|cancelled before|was cancelled/.test(text)) return 'timed_out';
  if (/not found|no such|404|no server owns|missing|does not exist|no longer exists|\bgone\b/.test(text)) return 'not_found';
  if (/outcome is not confirmed|not confirmed|unverified|no independent verification|no independent check/.test(text)) return 'unverified';
  return 'failed';
}

/** Tools whose success text reports a change outside this call; the report alone is not an independent check. */
const REPORTED_ONLY_TOOLS = new Set([
  'write_file', 'manage_document', 'edit_document', 'edit_spreadsheet', 'edit_presentation', 'edit_pdf',
  'create_document', 'create_spreadsheet', 'create_presentation', 'write_pdf', 'update_project_document',
  'coding_task', 'debug_code', 'run_code', 'run_checks', 'run_shell', 'email', 'share_text', 'schedule_task',
  'add_calendar_event', 'edit_calendar_event', 'ssh_exec', 'ssh_transfer', 'save_skill', 'queue_for_approval',
  'draft_message', 'start_role', 'write_book', 'start_long_run', 'delegate_task',
]);
const REPORTED_SUCCESS = /^\s*(?:saved|sent|created|updated|deleted|removed|posted|wrote|scheduled|done|success|completed|finished|shared|copied|launched|installed|uploaded|submitted|paid|published|opened|moved|renamed|started|prepared|changed)\b/i;
const REPORTED_SEND_PATTERN = /^github_(?:create|comment|merge|post|close|reopen|review|push|delete|write|upload|publish|open_pr|run_workflow|pull)/;

/** True when a successful result only reports a change and needs a readback or check to count as verified. Pure. */
export function needsIndependentCheck(name: string, content = ''): boolean {
  const external = REPORTED_ONLY_TOOLS.has(name) || REPORTED_SEND_PATTERN.test(name) || name.startsWith('mcp__');
  if (!external) return false;
  return REPORTED_SUCCESS.test(String(content).trim());
}

/** Classifies one tool result into the AG-012 outcome set. Pure. */
export function classifyToolOutcome(name: string, result: Partial<ToolResult> & { content?: string; error?: string }): ToolOutcomeKind {
  if (result.outcome) return result.outcome;
  const content = String(result.content ?? '');
  const status = result.status ?? (result.error ? 'error' : content.trim() ? 'ok' : 'empty');
  if (status === 'error') return classifyFailureMessage(result.error ?? '');
  if (status === 'empty') return 'incomplete';
  if (/did not answer|the user declined|needs the person|waiting for the person/i.test(content)) return 'needs_user';
  if (result.verified === true) return 'verified';
  if (name === 'ask_person') return 'verified';
  return needsIndependentCheck(name, content) ? 'unverified' : 'verified';
}

/** Note added after a tool result for the model, when the outcome is not a plain success. Pure. */
export function outcomeModelNote(name: string, result: Pick<ToolResult, 'status' | 'content' | 'error' | 'outcome' | 'verified'>): string {
  const outcome = classifyToolOutcome(name, result);
  if (outcome === 'verified') return '';
  if (outcome === 'unverified') {
    return `\n[Outcome: unverified. The "${name}" tool reported a result, but no independent check confirmed the change yet. Do not say the task is complete, and do not repeat the same call; verify by reading back or ask the person to check.]`;
  }
  if (outcome === 'needs_user') {
    return `\n[Outcome: needs_user. The person must decide or act before this can finish. Stop and ask them; do not claim it is done.]`;
  }
  if (result.status === 'error') return '';
  return `\n[Outcome: ${outcome}. No work was done by this call; do not assume it succeeded.]`;
}

/** Short label used in receipts and tests. */
export const outcomeLabel = (kind: ToolOutcomeKind): string => kind.replace(/_/g, ' ');

export interface FailureRetryGuard {
  /** Returns a refusal reason when this exact call already failed too many times in this turn. */
  check(call: Pick<ToolCall, 'name' | 'arguments'>): string | undefined;
  /** Counts one failed attempt. Successful reads and sends do not count. */
  record(call: Pick<ToolCall, 'name' | 'arguments'>, outcome: ToolOutcomeKind): void;
}

const signatureOf = (call: Pick<ToolCall, 'name' | 'arguments'>): string => `${call.name}:${stableJson(call.arguments ?? {})}`;

/** Caps retries of the same failing tool call. Pure state; make one per turn. */
export function createFailureRetryGuard(maxAttempts = 2): FailureRetryGuard {
  const attempts = Math.max(1, Math.floor(maxAttempts));
  const counts = new Map<string, { name: string; count: number }>();
  return {
    check(call) {
      const entry = counts.get(signatureOf(call));
      if (!entry || entry.count < attempts) return undefined;
      return `The same "${entry.name}" call already failed ${entry.count} times in this turn, so it was not run again. Outcome: failed. Read the earlier error: do not repeat this call with the same input. Use a different approved tool, or tell the person what is needed.`;
    },
    record(call, outcome) {
      if (!isFailureOutcome(outcome)) return;
      const key = signatureOf(call);
      const entry = counts.get(key);
      counts.set(key, { name: call.name, count: (entry?.count ?? 0) + 1 });
    },
  };
}

/** A clear honesty note when the model's final text claims completion after a failed, unverified or blocked call. Pure. */
export function completionClaimNote(text: string, receipts: Array<{ outcome?: ToolOutcomeKind }>): string {
  const blocking = receipts.map((r) => r.outcome).filter((kind): kind is ToolOutcomeKind => isBlockingOutcome(kind));
  if (!blocking.length) return '';
  const answer = String(text ?? '');
  if (/\b(?:failed|did not|could not|couldn't|unable|blocked|not (?:done|completed|saved|sent|finished|verified|available|run)|unverified|needs? (?:you|the person|user)|incomplete|no (?:changes|action))\b/i.test(answer)) return '';
  const claims = /\b(?:done|complete(?:d)?|finished|succe(?:ss|eded|ssful)|saved|sent|created|updated|wrote|written|fixed|installed|uploaded|posted|deleted|removed|pushed|submitted|paid|published|shared)\b/i.test(answer);
  if (answer.trim() && !claims) return '';
  const kinds = [...new Set(blocking)].map(outcomeLabel).join(', ');
  return `\n\n[Honesty check: tool outcomes include ${kinds}. One or more steps did not finish or were not verified. Do not treat this task as complete.]`;
}
