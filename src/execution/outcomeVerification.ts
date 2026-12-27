/**
 * Post-state checks for mutating tool calls. A tool returning an API "ok" or success text is a claim, not proof that
 * the user's task happened: only a registered independent postcondition/readback verifier can mark a result verified.
 * Reported success stays distinct from verified everywhere. Pure so every path can be tested without a device.
 */
import { classifyTool } from '../services/tools/toolPolicy';

export type OutcomeCheckSource = 'postcondition' | 'result-text' | 'reported-success' | 'none' | 'read-only';
export type OutcomeStatus = 'verified' | 'reported-success' | 'unverified' | 'unknown' | 'failed' | 'not-applicable';
export type ToolFailureClass = 'tool_disabled' | 'permission_denied' | 'timed_out' | 'not_found' | 'failed' | 'incomplete' | 'needs_user';

export interface OutcomeContext {
  jobId?: string;
  stepId?: string;
  idempotencyKey?: string;
  /** Expected record version or target identity, when the verifier can bind to one. */
  expectedVersion?: string | number;
}

export interface OutcomeCheck {
  /** True only when a real check of the result or post-state was attempted. Reported text alone is not a check. */
  checked: boolean;
  /** True only when an independent postcondition verifier confirmed the expected effect. */
  verified: boolean;
  /** Distinct claim/proof state: reported-success and unverified are never treated as verified. */
  status: OutcomeStatus;
  /** True when the tool result claimed success without independent confirmation. */
  reportedSuccess?: boolean;
  /** What was observed after the action, bounded for the ledger. */
  observedEffect: string;
  /** Why the check failed, when it did. */
  detail?: string;
  /** Rollback or recovery option to use before repeating or undoing this action. */
  rollback: string;
  source: OutcomeCheckSource;
}

export interface ToolOutcomeResult {
  status?: string;
  content?: string;
  error?: string;
  code?: string;
  errorCode?: string;
  failureKind?: string;
}

export interface OutcomeVerifierInput {
  args: Record<string, unknown>;
  content: string;
  result: ToolOutcomeResult;
  context?: OutcomeContext;
}

export type OutcomeVerifier = (input: OutcomeVerifierInput) =>
  | { verified: boolean; detail?: string; observedEffect?: string }
  | null;

const customVerifiers = new Map<string, OutcomeVerifier>();

/** Adds an independent post-state check for one tool; returns a function that removes it. */
export function registerToolOutcomeVerifier(tool: string, verifier: OutcomeVerifier): () => void {
  customVerifiers.set(tool, verifier);
  return () => { if (customVerifiers.get(tool) === verifier) customVerifiers.delete(tool); };
}

function flat(value: string): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function clip(value: string, max = 400): string {
  const text = flat(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const TARGET_KEYS: Array<[string, string]> = [
  ['path', ''], ['file_path', ''], ['filePath', ''], ['file', ''], ['folder', ''], ['directory', ''], ['target', ''],
  ['to', 'mailto:'], ['cc', 'mailto:'], ['url', ''], ['destination', ''],
];

/** Short, secret-free list of what the call named, so the observed effect says where it acted. */
export function describeTargets(args: Record<string, unknown> | undefined): string {
  const found: string[] = [];
  for (const [key, prefix] of TARGET_KEYS) {
    const raw = args?.[key];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const label = key === 'to' || key === 'cc' ? `${raw.trim().split(',').map((part) => `${prefix}${part.trim()}`).join(', ')}` : raw.trim();
    if (!found.includes(label)) found.push(label);
    if (found.length >= 4) break;
  }
  return found.length ? `Targets: ${found.join(', ')}.` : '';
}

/** A plain recovery hint for a tool family. */
export function rollbackHintFor(tool: string): string {
  if (/^(delete|remove)/i.test(tool)) return 'Restore from Recently deleted or a backup when one exists.';
  if (/^(write_file|manage_document|create_web_page|edit_document|edit_spreadsheet|edit_presentation|edit_pdf|create_document|create_spreadsheet|create_presentation|write_pdf)/i.test(tool)) {
    return 'Restore the earlier file version from checkpoints or backups when one exists.';
  }
  if (/^(email|draft_message|share|outreach|publish|upload|post|comment)/i.test(tool) || /^github_(create|comment|merge|post|close|reopen|review|push|delete|write|upload|publish|open_pr|run_workflow)/i.test(tool)) {
    return 'Check sent items or the destination before trying again.';
  }
  if (/^(run_shell|run_code|run_checks|debug_code|coding_task|ssh_exec|ssh_transfer)/i.test(tool)) {
    return 'Check the files or system state the command changed before trying again.';
  }
  return 'Check the result before repeating this action; undo it in the tool history when available.';
}

/** Result text that plainly says the action did not happen, even when the tool returned a normal result. */
const NEGATIVE_PREFIX = /^(nothing was written|nothing was (?:saved|sent|created|posted|scheduled|deleted|updated|uploaded|submitted|published)|the user declined|the person did not allow|no .{0,60} (?:is |was )?(?:connected|available)|the .{0,80} (?:was|were) not|could not |unable to |failed to |not (?:saved|sent|created|deleted|updated|uploaded|submitted|posted|published))/i;

/** Text that shows an honest claim of success, never proof. Only an independent verifier may return verified. */
function reportedSuccessFor(tool: string, args: Record<string, unknown>, content: string): string | null {
  if (tool === 'email' && args.action === 'send' && content.startsWith('Sent "')) {
    return 'The mail tool reported a sent message, but no independent mailbox readback confirmed it.';
  }
  if (tool === 'write_file' && content.startsWith('Saved ')) {
    return 'The file tool reported a saved file, but no independent file read or hash confirmed it.';
  }
  if (tool === 'schedule_task' && content.startsWith('Saved the schedule')) {
    return 'The schedule tool reported a saved schedule, but no independent schedule-store read confirmed it.';
  }
  return null;
}

function riskOf(tool: string, args: Record<string, unknown>): string {
  try { return classifyTool(tool, args); } catch { return 'write'; }
}

function describeObserved(args: Record<string, unknown>, reported: string): string {
  const targets = describeTargets(args);
  return clip(targets ? `${targets} Reported: ${reported || 'no result text.'}` : (reported || 'The tool returned no result text.'), 500);
}

interface OutcomeCheckInput {
  tool: string;
  args: Record<string, unknown>;
  content: string;
  result: ToolOutcomeResult;
  context?: OutcomeContext;
  observedEffect: string;
  rollback: string;
}

function applyCustomVerifier(input: OutcomeCheckInput, verifier: OutcomeVerifier): OutcomeCheck {
  const { args, content, result, context, observedEffect, rollback } = input;
  try {
    const verdict = verifier({ args, content, result, ...(context ? { context } : {}) });
    if (!verdict) {
      return {
        checked: true, verified: false, status: 'unknown', observedEffect, rollback, source: 'postcondition',
        detail: 'The postcondition verifier returned no result, so the outcome is unknown.',
      };
    }
    return {
      checked: true, verified: verdict.verified, status: verdict.verified ? 'verified' : 'failed',
      observedEffect: verdict.observedEffect ? clip(verdict.observedEffect, 500) : observedEffect,
      ...(verdict.verified ? {} : { detail: verdict.detail ?? (content || 'The expected result was not observed.') }),
      rollback, source: 'postcondition',
    };
  } catch (error) {
    return {
      checked: true, verified: false, status: 'unknown', observedEffect, rollback, source: 'postcondition',
      detail: `The postcondition verifier could not run: ${clip(error instanceof Error ? error.message : String(error), 200)}`,
    };
  }
}

function applyOutcomeCheck(input: OutcomeCheckInput): OutcomeCheck | null {
  const custom = customVerifiers.get(input.tool);
  if (custom) return applyCustomVerifier(input, custom);
  const { tool, args, content, observedEffect, rollback } = input;
  const reportedDetail = reportedSuccessFor(tool, args, content);
  if (reportedDetail) {
    return {
      checked: false, verified: false, status: 'reported-success', reportedSuccess: true,
      observedEffect, detail: reportedDetail, rollback, source: 'reported-success',
    };
  }
  if (NEGATIVE_PREFIX.test(content)) {
    return { checked: true, verified: false, status: 'failed', observedEffect, detail: content, rollback, source: 'result-text' };
  }
  return null;
}

/**
 * Checks what a tool result proves about a mutating action. Returns `checked: false` with `verified: false` when the
 * tool has no check, so callers record unverified or reported-success instead of claiming success.
 */
export function verifyToolOutcome(tool: string, args: Record<string, unknown> | undefined, result: ToolOutcomeResult): OutcomeCheck {
  return verifyToolOutcomeIn({ tool, args, result });
}

/** Same check with run/step context for verifiers that bind to an idempotency key or expected version. */
export function verifyToolOutcomeIn(input: {
  tool: string; args?: Record<string, unknown>; result: ToolOutcomeResult; context?: OutcomeContext;
}): OutcomeCheck {
  const { tool, args, result, context } = input;
  const callArgs = args ?? {};
  const content = flat(result.content ?? '');
  const error = flat(result.error ?? '');
  const reported = content || error;
  const observedEffect = describeObserved(callArgs, reported);
  const rollback = rollbackHintFor(tool);
  if (result.status === 'error' || result.status === 'denied' || result.status === 'blocked') {
    return {
      checked: true, verified: false, status: 'failed', observedEffect,
      detail: error || content || 'The tool reported an error.', rollback, source: 'result-text',
    };
  }
  const risk = riskOf(tool, callArgs);
  if (risk === 'read' || risk === 'network' || risk === 'sensitive-read') {
    return { checked: false, verified: true, status: 'not-applicable', observedEffect, rollback: 'No change was made.', source: 'read-only' };
  }
  return applyOutcomeCheck({ tool, args: callArgs, content: reported, result, ...(context ? { context } : {}), observedEffect, rollback })
    ?? { checked: false, verified: false, status: 'unverified', observedEffect, rollback, source: 'none' };
}

/**
 * Classifies an external tool failure so the loop can react truthfully: a disabled tool, denied permission, timeout,
 * missing target, incomplete work or a needed person is not the same as task completion. Returns null when the result
 * is not a failure claim.
 */
export function classifyToolFailure(result: ToolOutcomeResult): ToolFailureClass | null {
  const code = flat(`${result.errorCode ?? ''} ${result.code ?? ''} ${result.failureKind ?? ''}`);
  const text = flat(`${code} ${result.error ?? ''} ${result.content ?? ''}`);
  if (!text) return result.status === 'error' ? 'failed' : null;
  if (/tool[_\s-]?disabled|not enabled|disabled for this (?:chat|turn|project)|TOOL_DISABLED/i.test(text)) return 'tool_disabled';
  if (/permission[_\s-]?denied|not allowed|access denied|denied by (?:the )?(?:person|user|policy)|EPERM|EACCES|approval (?:was )?denied/i.test(text)) return 'permission_denied';
  if (/timed?[_\s-]?out|timeout|deadline exceeded|ETIMEDOUT|ran out of time/i.test(text)) return 'timed_out';
  if (/not[_\s-]?found|ENOENT|does not exist|no such file|\b404\b/i.test(text)) return 'not_found';
  if (/needs?[_\s-]?user|needs? (?:a |the )?(?:person|user|approval|answer|confirmation)|ask (?:the )?(?:person|user)|waiting for (?:the )?(?:person|user|approval)|approval required/i.test(text)) return 'needs_user';
  if (/incomplete|partially (?:done|completed|finished)|not finished/i.test(text)) return 'incomplete';
  if (result.status === 'error' || result.status === 'denied' || result.status === 'blocked' || NEGATIVE_PREFIX.test(text)) return 'failed';
  return null;
}
