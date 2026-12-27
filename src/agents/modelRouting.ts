/**
 * Pick a local or remote model from measured results, not from availability alone (audit A09).
 * Measurements are collected on this device (tool success, graded task quality, latency, memory and energy).
 * A model with no measurements gets a neutral estimate and a clear limitation note, so it is never presented as proven.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface ModelCapabilityStats {
  id: string;
  name: string;
  kind: 'local' | 'remote';
  available: boolean;
  contextTokens?: number;
  /** Measured tool-call success rate, 0 to 1. */
  toolAccuracy?: number;
  /** Measured graded answer quality, 0 to 1. */
  taskQuality?: number;
  /** Memory footprint in GB. */
  memoryGb?: number;
  /** Average time to a full short answer, in milliseconds. */
  latencyMs?: number;
  /** Relative energy cost, 0 (low) to 1 (high). */
  energyScore?: number;
  /** How many measured runs are behind these figures. */
  samples?: number;
}

export interface UserModelPreferences {
  /** True when a local model should win ties and close calls. */
  preferLocal?: boolean;
  /** 0 = speed matters most, 1 = quality matters most. Default 0.5. */
  speedVsQuality?: number;
  /** Largest local model memory footprint the device should use. */
  maxMemoryGb?: number;
  /** Smallest context window the task needs. */
  minContextTokens?: number;
  allowRemote?: boolean;
  energyImportant?: boolean;
}

export interface ModelFallbackNote { id: string; reason: string }

export interface ModelRecommendation {
  chosen: ModelCapabilityStats | null;
  score: number;
  reasons: string[];
  fallbacks: ModelFallbackNote[];
  limitations: string[];
}

export interface ModelMeasurementInput {
  modelId: string;
  kind: 'local' | 'remote';
  taskQuality: number;
  toolAccuracy?: number;
  latencyMs?: number;
  memoryGb?: number;
  energyScore?: number;
}

interface MeasuredModel {
  kind: 'local' | 'remote';
  runs: number;
  taskQuality: number;
  toolRuns: number;
  toolAccuracy: number;
  latencyMs: number;
  memoryGb?: number;
  energyScore?: number;
}

interface MeasurementState {
  models: Record<string, MeasuredModel>;
  record: (input: ModelMeasurementInput) => void;
  clear: (modelId?: string) => void;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Measured results kept on this device and used by the recommender below. */
export const useModelMeasurements = create<MeasurementState>()(persist((set) => ({
  models: {},
  record: (input) => set((state) => {
    const old = state.models[input.modelId];
    const runs = (old?.runs ?? 0) + 1;
    const toolRuns = (old?.toolRuns ?? 0) + (typeof input.toolAccuracy === 'number' ? 1 : 0);
    const blend = (previous: number | undefined, next: number | undefined): number => {
      if (typeof next !== 'number') return previous ?? 0;
      return previous === undefined ? next : (previous * (runs - 1) + next) / runs;
    };
    const next: MeasuredModel = {
      kind: input.kind,
      runs,
      taskQuality: blend(old?.taskQuality, input.taskQuality),
      toolRuns,
      toolAccuracy: blend(old?.toolAccuracy, input.toolAccuracy),
      latencyMs: blend(old?.latencyMs, input.latencyMs),
      memoryGb: typeof input.memoryGb === 'number' ? input.memoryGb : old?.memoryGb,
      energyScore: typeof input.energyScore === 'number' ? input.energyScore : old?.energyScore,
    };
    return { models: { ...state.models, [input.modelId]: next } };
  }),
  clear: (modelId) => set((state) => {
    if (!modelId) return { models: {} };
    const next = { ...state.models };
    delete next[modelId];
    return { models: next };
  }),
}), { name: 'atlas-model-measurements', storage: createJSONStorage(() => AsyncStorage) }));

/** Turn stored measurements into capability stats for a model list. Pure. */
export function withMeasurements(models: Array<Pick<ModelCapabilityStats, 'id' | 'name' | 'kind' | 'available' | 'contextTokens'>>, records: Record<string, MeasuredModel>): ModelCapabilityStats[] {
  return models.map((model) => {
    const measured = records[model.id];
    if (!measured) return { ...model };
    return {
      ...model,
      taskQuality: measured.taskQuality,
      toolAccuracy: measured.toolRuns > 0 ? measured.toolAccuracy : undefined,
      latencyMs: measured.latencyMs || undefined,
      memoryGb: measured.memoryGb,
      energyScore: measured.energyScore,
      samples: measured.runs,
    };
  });
}

const UNKNOWN = 0.5;

interface Scores { quality: number; tools: number; speed: number; energy: number; memory: number; confidence: number }

function scoreModel(model: ModelCapabilityStats): Scores {
  const measured = (model.samples ?? 0) > 0;
  return {
    quality: clamp01(model.taskQuality ?? UNKNOWN),
    tools: clamp01(model.toolAccuracy ?? UNKNOWN),
    speed: clamp01(1 - (model.latencyMs ?? 5000) / 20000),
    energy: clamp01(1 - (model.energyScore ?? UNKNOWN)),
    memory: clamp01(1 - (model.memoryGb ?? 8) / 32),
    confidence: measured ? Math.min(1, 0.5 + (model.samples ?? 0) / 10) : 0,
  };
}

function exclusionReason(model: ModelCapabilityStats, prefs: UserModelPreferences): string | null {
  if (!model.available) return 'not available on this device now';
  if (model.kind === 'remote' && prefs.allowRemote === false) return 'remote models are turned off in your preferences';
  if (typeof prefs.maxMemoryGb === 'number' && model.kind === 'local' && (model.memoryGb ?? 0) > prefs.maxMemoryGb) {
    return `uses up to ${model.memoryGb ?? 'unknown'} GB of memory and your limit is ${prefs.maxMemoryGb} GB`;
  }
  if (typeof prefs.minContextTokens === 'number' && (model.contextTokens ?? 0) < prefs.minContextTokens) {
    return `context window is below the ${prefs.minContextTokens} tokens this task needs`;
  }
  return null;
}

function weightsFor(prefs: UserModelPreferences): { quality: number; tools: number; speed: number; energy: number; memory: number } {
  const qualityFirst = clamp01(prefs.speedVsQuality ?? 0.5);
  const raw = {
    quality: 0.20 + 0.35 * qualityFirst,
    tools: 0.20,
    speed: 0.10 + 0.35 * (1 - qualityFirst),
    energy: prefs.energyImportant ? 0.10 : 0.05,
    memory: 0.05,
  };
  const total = raw.quality + raw.tools + raw.speed + raw.energy + raw.memory;
  return { quality: raw.quality / total, tools: raw.tools / total, speed: raw.speed / total, energy: raw.energy / total, memory: raw.memory / total };
}

function totalScore(model: ModelCapabilityStats, scores: Scores, prefs: UserModelPreferences): number {
  const w = weightsFor(prefs);
  const numeric = (scores.quality * w.quality + scores.tools * w.tools + scores.speed * w.speed + scores.energy * w.energy + scores.memory * w.memory);
  const localBonus = prefs.preferLocal && model.kind === 'local' ? 0.06 : 0;
  return Math.round((numeric + localBonus) * 1000) / 1000;
}

function reasonsFor(model: ModelCapabilityStats, prefs: UserModelPreferences): string[] {
  const reasons: string[] = [];
  const samples = model.samples ?? 0;
  if (samples === 0) {
    reasons.push(`No measurements yet for ${model.name}; its score uses a neutral estimate.`);
  } else {
    const toolText = typeof model.toolAccuracy === 'number' ? `${Math.round(model.toolAccuracy * 100)}%` : 'not measured';
    reasons.push(`Measured over ${samples} run${samples === 1 ? '' : 's'}: quality ${Math.round((model.taskQuality ?? UNKNOWN) * 100)}%, tool success ${toolText}.`);
    if (typeof model.latencyMs === 'number') reasons.push(`Average answer time ${(model.latencyMs / 1000).toFixed(1)} s.`);
  }
  if (prefs.preferLocal && model.kind === 'local') reasons.push('Local model given a small preference bonus.');
  if (prefs.speedVsQuality !== undefined && prefs.speedVsQuality < 0.4) reasons.push('Speed is weighted above quality by your preference.');
  if (prefs.speedVsQuality !== undefined && prefs.speedVsQuality > 0.6) reasons.push('Quality is weighted above speed by your preference.');
  return reasons;
}

function limitationsFor(eligible: ModelCapabilityStats[], fallbacks: ModelFallbackNote[], prefs: UserModelPreferences): string[] {
  const notes: string[] = [];
  const unmeasured = eligible.filter((m) => !m.samples);
  if (unmeasured.length) notes.push(`Not measured yet: ${unmeasured.map((m) => m.name).join(', ')}. Scores for these are estimates.`);
  for (const fallback of fallbacks) notes.push(`Left out ${fallback.id}: ${fallback.reason}.`);
  if (prefs.allowRemote === false) notes.push('Remote models are off by preference; local models were compared alone.');
  notes.push('Measurements come from tasks run on this device; another kind of task can rank models differently.');
  return notes;
}

/** Recommend one model and say why, with the reason for every model that was left out. Pure. */
export function recommendModel(models: ModelCapabilityStats[], prefs: UserModelPreferences = {}): ModelRecommendation {
  const fallbacks: ModelFallbackNote[] = [];
  const eligible: ModelCapabilityStats[] = [];
  for (const model of models) {
    const reason = exclusionReason(model, prefs);
    if (reason) fallbacks.push({ id: model.name || model.id, reason });
    else eligible.push(model);
  }
  if (!eligible.length) {
    return { chosen: null, score: 0, reasons: ['No model is available and allowed with these preferences.'], fallbacks, limitations: limitationsFor([], fallbacks, prefs) };
  }
  const ranked = eligible.map((model) => {
    const scores = scoreModel(model);
    return { model, score: totalScore(model, scores, prefs), scores };
  }).sort((a, b) => b.score - a.score || b.scores.confidence - a.scores.confidence || a.model.id.localeCompare(b.model.id));
  const best = ranked[0];
  return {
    chosen: best.model,
    score: best.score,
    reasons: reasonsFor(best.model, prefs),
    fallbacks,
    limitations: limitationsFor(eligible, fallbacks, prefs),
  };
}

/** Stats for the models already on this device and connected servers, with local measurements attached. */
export function candidateStats(): ModelCapabilityStats[] {
  const out: ModelCapabilityStats[] = [];
  try {
    const app = (require('../stores/appStore') as typeof import('../stores/appStore')).useAppStore.getState();
    for (const model of app.downloadedModels) {
      out.push({
        id: model.id, name: model.name || model.id, kind: 'local', available: true,
        contextTokens: Number((model as { contextLength?: number }).contextLength) || undefined,
      });
    }
  } catch { /* app store not ready */ }
  try {
    const remote = (require('../stores/remoteServerStore') as typeof import('../stores/remoteServerStore')).useRemoteServerStore.getState();
    for (const [serverId, models] of Object.entries(remote.discoveredModels)) {
      for (const model of models as Array<{ id: string; name?: string }>) {
        out.push({ id: model.id, name: model.name || model.id, kind: 'remote', available: true, contextTokens: Number((model as { contextLength?: number }).contextLength) || undefined });
      }
      void serverId;
    }
  } catch { /* remote store not ready */ }
  return withMeasurements(out, useModelMeasurements.getState().models);
}

/** Recommend a model from the live device list, using the saved measurements. */
export function recommendLiveModel(prefs: UserModelPreferences = {}): ModelRecommendation {
  return recommendModel(candidateStats(), prefs);
}
