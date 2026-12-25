/**
 * Post-state checks for mutating tool calls. A tool returning an API "ok" is not proof that the user's task happened:
 * these checks inspect the result text or a registered postcondition, record what was observed, and give a rollback
 * hint. A tool with no check is recorded as unverified, never as verified. Pure so every path can be tested without a
 * device.
 */
import { classifyTool } from '../services/tools/toolPolicy';

export type OutcomeCheckSource = 'postcondition' | 'result-text' | 'none' | 'read-only';

export interface OutcomeCheck {
  /** True only when a real check of the result or post-state was run. */
  checked: boolean;
  verified: boolean;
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
}

export interface OutcomeVerifierInput {
  args: Record<string, unknown>;
  content: string;
  result: ToolOutcomeResult;
}

export type OutcomeVerifier = (input: OutcomeVerifierInput) =>
  | { verified: boolean; detail?: string; observedEffect?: string }
  | null;

const customVerifiers = new Map<string, OutcomeVerifier>();

/** Adds a post-state check for one tool; returns a function that removes it. */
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

/** Built-in checks for tools whose success text is a reliable statement about the action. */
const BUILTIN_CHECKS: Record<string, OutcomeVerifier> = {
  email: ({ args, content }) => {
    if (args.action !== 'send') return null;
    return content.startsWith('Sent "')
      ? { verified: true }
      : { verified: false, detail: clip(content) || 'The mail tool did not report a sent message.' };
  },
  write_file: ({ content }) => (
    content.startsWith('Saved ')
      ? { verified: true }
      : { verified: false, detail: clip(content) || 'The file tool did not report a saved file.' }
  ),
  schedule_task: ({ content }) => (
    content.startsWith('Saved the schedule')
      ? { verified: true }
      : { verified: false, detail: clip(content) || 'The schedule was not saved.' }
  ),
};

/** Result text that plainly says the action did not happen, even when the tool returned a normal result. */
const NEGATIVE_PREFIX = /^(nothing was written|the user declined|no .{0,60} (?:is |was )?connected|no .{0,60} is available|the .{0,80} (?:was|were) not|could not |unable to |failed to |not (?:saved|sent|created|deleted|updated|uploaded|submitted|posted|published)|the person did not allow)/i;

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
  observedEffect: string;
  rollback: string;
}

function applyOutcomeCheck(input: OutcomeCheckInput): OutcomeCheck | null {
  const { tool, args, content, result, observedEffect, rollback } = input;
  const verifier = customVerifiers.get(tool) ?? BUILTIN_CHECKS[tool];
  const verdict = verifier?.({ args, content, result });
  if (verdict) {
    return {
      checked: true, verified: verdict.verified,
      observedEffect: verdict.observedEffect ? clip(verdict.observedEffect, 500) : observedEffect,
      ...(verdict.verified ? {} : { detail: verdict.detail ?? (content || 'The expected result was not observed.') }),
      rollback, source: 'postcondition',
    };
  }
  return NEGATIVE_PREFIX.test(content)
    ? { checked: true, verified: false, observedEffect, detail: content, rollback, source: 'result-text' }
    : null;
}

/**
 * Checks what a tool result proves about a mutating action. Returns `checked: false` with `verified: false` when the
 * tool has no check, so callers record "unverified" instead of claiming success.
 */
export function verifyToolOutcome(tool: string, args: Record<string, unknown> | undefined, result: ToolOutcomeResult): OutcomeCheck {
  const callArgs = args ?? {};
  const content = flat(result.content ?? '');
  const error = flat(result.error ?? '');
  const reported = content || error;
  const observedEffect = describeObserved(callArgs, reported);
  const rollback = rollbackHintFor(tool);
  if (result.status === 'error') {
    return { checked: true, verified: false, observedEffect, detail: error || content || 'The tool reported an error.', rollback, source: 'result-text' };
  }
  const risk = riskOf(tool, callArgs);
  if (risk === 'read' || risk === 'network' || risk === 'sensitive-read') {
    return { checked: false, verified: true, observedEffect, rollback: 'No change was made.', source: 'read-only' };
  }
  return applyOutcomeCheck({ tool, args: callArgs, content: reported, result, observedEffect, rollback })
    ?? { checked: false, verified: false, observedEffect, rollback, source: 'none' };
}


