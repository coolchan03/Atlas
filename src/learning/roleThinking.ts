/**
 * Per-role reasoning settings for Teach the AI. Each role (learner, judge, manager) keeps its own effort and token
 * budget. A backend that does not expose a per-request thinking control is reported as unsupported instead of pretending
 * the setting took effect.
 */
export type ThinkingEffort = 'off' | 'low' | 'medium' | 'high';

export interface ThinkingSetting {
  effort: ThinkingEffort;
  /** Most tokens one reply may use (including any reasoning tokens the runtime counts). */
  budgetTokens: number;
}

export interface ThinkingCapabilities {
  backend: 'llama' | 'litert' | 'unknown';
  /** True only when the runtime can apply a per-request thinking setting. */
  supported: boolean;
  /** False when support can only be checked after the model loads. */
  checked: boolean;
  reason: string;
}

export interface ThinkingRequest {
  status: 'off' | 'applied' | 'unsupported';
  applied: boolean;
  /** Passed straight to generateResponse. True means "do not run a reasoning pass". */
  disableThinking: boolean;
  maxTokens?: number;
  reasoningEffort?: ThinkingEffort;
  thinkingBudget?: number;
  reason?: string;
}

/** Options handed to the local generation service. Extra fields are reserved for runtimes that read them. */
export interface ThinkingGenerationOptions {
  disableThinking: boolean;
  maxTokens?: number;
  reasoningEffort?: ThinkingEffort;
  thinkingBudget?: number;
}

export const THINKING_EFFORTS: readonly ThinkingEffort[] = ['off', 'low', 'medium', 'high'];
export const MIN_THINKING_BUDGET = 128;
export const MAX_THINKING_BUDGET = 8192;
export const DEFAULT_THINKING_BUDGET = 1024;

export const clampThinkingBudget = (value: unknown): number => {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_THINKING_BUDGET;
  return Math.max(MIN_THINKING_BUDGET, Math.min(MAX_THINKING_BUDGET, n));
};

export const defaultThinkingSetting = (): ThinkingSetting => ({ effort: 'off', budgetTokens: DEFAULT_THINKING_BUDGET });

export function normalizeThinkingSetting(value: unknown): ThinkingSetting {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<ThinkingSetting>;
  const effort = THINKING_EFFORTS.includes(raw.effort as ThinkingEffort) ? (raw.effort as ThinkingEffort) : 'off';
  return { effort, budgetTokens: clampThinkingBudget(raw.budgetTokens ?? DEFAULT_THINKING_BUDGET) };
}

export function thinkingCapabilities(input: { engine?: string; supportsNative?: boolean }): ThinkingCapabilities {
  if (input.engine === 'litert') {
    return {
      backend: 'litert', supported: false, checked: true,
      reason: 'LiteRT models do not expose a per-role thinking control, so this role runs with thinking off.',
    };
  }
  if (input.engine === 'llama' || input.engine === 'llm') {
    if (input.supportsNative === undefined) {
      return {
        backend: 'llama', supported: false, checked: false,
        reason: 'Support is checked when this role’s model loads. If it does not support thinking, the role runs with thinking off.',
      };
    }
    if (!input.supportsNative) {
      return {
        backend: 'llama', supported: false, checked: true,
        reason: 'The loaded model does not support a separate thinking mode, so this role runs with thinking off.',
      };
    }
    return { backend: 'llama', supported: true, checked: true, reason: 'The loaded model supports native thinking.' };
  }
  return {
    backend: 'unknown', supported: false, checked: false,
    reason: 'Support is checked when this role’s model loads.',
  };
}

/** Decide what one role should send. Unsupported requests fail closed: thinking stays off and the reason is kept. */
export function resolveThinkingRequest(setting: unknown, caps: ThinkingCapabilities): ThinkingRequest {
  const normalized = normalizeThinkingSetting(setting);
  if (normalized.effort === 'off') return { status: 'off', applied: false, disableThinking: true };
  if (!caps.supported) {
    return { status: 'unsupported', applied: false, disableThinking: true, reason: caps.reason };
  }
  return {
    status: 'applied', applied: true, disableThinking: false,
    maxTokens: normalized.budgetTokens, reasoningEffort: normalized.effort, thinkingBudget: normalized.budgetTokens,
  };
}

/** The exact options object passed to llmService.generateResponse for one role. */
export function thinkingGenerationOptions(request: ThinkingRequest): ThinkingGenerationOptions {
  const options: ThinkingGenerationOptions = { disableThinking: request.disableThinking };
  if (request.status === 'applied') {
    options.maxTokens = request.maxTokens;
    options.reasoningEffort = request.reasoningEffort;
    options.thinkingBudget = request.thinkingBudget;
  }
  return options;
}
