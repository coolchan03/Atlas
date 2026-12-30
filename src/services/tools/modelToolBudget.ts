/**
 * Local model tool budget (audit W04, NBUG-08). Tiny (<1B) and small (1-2B) models lose quality
 * and speed when many tool schemas are sent. The tier comes from modelProfile: an explicit
 * override, then GGUF metadata, then a measured profile, then a name/file-name guess, then file size.
 * Remote models are capped by the same evidence when their size is known (metadata, measured profile, name or
 * override); only an unknown remote model keeps the full standard budget. The tier only trims tool descriptions;
 * permission gates stay separate.
 */
import {
  getSessionModelTierOverride, modelProfileKey, resolveModelProfile, setSessionModelTierOverride,
  type ModelProfileInput, type ModelTier,
} from '../models/modelProfile';

export type { ModelTier } from '../models/modelProfile';

export interface LocalModelLike extends ModelProfileInput {}

export interface ModelToolBudget {
  tier: ModelTier;
  /** Most built-in tools offered in an ordinary turn. */
  maxTools: number;
  /** Most tool calls one turn may run. */
  maxCalls: number;
  /** Full Agent Mode planning and background consent only for standard models. */
  allowAgentMode: boolean;
  /** Extra system notes and long agent instructions stay out of compact models. */
  compactPrompt: boolean;
}

const TINY_SAFE_EXPLICIT_TOOLS = new Set([
  'calculator', 'get_current_datetime', 'get_device_info', 'random_number', 'roll_dice',
  'study_math', 'analysis', 'test_hypothesis', 'science_data', 'public_data', 'find_image', 'web_search', 'read_url', 'read_file', 'list_files', 'search_code',
  'search_knowledge_base', 'read_attached_document', 'check_writing_style',
]);

const BUDGETS: Record<ModelTier, ModelToolBudget> = {
  tiny: { tier: 'tiny', maxTools: 0, maxCalls: 0, allowAgentMode: false, compactPrompt: true },
  small: { tier: 'small', maxTools: 3, maxCalls: 3, allowAgentMode: false, compactPrompt: true },
  standard: { tier: 'standard', maxTools: Number.POSITIVE_INFINITY, maxCalls: Number.POSITIVE_INFINITY, allowAgentMode: true, compactPrompt: false },
};

/** Parameter count in billions from metadata, measured profile, or a name; null when no count is known. Pure. */
export function parameterBillionsForModel(model: LocalModelLike | null | undefined): number | null {
  return resolveModelProfile(model).parameterBillions ?? null;
}

/** Tiny below 1B, small from 1B through 2B, standard above 2B. */
export function modelTierFor(model: LocalModelLike | null | undefined, remote = false, override?: ModelTier | null): ModelTier {
  return resolveModelProfile(model, { remote, override }).tier;
}

/** Full evidence behind the tier choice, including warnings for name guesses and user overrides. */
export function modelTierResolution(model: LocalModelLike | null | undefined, remote = false) {
  return resolveModelProfile(model, { remote });
}

/** Budget values for a tier. Pure. */
export function budgetForTier(tier: ModelTier): ModelToolBudget {
  return BUDGETS[tier];
}

/** Sets a session tier override for one model key, or clears it with null. */
export function setModelTierOverride(modelOrKey: LocalModelLike | string | null | undefined, tier: ModelTier | null): void {
  const key = typeof modelOrKey === 'string' ? modelOrKey.trim() : modelProfileKey(modelOrKey);
  if (key) setSessionModelTierOverride(key, tier);
}

export function getModelTierOverride(modelOrKey: LocalModelLike | string | null | undefined): ModelTier | null {
  const key = typeof modelOrKey === 'string' ? modelOrKey.trim() : modelProfileKey(modelOrKey);
  return key ? getSessionModelTierOverride(key) : null;
}

/**
 * Limit the tools for a local model. Tiny gets no tools in ordinary chat, or one safe simple
 * tool when the person calls it explicitly. Small keeps at most three tools. Remote and
 * standard models keep their candidate tools unchanged. This never adds a tool and never
 * changes permission checks. Pure apart from session overrides.
 */
export function limitToolsForModel(input: {
  tools: readonly string[];
  model?: LocalModelLike | null;
  remote?: boolean;
  explicitToolId?: string;
  tierOverride?: ModelTier | null;
}): { tools: string[]; tier: ModelTier; budget: ModelToolBudget } {
  const tier = modelTierFor(input.model, input.remote, input.tierOverride);
  const budget = budgetForTier(tier);
  const tools = Array.from(new Set(input.tools));
  if (tier === 'standard') return { tools, tier, budget };
  if (tier === 'tiny') {
    const explicit = input.explicitToolId;
    if (explicit && TINY_SAFE_EXPLICIT_TOOLS.has(explicit) && tools.includes(explicit)) {
      return { tools: [explicit], tier, budget: { ...budget, maxTools: 1, maxCalls: 2 } };
    }
    return { tools: [], tier, budget };
  }
  const ordered = input.explicitToolId && tools.includes(input.explicitToolId)
    ? [input.explicitToolId, ...tools.filter((id) => id !== input.explicitToolId)]
    : tools;
  return { tools: ordered.slice(0, budget.maxTools), tier, budget };
}

/** Short system note for tiny models so they answer the person instead of looking for a tool. Pure. */
export function compactModelNote(tier: ModelTier): string {
  if (tier !== 'tiny') return '';
  return '\n\nAnswer the person directly in plain language. Keep the reply short. Do not mention tools unless the person asks.';
}

/** True when a tiny model may run a tool the person named explicitly. Pure. */
export function tinyModelAllowsExplicitTool(toolId: string | undefined): boolean {
  return !!toolId && TINY_SAFE_EXPLICIT_TOOLS.has(toolId);
}
