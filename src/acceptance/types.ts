/**
 * Acceptance receipt types (audit A03). A readiness claim needs more than a listed tool or skill: run one harmless
 * representative action, check the typed result with an independent postcondition, and record an evidence receipt.
 * A missing action, wrong type or failed postcondition never produces a pass.
 */
export type AcceptanceKind = 'tool' | 'skill';
export type ReceiptStatus = 'pass' | 'fail' | 'blocked' | 'not-applicable';

/** The typed result a probe returns. `type` lets the postcondition reject an unexpected shape. */
export interface TypedActionResult<T = unknown> {
  ok: boolean;
  type: string;
  value?: T;
  error?: string;
}

export interface PostconditionVerdict { passed: boolean; detail: string }
export interface PostconditionCheck {
  id: string;
  description: string;
  /** Checks the result independently from the code that produced it. */
  verify: (result: TypedActionResult) => PostconditionVerdict;
}

export interface ProbeDefinition {
  id: string;
  kind: AcceptanceKind;
  targetId: string;
  action: string;
  /** Probes registered here must be read-only or otherwise harmless. */
  harmless: true;
  expectedType: string;
  /** Stable, typed arguments shown in the receipt. */
  args: Record<string, unknown>;
  postcondition: PostconditionCheck;
  run: (signal?: AbortSignal) => Promise<TypedActionResult>;
}

export interface ReceiptPostcondition { id: string; description: string; passed: boolean; detail: string }

export interface ReadinessReceipt {
  version: 1;
  id: string;
  kind: AcceptanceKind;
  targetId: string;
  action: string;
  startedAt: string;
  finishedAt: string;
  status: ReceiptStatus;
  resultType?: string;
  resultSummary?: string;
  error?: string;
  cancelled: boolean;
  postcondition: ReceiptPostcondition;
  evidence: { executed: boolean; note: string };
}

export interface ReceiptStoreState {
  receipts: ReadinessReceipt[];
  record: (receipt: ReadinessReceipt) => void;
  clear: () => void;
  exportReceipts: () => string;
  latestFor: (kind: AcceptanceKind, targetId: string) => ReadinessReceipt | undefined;
}
