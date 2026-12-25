/**
 * Structured receipts for long-run tool and model steps. A receipt records the tool, an arguments hash, result hash or
 * error, permission state and time window. It never stores raw secrets or document text. Pure helpers so failures,
 * timeouts, revoked permission and approval requirements are tested without a device.
 */
export type ReceiptPermission = 'granted' | 'revoked' | 'approval_required';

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
}

export class LongRunPermissionError extends Error {
  code: string;
  constructor(message: string, code: string) { super(message); this.code = code; }
}

/** Runs one guarded step and always emits a receipt, including when permission or approval fails. */
export async function runWithReceipt<T>(input: GuardedReceiptInput<T>): Promise<{ result?: T; receipt: LongToolReceipt }> {
  const now = input.now ?? Date.now;
  const startedAt = now();
  const argsHash = receiptHash(input.args);
  const emit = (partial: Omit<LongToolReceipt, 'tool' | 'argsHash' | 'startedAt' | 'finishedAt'>): LongToolReceipt => {
    const receipt: LongToolReceipt = { tool: input.tool, argsHash, startedAt, finishedAt: now(), ...partial };
    input.onReceipt?.(receipt);
    return receipt;
  };
  if (!input.permission()) {
    const receipt = emit({ ok: false, permission: 'revoked', summary: 'Permission was revoked.', error: 'Permission was revoked before this step ran.' });
    throw Object.assign(new LongRunPermissionError('Permission was revoked before this step ran.', 'PERMISSION_REVOKED'), { receipt });
  }
  if (input.irreversible && input.approval && input.approval() !== true) {
    const receipt = emit({ ok: false, permission: 'approval_required', summary: 'Waiting for human approval.', error: 'This action needs the person\'s approval before it runs.' });
    throw Object.assign(new LongRunPermissionError('This action needs the person\'s approval before it runs.', 'APPROVAL_REQUIRED'), { receipt });
  }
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
    const summary = input.summarize ? input.summarize(result) : 'Step finished.';
    const receipt = emit({ ok: true, permission: 'granted', summary: short(summary), resultHash: receiptHash(result) });
    return { result, receipt };
  } catch (error) {
    if (timer) clearTimeout(timer);
    const code = (error as { code?: string })?.code;
    const message = timedOut ? 'The step ran out of time and was stopped.' : (error instanceof Error ? error.message : String(error));
    emit({ ok: false, permission: 'granted', summary: short(message), error: short(message, 240), ...(code === 'APPROVAL_REQUIRED' ? { permission: 'approval_required' as const } : {}) });
    throw error;
  }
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
  if (input.ok) {
    const output = input.output ?? '';
    return { ...base, ok: true, permission: 'granted', resultHash: receiptHash(output), summary: `${input.tool} finished (${output.length} characters).` };
  }
  const error = short(input.error || 'Step failed.', 240);
  return { ...base, ok: false, permission: 'granted', summary: error, error };
}
