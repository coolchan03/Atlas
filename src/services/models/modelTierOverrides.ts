/**
 * Saved manual model tier overrides. A person can correct a wrong automatic tier; the
 * override applies at once and is kept across restarts. Keys are model ids (or file paths).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { setSessionModelTierOverride, type ModelTier } from './modelProfile';

export const MODEL_TIER_OVERRIDES_KEY = 'atlas-model-tier-overrides';
const VALID: readonly ModelTier[] = ['tiny', 'small', 'standard'];
const isTier = (value: unknown): value is ModelTier => typeof value === 'string' && VALID.includes(value as ModelTier);

export interface ModelTierOverrideState {
  overrides: Record<string, ModelTier>;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setOverride: (key: string, tier: ModelTier | null) => Promise<void>;
  clearOverrides: () => Promise<void>;
}

/** Reads saved JSON and keeps only valid model tier entries. Pure. */
export function parseModelTierOverrides(raw: string | null): Record<string, ModelTier> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, ModelTier> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (key.trim() && isTier(value)) out[key.trim()] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function applyToSession(overrides: Record<string, ModelTier>): void {
  for (const [key, tier] of Object.entries(overrides)) setSessionModelTierOverride(key, tier);
}

async function save(overrides: Record<string, ModelTier>): Promise<void> {
  try {
    await AsyncStorage.setItem(MODEL_TIER_OVERRIDES_KEY, JSON.stringify(overrides));
  } catch {
    // The override still works for this session when storage is unavailable.
  }
}

export const useModelTierOverrides = create<ModelTierOverrideState>((set, get) => ({
  overrides: {},
  hydrated: false,
  hydrate: async () => {
    if (get().hydrated) return;
    let stored: Record<string, ModelTier> = {};
    try {
      stored = parseModelTierOverrides(await AsyncStorage.getItem(MODEL_TIER_OVERRIDES_KEY));
    } catch {
      stored = {};
    }
    applyToSession(stored);
    set({ overrides: { ...stored, ...get().overrides }, hydrated: true });
  },
  setOverride: async (key: string, tier: ModelTier | null) => {
    const clean = key.trim();
    if (!clean) return;
    const next = { ...get().overrides };
    if (tier === null) delete next[clean];
    else next[clean] = tier;
    setSessionModelTierOverride(clean, tier);
    set({ overrides: next });
    await save(next);
  },
  clearOverrides: async () => {
    for (const key of Object.keys(get().overrides)) setSessionModelTierOverride(key, null);
    set({ overrides: {} });
    try {
      await AsyncStorage.removeItem(MODEL_TIER_OVERRIDES_KEY);
    } catch {
      // Already cleared for this session.
    }
  },
}));

/** Loads saved overrides into the live session. Call once during app start. */
export async function hydrateModelTierOverrides(): Promise<void> {
  await useModelTierOverrides.getState().hydrate();
}
