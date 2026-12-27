/**
 * Structured receipts for long-run tool and model steps. A receipt records the tool, an arguments hash, result hash or
 * error, permission state and time window. It never stores raw secrets or document text. Pure helpers so failures,
 * timeouts, revoked permission and approval requirements are tested without a device.
 */
import { classifyToolFailure, type ToolFailureClass } from '../execution/outcomeVerification';

export type ReceiptPermission = 'granted' | 'revoked' | 'approval_required';
/** Whether the result was checked: verified, reported-success, unverified, unknown, failed, or not applicable. */
export type ReceiptVerification = 'verified' | 'reported-success' | 'unverified' | 'unknown' | 'failed' | 'not-applicable';

export interface LongToolReceipt {
  tool: string;
  argsHash: string;
  resultHash?: string;
  summary: string;
  ok: boolean;
  permission: ReceiptPermission;
  startedAt: number;
  finishedAt: number;
  error?: string;
  /** Exact actor that ran the step (for example 'user' or 'longrun'). */
  actor?: string;
  /** What was expected before the step ran (short text, never secrets). */
  precondition?: string;
  /** Idempotency key for this action. */
  idempotencyKey?: string;
  /** What was observed after the step ran. */
  observedEffect?: string;
  /** Rollback or recovery option for this action. */
  rollback?: string;
  /** Whether a postcondition was checked. */
  verification?: ReceiptVerification;
  /** Distinct failure class when the tool did not complete (timeout, permission, missing target, incomplete, needs person). */
  failureClass?: ToolFailureClass;
}

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function receiptHash(value: unknown): string {
  let text: string;
  try { text = typeof value === 'string' ? value : JSON.stringify(value ?? null); } catch { text = String(value); }
  return fnv1a(text);
}

function short(value: unknown, limit = 160): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, limit);
}

/** A plain recovery option for a tool family. */
function rollbackHint(tool: string): string {
  if (/^(write|edit|save|create)/i.test(tool)) return 'Restore the earlier file version from checkpoints or backups when one exists.';
  if (/^(send|email|post|publish|upload)/i.test(tool)) return 'Check the destination before trying again.';
  return 'Check the result before repeating this step.';
}

export interface GuardedReceiptInput<T> {
  tool: string;
  args: unknown;
  /** Checked before the call so a permission revoked mid-run stops the next use. */
  permission: () => boolean;
  /** Irreversible calls need an explicit approval result; a refusal returns approval_required. */
  irreversible?: boolean;
  approval?: () => boolean;
  timeoutMs?: number;
  run: () => Promise<T>;
  now?: () => number;
  onReceipt?: (receipt: LongToolReceipt) => void;
  /** Short human summary of a successful result (never include secrets). */
  summarize?: (result: T) => string;
  /** Exact actor that initiated the step. Defaults to 'user'. */
  actor?: string;
  /** What was expected before the step ran; a function is called before permission checks. */
  precondition?: string | (() => string | Promise<string>);
  /** Stable key for this action; defaults to tool + arguments hash. */
  idempotencyKey?: string;
  /** Rollback or recovery option; a plain hint is used when omitted. */
  rollback?: string;
  /** Optional post-state check. False (or verified: false) marks the receipt failed and throws OUTCOME_NOT_VERIFIED. */
  verify?: (result: T) => boolean | { verified: boolean; observedEffect?: string; detail?: string };
}

export class LongRunPermissionError extends Error {
  code: string;
  constructor(message: string, code: string) { super(message); this.code = code; }
}

type ReceiptPartial = Pick<LongToolReceipt, 'ok' | 'permission' | 'summary'> & Partial<Pick<LongToolReceipt, 'error' | 'resultHash' | 'observedEffect' | 'verification' | 'failureClass'>>;
type EmitFn = (partial: ReceiptPartial) => LongToolReceipt;
type VerifyVerdict = { verified: boolean; observedEffect?: string; detail?: string } | undefined;

async function preconditionText(input: Pick<GuardedReceiptInput<unknown>, 'precondition'>): Promise<string | undefined> {
  try {
    const raw = typeof input.precondition === 'function' ? await input.precondition() : input.precondition;
    return raw ? short(raw, 200) : undefined;
  } catch { return undefined; }
}

function assertAllowed<T>(input: GuardedReceiptInput<T>, emit: EmitFn): void {
  if (!input.permission()) {
    const receipt = emit({ ok: false, permission: 'revoked', summary: 'Permission was revoked.', error: 'Permission was revoked before this step ran.', verification: 'not-applicable', failureClass: 'permission_denied' });
    throw Object.assign(new LongRunPermissionError('Permission was revoked before this step ran.', 'PERMISSION_REVOKED'), { receipt });
  }
  if (input.irreversible && input.approval && input.approval() !== true) {
    const receipt = emit({ ok: false, permission: 'approval_required', summary: 'Waiting for human approval.', error: "This action needs the person's approval before it runs.", verification: 'not-applicable', failureClass: 'needs_user' });
    throw Object.assign(new LongRunPermissionError("This action needs the person's approval before it runs.", 'APPROVAL_REQUIRED'), { receipt });
  }
}

async function runWithTimeout<T>(input: GuardedReceiptInput<T>, emit: EmitFn): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  try {
    const run = input.run();
    const result = input.timeoutMs && Number.isFinite(input.timeoutMs) && input.timeoutMs > 0
      ? await Promise.race([
        run,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => { timedOut = true; reject(new LongRunPermissionError('The step ran out of time and was stopped.', 'STEP_TIMEOUT')); }, input.timeoutMs);
        }),
      ])
      : await run;
    if (timer) clearTimeout(timer);
    return result;
  } catch (error) {
    if (timer) clearTimeout(timer);
    const code = (error as { code?: string })?.code;
    const message = timedOut ? 'The step ran out of time and was stopped.' : (error instanceof Error ? error.message : String(error));
    const failureClass = classifyToolFailure({ status: 'error', error: message, ...(code ? { errorCode: code } : {}) }) ?? 'failed';
    emit({
      ok: false, permission: code === 'APPROVAL_REQUIRED' ? 'approval_required' : 'granted', summary: short(message),
      error: short(message, 240), verification: 'failed', failureClass,
    });
    throw error;
  }
}

function evaluateVerify<T>(input: GuardedReceiptInput<T>, result: T): VerifyVerdict {
  if (!input.verify) return undefined;
  try {
    const checked = input.verify(result);
    return typeof checked === 'boolean' ? { verified: checked } : checked;
  } catch (error) {
    return { verified: false, detail: error instanceof Error ? error.message : String(error) };
  }
}

/** Runs one guarded step and always emits a receipt, including when permission, approval or verification fails. */
export async function runWithReceipt<T>(input: GuardedReceiptInput<T>): Promise<{ result?: T; receipt: LongToolReceipt }> {
  const now = input.now ?? Date.now;
  const startedAt = now();
  const argsHash = receiptHash(input.args);
  const precondition = await preconditionText(input);
  const base = {
    actor: input.actor ?? 'user', idempotencyKey: input.idempotencyKey ?? `${input.tool}:${argsHash}`,
    rollback: input.rollback ?? rollbackHint(input.tool), ...(precondition ? { precondition } : {}),
  };
  const emit: EmitFn = (partial) => {
    const receipt: LongToolReceipt = { tool: input.tool, argsHash, startedAt, finishedAt: now(), ...base, ...partial };
    input.onReceipt?.(receipt);
    return receipt;
  };
  assertAllowed(input, emit);
  const result = await runWithTimeout(input, emit);
  const summary = input.summarize ? input.summarize(result) : 'Step finished.';
  const verdict = evaluateVerify(input, result);
  const observedEffect = verdict?.observedEffect ? short(verdict.observedEffect, 240) : short(summary);
  if (verdict && !verdict.verified) {
    const detail = verdict.detail || 'The step finished, but its expected result was not observed.';
    const receipt = emit({
      ok: false, permission: 'granted', summary: short(detail), error: short(detail, 240), resultHash: receiptHash(result), observedEffect,
      verification: 'failed', failureClass: classifyToolFailure({ status: 'error', error: detail }) ?? 'failed',
    });
    throw Object.assign(new LongRunPermissionError(detail, 'OUTCOME_NOT_VERIFIED'), { receipt });
  }
  const receipt = emit({
    ok: true, permission: 'granted', summary: short(summary), resultHash: receiptHash(result),
    observedEffect, verification: verdict ? 'verified' : 'unverified',
  });
  return { result, receipt };
}

/** Deterministic receipt for a long-run engine step (document read or model call). */
export function longRunStepReceipt(input: {
  tool: 'read_document' | 'model_summary' | 'model_closing_pass';
  unitId: string;
  ok: boolean;
  output?: string;
  error?: string;
  startedAt: number;
  finishedAt: number;
}): LongToolReceipt {
  const base = { tool: input.tool, argsHash: receiptHash({ unitId: input.unitId, tool: input.tool }), startedAt: input.startedAt, finishedAt: input.finishedAt };
  const verification: ReceiptVerification = input.ok ? 'not-applicable' : 'failed';
  if (input.ok) {
    const output = input.output ?? '';
    return { ...base, ok: true, permission: 'granted', resultHash: receiptHash(output), summary: `${input.tool} finished (${output.length} characters).`, verification };
  }
  const error = short(input.error || 'Step failed.', 240);
  return { ...base, ok: false, permission: 'granted', summary: error, error, verification };
}
