/**
 * Model capability profiles for prompt and tool load. The user-facing names are neutral: Limited, Balanced, Expanded
 * and Custom. The automatic choice uses the existing model tier evidence (metadata first, never the name alone), and
 * the person can override it per model based on real performance.
 */
import { create } from 'zustand';
import { modelProfileKey, resolveModelProfile, type ModelProfileInput, type ModelTier } from './modelProfile';
import { setSessionModelTierOverride } from './modelProfile';

export type CapabilityProfile = 'limited' | 'balanced' | 'expanded' | 'custom';
export type CapabilityBase = 'limited' | 'balanced' | 'expanded';
export type ToolAccessPolicy = 'essential' | 'relevant' | 'broad';

export interface CustomCapabilitySettings {
  base: CapabilityBase;
  contextBudget?: number;
  maxTools?: number;
  toolAccess?: ToolAccessPolicy;
}

export interface StoredCapabilityProfile extends CustomCapabilitySettings {
  profile: CapabilityProfile;
}

export interface CapabilityResolution {
  key: string | null;
  profile: CapabilityProfile;
  base: CapabilityBase;
  label: string;
  source: string;
  maxTools: number;
  contextBudget: number | null;
  toolAccess: ToolAccessPolicy;
  promptStyle: 'short' | 'concise' | 'rich';
  maxWorkers: number;
  warnings: string[];
  custom: boolean;
}

export const CAPABILITY_LABELS: Record<CapabilityProfile, string> = {
  limited: 'Limited', balanced: 'Balanced', expanded: 'Expanded', custom: 'Custom',
};

export const CAPABILITY_HELP: Record<CapabilityProfile, string> = {
  limited: 'Short instructions, essential context, and only the smallest useful tool set.',
  balanced: 'Concise instructions and only the tools likely needed for this turn.',
  expanded: 'Richer instructions and a broader relevant tool set. Irrelevant tools stay out.',
  custom: 'Set the base profile, context budget, tool limit and tool access for this model.',
};

const BASE_FOR_TIER: Record<ModelTier, CapabilityBase> = { tiny: 'limited', small: 'balanced', standard: 'expanded' };
export const TIER_FOR_BASE: Record<CapabilityBase, ModelTier> = { limited: 'tiny', balanced: 'small', expanded: 'standard' };

export const CONTEXT_LIMITS = { min: 1024, max: 131072 };
export const MAX_TOOLS_LIMITS = { min: 0, max: 64 };

const BASE_BUDGETS: Record<CapabilityBase, { maxTools: number; contextBudget: number | null; toolAccess: ToolAccessPolicy; promptStyle: 'short' | 'concise' | 'rich'; maxWorkers: number }> = {
  limited: { maxTools: 0, contextBudget: 2048, toolAccess: 'essential', promptStyle: 'short', maxWorkers: 1 },
  balanced: { maxTools: 3, contextBudget: 6144, toolAccess: 'relevant', promptStyle: 'concise', maxWorkers: 1 },
  expanded: { maxTools: Number.POSITIVE_INFINITY, contextBudget: null, toolAccess: 'relevant', promptStyle: 'rich', maxWorkers: 3 },
};

const BASES: readonly CapabilityBase[] = ['limited', 'balanced', 'expanded'];
const PROFILES: readonly CapabilityProfile[] = ['limited', 'balanced', 'expanded', 'custom'];
const ACCESS: readonly ToolAccessPolicy[] = ['essential', 'relevant', 'broad'];
const isBase = (value: unknown): value is CapabilityBase => typeof value === 'string' && BASES.includes(value as CapabilityBase);
const isProfile = (value: unknown): value is CapabilityProfile => typeof value === 'string' && PROFILES.includes(value as CapabilityProfile);
const isAccess = (value: unknown): value is ToolAccessPolicy => typeof value === 'string' && ACCESS.includes(value as ToolAccessPolicy);

function clampInt(value: unknown, min: number, max: number): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Reads a saved custom profile safely, dropping invalid values. Pure. */
export function parseCapabilityProfiles(raw: string | null): Record<string, StoredCapabilityProfile> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, StoredCapabilityProfile> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!key.trim() || !value || typeof value !== 'object' || Array.isArray(value)) continue;
      const item = value as Record<string, unknown>;
      const profile = isProfile(item.profile) ? item.profile : 'custom';
      const base = isBase(item.base) ? item.base : 'balanced';
      const contextBudget = clampInt(item.contextBudget, CONTEXT_LIMITS.min, CONTEXT_LIMITS.max);
      const maxTools = clampInt(item.maxTools, MAX_TOOLS_LIMITS.min, MAX_TOOLS_LIMITS.max);
      out[key.trim()] = {
        profile, base,
        ...(contextBudget !== undefined ? { contextBudget } : {}),
        ...(maxTools !== undefined ? { maxTools } : {}),
        ...(isAccess(item.toolAccess) ? { toolAccess: item.toolAccess } : {}),
      };
    }
    return out;
  } catch { return {}; }
}

const STORAGE_KEY = 'atlas-model-capability-profiles';

interface CapabilityState {
  profiles: Record<string, StoredCapabilityProfile>;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setProfile: (key: string, profile: CapabilityProfile | null, custom?: Partial<CustomCapabilitySettings>) => Promise<void>;
  clear: () => Promise<void>;
}

async function persist(profiles: Record<string, StoredCapabilityProfile>): Promise<void> {
  try {
    const AsyncStorage = require('@react-native-async-storage/async-storage').default;
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
  } catch { /* the profile still works for this session */ }
}

export const useModelCapabilityProfiles = create<CapabilityState>((set, get) => ({
  profiles: {},
  hydrated: false,
  hydrate: async () => {
    if (get().hydrated) return;
    let stored: Record<string, StoredCapabilityProfile> = {};
    try {
      const AsyncStorage = require('@react-native-async-storage/async-storage').default;
      stored = parseCapabilityProfiles(await AsyncStorage.getItem(STORAGE_KEY));
    } catch { stored = {}; }
    // Apply the saved tier so every existing tool-budget reader agrees with the profile.
    for (const [key, value] of Object.entries(stored)) setSessionModelTierOverride(key, TIER_FOR_BASE[value.base]);
    set({ profiles: { ...stored, ...get().profiles }, hydrated: true });
  },
  setProfile: async (key, profile, custom = {}) => {
    const clean = key.trim();
    if (!clean) return;
    const next = { ...get().profiles };
    if (profile === null) {
      delete next[clean];
      setSessionModelTierOverride(clean, null);
    } else {
      const previous = next[clean];
      const base = isBase(custom.base) ? custom.base : previous?.base ?? 'balanced';
      const contextBudget = clampInt(custom.contextBudget ?? previous?.contextBudget, CONTEXT_LIMITS.min, CONTEXT_LIMITS.max);
      const maxTools = clampInt(custom.maxTools ?? previous?.maxTools, MAX_TOOLS_LIMITS.min, MAX_TOOLS_LIMITS.max);
      const toolAccess = isAccess(custom.toolAccess) ? custom.toolAccess : previous?.toolAccess;
      const stored: StoredCapabilityProfile = {
        profile, base,
        ...(contextBudget !== undefined ? { contextBudget } : {}),
        ...(maxTools !== undefined ? { maxTools } : {}),
        ...(toolAccess ? { toolAccess } : {}),
      };
      next[clean] = stored;
      setSessionModelTierOverride(clean, TIER_FOR_BASE[base]);
    }
    set({ profiles: next });
    await persist(next);
  },
  clear: async () => {
    for (const key of Object.keys(get().profiles)) setSessionModelTierOverride(key, null);
    set({ profiles: {} });
    try {
      const AsyncStorage = require('@react-native-async-storage/async-storage').default;
      await AsyncStorage.removeItem(STORAGE_KEY);
    } catch { /* already cleared */ }
  },
}));

/** Resolves the effective capability profile for a model. Pure apart from the saved profile store and tier override. */
export function resolveCapabilityProfile(model: ModelProfileInput | null | undefined, remote = false): CapabilityResolution {
  const key = modelProfileKey(model);
  const stored = key ? useModelCapabilityProfiles.getState().profiles[key] : undefined;
  const tier = resolveModelProfile(model, { remote });
  const detectedBase = BASE_FOR_TIER[tier.tier];
  if (stored) {
    const base = stored.base;
    const defaults = BASE_BUDGETS[base];
    const profile = stored.profile;
    const maxTools = stored.maxTools ?? defaults.maxTools;
    const contextBudget = stored.contextBudget ?? defaults.contextBudget;
    const toolAccess = stored.toolAccess ?? defaults.toolAccess;
    return {
      key, profile, base, label: CAPABILITY_LABELS[profile], source: 'your choice',
      maxTools, contextBudget, toolAccess, promptStyle: defaults.promptStyle, maxWorkers: defaults.maxWorkers,
      warnings: tier.warnings, custom: profile === 'custom',
    };
  }
  const defaults = BASE_BUDGETS[detectedBase];
  return {
    key, profile: detectedBase, base: detectedBase, label: CAPABILITY_LABELS[detectedBase],
    source: tier.source === 'override' ? 'your choice' : tier.source === 'gguf-metadata' ? 'from model metadata' : tier.source === 'default' ? 'automatic' : 'estimated',
    maxTools: defaults.maxTools, contextBudget: defaults.contextBudget, toolAccess: defaults.toolAccess,
    promptStyle: defaults.promptStyle, maxWorkers: defaults.maxWorkers,
    warnings: tier.warnings, custom: false,
  };
}

/** Applies a custom hard tool limit without dropping a tool the person named explicitly. Pure. */
export function applyCapabilityToolLimit(tools: string[], capability: CapabilityResolution, explicitToolId?: string): string[] {
  const limit = capability.maxTools;
  if (!Number.isFinite(limit)) return tools;
  const max = Math.max(0, Math.floor(limit));
  if (tools.length <= max) return tools;
  if (explicitToolId && tools.includes(explicitToolId)) {
    if (max === 0) return [explicitToolId];
    return [explicitToolId, ...tools.filter((t) => t !== explicitToolId)].slice(0, max);
  }
  return tools.slice(0, max);
}

const ESSENTIAL_TOOLS = new Set([
  'calculator', 'get_current_datetime', 'get_device_info', 'search_knowledge_base',
  'coding_task', 'create_web_page', 'search_code', 'list_files', 'run_checks',
]);

/** Keeps only the simplest reliable tools for a limited or essential-only profile. Pure. */
export function filterToolsByAccess(tools: string[], capability: CapabilityResolution, explicitToolId?: string): string[] {
  if (capability.toolAccess === 'broad') return tools;
  if (capability.toolAccess === 'relevant') return tools;
  return tools.filter((t) => ESSENTIAL_TOOLS.has(t) || t === explicitToolId);
}

/** Short system note that tells the model how much to explain and plan for this profile. Pure. */
export function capabilityNote(capability: CapabilityResolution): string {
  if (capability.promptStyle === 'short') {
    return 'Keep the answer short and direct. Use one simple step at a time. Do not mention tools unless the person asks.';
  }
  if (capability.promptStyle === 'concise') return 'Keep the answer concise. Use only the context and tools needed for this request.';
  return 'You may add a little more detail when it helps the person decide. Explain trade-offs briefly, and keep the answer focused.';
}

/** Puts the tools a coding turn needs first, so a small tool budget never keeps unhelpful ones instead. Pure. */
export function prioritizeToolsForTurn(tools: string[], options: { codingChat?: boolean; message?: string } = {}): string[] {
  if (!options.codingChat) return tools;
  const website = /\b(website|web site|web ?page|webpage|html|landing page|news site|site)\b/i.test(options.message ?? '');
  const preferred = website
    ? ['create_web_page', 'coding_task', 'search_code', 'list_files', 'run_checks', 'run_shell']
    : ['coding_task', 'search_code', 'create_web_page', 'list_files', 'run_checks', 'run_shell'];
  return [...preferred.filter((id) => tools.includes(id)), ...tools.filter((id) => !preferred.includes(id))];
}

/** The one simplest coding tool to keep when a limited profile would otherwise leave none. Pure. */
export function essentialCodingTool(message: string, tools: string[]): string | null {
  const website = /\b(website|web site|web ?page|webpage|html|landing page|news site|site)\b/i.test(message);
  const order = website ? ['create_web_page', 'coding_task', 'search_code'] : ['coding_task', 'create_web_page', 'search_code'];
  return order.find((id) => tools.includes(id)) ?? null;
}

/** Labels for the Models hub. Neutral words, not model names or parameter-count guesses. */
export const CAPABILITY_CHOICES: ReadonlyArray<readonly [string, CapabilityProfile | null]> = [
  ['Auto', null], ['Limited', 'limited'], ['Balanced', 'balanced'], ['Expanded', 'expanded'], ['Custom', 'custom'],
];
