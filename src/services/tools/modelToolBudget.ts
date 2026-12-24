/**
 * Local model tool budget (audit W04). Tiny (<1B) and small (1-2B) models lose quality
 * and speed when many tool schemas are sent. This pure module reads the parameter count
 * from the model name or file name (and uses the file size only when no count is present),
 * then limits which tools reach the model. Remote models are never capped.
 */
export type ModelTier = 'tiny' | 'small' | 'standard';

export interface LocalModelLike {
  id?: string;
  name?: string;
  fileName?: string;
  filePath?: string;
  fileSize?: number;
}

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
  'study_math', 'science_data', 'find_image', 'web_search', 'read_url', 'read_file', 'list_files', 'search_code',
  'search_knowledge_base', 'read_attached_document', 'check_writing_style',
]);

const BUDGETS: Record<ModelTier, ModelToolBudget> = {
  tiny: { tier: 'tiny', maxTools: 0, maxCalls: 0, allowAgentMode: false, compactPrompt: true },
  small: { tier: 'small', maxTools: 3, maxCalls: 3, allowAgentMode: false, compactPrompt: true },
  standard: { tier: 'standard', maxTools: Number.POSITIVE_INFINITY, maxCalls: Number.POSITIVE_INFINITY, allowAgentMode: true, compactPrompt: false },
};

const SIZE_TOKEN = /(?:^|[^a-z0-9])(\d+(?:\.\d+)?)\s*([bm])(?![a-z])/gi;
const EFFECTIVE_TINY = /\be(\d+(?:\.\d+)?)b\b/i;

function sizeFromText(text: string): number | null {
  SIZE_TOKEN.lastIndex = 0;
  const match = SIZE_TOKEN.exec(text);
  if (match) {
    const amount = Number(match[1]);
    if (Number.isFinite(amount) && amount > 0) return match[2].toLowerCase() === 'm' ? amount / 1000 : amount;
  }
  const effective = EFFECTIVE_TINY.exec(text);
  if (effective) {
    const amount = Number(effective[1]);
    if (Number.isFinite(amount) && amount > 0) return amount;
  }
  return null;
}

/** Parameter count in billions, or null when the model metadata does not name one. Pure. */
export function parameterBillionsForModel(model: LocalModelLike | null | undefined): number | null {
  if (!model) return null;
  const text = [model.name, model.id, model.fileName, model.filePath].filter(Boolean).join(' ');
  return sizeFromText(text);
}

/** Tiny below 1B, small from 1B through 2B, standard above 2B. Uses file size only as a fallback. Pure. */
export function modelTierFor(model: LocalModelLike | null | undefined, remote = false): ModelTier {
  if (remote || !model) return 'standard';
  const billions = parameterBillionsForModel(model);
  if (billions !== null) {
    if (billions < 1) return 'tiny';
    if (billions <= 2) return 'small';
    return 'standard';
  }
  const size = model.fileSize;
  if (typeof size === 'number' && Number.isFinite(size) && size > 0) {
    if (size <= 850_000_000) return 'tiny';
    if (size <= 2_400_000_000) return 'small';
  }
  return 'standard';
}

/** Budget values for a tier. Pure. */
export function budgetForTier(tier: ModelTier): ModelToolBudget {
  return BUDGETS[tier];
}

/**
 * Limit the tools for a local model. Tiny gets no tools in ordinary chat, or one safe simple
 * tool when the person calls it explicitly. Small keeps at most three tools. Remote and
 * standard models keep their tools unchanged. Pure.
 */
export function limitToolsForModel(input: {
  tools: readonly string[];
  model?: LocalModelLike | null;
  remote?: boolean;
  explicitToolId?: string;
}): { tools: string[]; tier: ModelTier; budget: ModelToolBudget } {
  const tier = modelTierFor(input.model, input.remote);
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
