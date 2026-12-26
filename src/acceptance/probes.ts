/**
 * Harmless representative probes with typed results and independent postconditions (audit A03).
 * Tools without a registered probe and skills without a supplied action fail closed as blocked. No probe sends,
 * writes user files, calls a paid service or changes settings.
 */
import type { ParsedSkill } from '../skills/parseSkill';
import { evaluateSkillHealth } from '../skills/skillHealth';
import type { SkillRuntime } from '../skills/skillCapabilities';
import type {
  AcceptanceKind, PostconditionCheck, ProbeDefinition, ReadinessReceipt, ReceiptStatus, TypedActionResult,
} from './types';

export const ACCEPTANCE_TOOL_PROBES: Readonly<Record<string, { toolId: string; action: string; args: Record<string, unknown>; expectedType: string; postcondition: PostconditionCheck }>> = {
  calculator: {
    toolId: 'calculator', action: 'Evaluate 2 + 2', args: { expression: '2 + 2' }, expectedType: 'string',
    postcondition: {
      id: 'calculator-sum', description: 'The calculator result must equal 4.',
      verify: (result) => {
        if (result.type !== 'string' || typeof result.value !== 'string') {
          return { passed: false, detail: `Expected a string result, got ${result.type}.` };
        }
        const match = /(?:=)\s*(-?\d+(?:\.\d+)?)\s*$/.exec(result.value.trim());
        const passed = !!match && Number(match[1]) === 4;
        return { passed, detail: passed ? `Independent check read the value ${match?.[1]} and confirmed it equals 4.` : `The result "${result.value.slice(0, 80)}" does not end with = 4.` };
      },
    },
  },
  get_current_datetime: {
    toolId: 'get_current_datetime', action: 'Read the current date and time', args: {}, expectedType: 'string',
    postcondition: {
      id: 'datetime-iso', description: 'The result must contain a valid ISO 8601 time between 2000 and 2100.',
      verify: (result) => {
        if (result.type !== 'string' || typeof result.value !== 'string') {
          return { passed: false, detail: `Expected a string result, got ${result.type}.` };
        }
        const match = /ISO 8601:\s*(\S+)/i.exec(result.value);
        const time = match ? Date.parse(match[1]) : NaN;
        const passed = Number.isFinite(time) && new Date(time).getUTCFullYear() >= 2000 && new Date(time).getUTCFullYear() <= 2100;
        return { passed, detail: passed ? `Independent parser accepted ${match?.[1]}.` : 'No valid ISO 8601 timestamp was found in the result.' };
      },
    },
  },
};

export type ProbeExecutor = (input: { toolId: string; args: Record<string, unknown>; signal?: AbortSignal }) => Promise<TypedActionResult>;

/** Builds a safe tool probe. Unknown or undocumented tools return undefined so the caller fails closed. */
export function buildToolProbe(input: { toolId: string; execute: ProbeExecutor }): ProbeDefinition | undefined {
  const spec = ACCEPTANCE_TOOL_PROBES[input.toolId];
  if (!spec) return undefined;
  return {
    id: `tool:${spec.toolId}:${spec.postcondition.id}`,
    kind: 'tool', targetId: spec.toolId, action: spec.action, harmless: true,
    expectedType: spec.expectedType, args: { ...spec.args }, postcondition: spec.postcondition,
    run: (signal) => input.execute({ toolId: spec.toolId, args: { ...spec.args }, signal }),
  };
}

let sequence = 0;
const nextId = (kind: AcceptanceKind, targetId: string): string => {
  sequence += 1;
  return `${kind}:${targetId}:${Date.now().toString(36)}:${sequence.toString(36)}`;
};
const nowIso = (): string => new Date().toISOString();
const summarize = (value: unknown): string => {
  if (typeof value === 'string') return value.slice(0, 160);
  try { return JSON.stringify(value).slice(0, 160); } catch { return String(value).slice(0, 160); }
};

function receipt(input: {
  kind: AcceptanceKind; targetId: string; action: string; status: ReceiptStatus; startedAt: string; finishedAt: string;
  postcondition: ReadinessReceipt['postcondition']; result?: TypedActionResult; error?: string; cancelled?: boolean; executed: boolean; note: string;
}): ReadinessReceipt {
  const { kind, targetId, action, status, startedAt, finishedAt, postcondition, result, error, cancelled, executed, note } = input;
  return {
    version: 1, id: nextId(kind, targetId), kind, targetId, action, startedAt, finishedAt, status,
    ...(result?.type ? { resultType: result.type } : {}),
    ...(result && result.ok ? { resultSummary: summarize(result.value) } : {}),
    ...(error ? { error } : {}),
    cancelled: cancelled === true,
    postcondition, evidence: { executed, note },
  };
}

/** A receipt that records why nothing ran. It is never a pass. */
export function blockedReceipt(input: { kind: AcceptanceKind; targetId: string; action: string; reason: string }): ReadinessReceipt {
  const at = nowIso();
  return receipt({
    kind: input.kind, targetId: input.targetId, action: input.action, status: 'blocked', startedAt: at, finishedAt: at,
    postcondition: { id: 'not-run', description: 'The harmless action did not run.', passed: false, detail: input.reason },
    error: input.reason, executed: false, note: `Blocked: ${input.reason}`,
  });
}

/** A recipe-only skill has no executable action. This receipt is explicitly not applicable, not a pass. */
export function notApplicableReceipt(input: { kind: AcceptanceKind; targetId: string; action: string; reason: string }): ReadinessReceipt {
  const at = nowIso();
  return receipt({
    kind: input.kind, targetId: input.targetId, action: input.action, status: 'not-applicable', startedAt: at, finishedAt: at,
    postcondition: { id: 'not-applicable', description: 'This item has no executable action to test.', passed: true, detail: input.reason },
    executed: false, note: reasonText(input.reason),
  });
}
const reasonText = (value: string): string => `Not applicable: ${value}`;

/**
 * Runs a probe and records an evidence receipt. Pass requires: not cancelled, ok result, the expected result type,
 * and a passing independent postcondition. Any failure is recorded as fail, never pass.
 */
export async function runProbe(probe: ProbeDefinition, options: { signal?: AbortSignal } = {}): Promise<ReadinessReceipt> {
  const startedAt = nowIso();
  const fail = (input: { action: string; reason: string; cancelled?: boolean; result?: TypedActionResult }) => receipt({
    kind: probe.kind, targetId: probe.targetId, action: probe.action, status: 'fail', startedAt, finishedAt: nowIso(),
    postcondition: { id: probe.postcondition.id, description: probe.postcondition.description, passed: false, detail: input.reason },
    result: input.result, error: input.reason, cancelled: input.cancelled, executed: true,
    note: input.cancelled ? 'Cancelled; no pass is claimed.' : `Failed: ${input.reason}`,
  });
  if (options.signal?.aborted) return fail({ action: probe.action, reason: 'Cancelled before the action ran.', cancelled: true });
  let result: TypedActionResult;
  try {
    result = await probe.run(options.signal);
  } catch (error) {
    return fail({ action: probe.action, reason: error instanceof Error ? error.message : String(error) });
  }
  if (options.signal?.aborted) return fail({ action: probe.action, reason: 'Cancelled while the action ran.', cancelled: true, result });
  if (!result || typeof result !== 'object' || typeof result.ok !== 'boolean' || typeof result.type !== 'string') {
    return fail({ action: probe.action, reason: 'The action did not return a typed result.' });
  }
  if (!result.ok) return fail({ action: probe.action, reason: result.error || 'The action reported a failure.', result });
  if (result.type !== probe.expectedType) {
    return fail({ action: probe.action, reason: `Expected result type ${probe.expectedType}, got ${result.type}.`, result });
  }
  let verdict;
  try { verdict = probe.postcondition.verify(result); }
  catch (error) { verdict = { passed: false, detail: error instanceof Error ? error.message : String(error) }; }
  const finishedAt = nowIso();
  const postcondition = { id: probe.postcondition.id, description: probe.postcondition.description, passed: verdict.passed, detail: verdict.detail };
  if (!verdict.passed) {
    return receipt({
      kind: probe.kind, targetId: probe.targetId, action: probe.action, status: 'fail', startedAt, finishedAt, postcondition,
      result, error: verdict.detail, executed: true, note: `Failed postcondition: ${verdict.detail}`,
    });
  }
  return receipt({
    kind: probe.kind, targetId: probe.targetId, action: probe.action, status: 'pass', startedAt, finishedAt, postcondition,
    result, executed: true, note: `Independent postcondition passed: ${verdict.detail}`,
  });
}

export interface ToolReadinessInput { toolId: string; execute: ProbeExecutor }
/** Runs the registered harmless action for a tool. Undocumented tools fail closed. */
export async function runToolReadiness(input: ToolReadinessInput): Promise<ReadinessReceipt> {
  const probe = buildToolProbe(input);
  if (!probe) {
    return blockedReceipt({
      kind: 'tool', targetId: input.toolId, action: 'harmless representative action',
      reason: `No harmless representative action is registered for ${input.toolId}; readiness is not claimed.`,
    });
  }
  return runProbe(probe);
}

export interface SkillProbeInput {
  skill: ParsedSkill;
  runtime?: SkillRuntime;
  /** A harmless action supplied by the caller, with its independent postcondition. */
  action?: string;
  execute?: (signal?: AbortSignal) => Promise<TypedActionResult>;
  postcondition?: PostconditionCheck;
  expectedType?: string;
}

/** Runs one harmless action for a ready skill, or records an honest blocked / not-applicable receipt. */
export async function runSkillReadiness(input: SkillProbeInput): Promise<ReadinessReceipt> {
  const { skill, runtime = {} } = input;
  const health = evaluateSkillHealth(skill, runtime);
  if (health.recipeOnly) {
    return notApplicableReceipt({ kind: 'skill', targetId: skill.name, action: 'harmless representative action', reason: 'Text recipe only; no executable action exists.' });
  }
  if (health.status !== 'ready') {
    const why = health.missingText ? `Missing: ${health.missingText}. ${health.summary}` : health.summary;
    return blockedReceipt({ kind: 'skill', targetId: skill.name, action: input.action ?? 'harmless representative action', reason: why || `Skill status is ${health.status}.` });
  }
  if (!input.action || !input.execute || !input.postcondition || !input.expectedType) {
    return blockedReceipt({
      kind: 'skill', targetId: skill.name, action: input.action ?? 'harmless representative action',
      reason: 'No harmless representative action with an independent postcondition was supplied; readiness is not claimed.',
    });
  }
  const probe: ProbeDefinition = {
    id: `skill:${skill.name}:${input.postcondition.id}`, kind: 'skill', targetId: skill.name, action: input.action,
    harmless: true, expectedType: input.expectedType, args: {}, postcondition: input.postcondition, run: input.execute,
  };
  return runProbe(probe);
}
