/**
 * Model and backend suitability (audit H13). Shows the loaded model, its memory footprint, context window,
 * quantization, platform fit and measured tool reliability, and says plainly when a score is only an estimate.
 * Uses the measured-data recommender in src/agents/modelRouting.ts; nothing here invents a measurement.
 */
import { candidateStats, recommendModel, type ModelCapabilityStats, type ModelRecommendation } from '../agents/modelRouting';
import type { BuildTarget } from '../platform/featureSupport';

export interface SuitabilityInput {
  models: ModelCapabilityStats[];
  loadedModelId?: string | null;
  quantization?: Record<string, string>;
  fileSizeGb?: Record<string, number>;
  target?: BuildTarget;
}

export interface SuitabilityRow {
  id: string;
  name: string;
  kind: 'local' | 'remote';
  kindLabel: string;
  loaded: boolean;
  available: boolean;
  memory: string;
  context: string;
  quantization: string;
  platform: string;
  toolReliability: string;
  quality: string;
  latency: string;
  notes: string[];
  recommended: boolean;
}

const percent = (value: number): string => `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`;

function platformText(model: ModelCapabilityStats, target: BuildTarget): string {
  if (model.kind === 'remote') return 'Needs a network connection to its server';
  if (target === 'web') return 'In-browser models are not loaded by this build; local models need the Android or Windows app';
  return target === 'windows' ? 'Runs on this computer' : 'Runs on this phone';
}

function memoryText(model: ModelCapabilityStats, fileSizeGb?: number): string {
  if (model.memoryGb) return `${model.memoryGb} GB memory estimate`;
  if (fileSizeGb) return `${fileSizeGb.toFixed(1)} GB file size (memory use not measured)`;
  return 'Memory use not measured';
}

function reliabilityText(model: ModelCapabilityStats): string {
  if (!model.samples) return 'Not measured yet (estimate)';
  if (model.toolAccuracy === undefined) return `Measured in ${model.samples} run${model.samples === 1 ? '' : 's'}, no tool runs yet`;
  return `${percent(model.toolAccuracy)} tool success over ${model.samples} run${model.samples === 1 ? '' : 's'}`;
}

function modelNotes(model: ModelCapabilityStats): string[] {
  const notes: string[] = [];
  if (!model.available) notes.push('Not available on this device now.');
  if (!model.samples) notes.push('No measured runs: ranking uses estimates.');
  if (model.kind === 'remote') notes.push('Prompts and tool results leave this device.');
  if (model.kind === 'local' && model.memoryGb && model.memoryGb > 8) notes.push('Large memory use: other apps may close while it runs.');
  return notes;
}

/** Per-model suitability rows with measured values or honest "not measured" notes. Pure. */
export function describeModelSuitability(input: SuitabilityInput): SuitabilityRow[] {
  const target = input.target ?? 'android';
  const recommendation = recommendModel(input.models);
  return input.models.map((model) => ({
    id: model.id,
    name: model.name || model.id,
    kind: model.kind,
    kindLabel: model.kind === 'local' ? 'Local' : 'Remote',
    loaded: input.loadedModelId === model.id,
    available: model.available,
    memory: memoryText(model, input.fileSizeGb?.[model.id]),
    context: model.contextTokens ? `${model.contextTokens} tokens` : 'Default / not recorded',
    quantization: input.quantization?.[model.id] || 'Not recorded',
    platform: platformText(model, target),
    toolReliability: reliabilityText(model),
    quality: model.taskQuality === undefined ? 'Not measured yet' : percent(model.taskQuality),
    latency: model.latencyMs === undefined ? 'Not measured yet' : `${(model.latencyMs / 1000).toFixed(1)} s average`,
    notes: modelNotes(model),
    recommended: recommendation.chosen?.id === model.id,
  }));
}

/** Plain lines for the recommendation panel: why the chosen model won and the limits of the data. Pure. */
export function suitabilityNotes(recommendation: ModelRecommendation): string[] {
  return [...recommendation.reasons, ...recommendation.limitations];
}

export interface LiveSuitability extends SuitabilityInput {
  recommendation: ModelRecommendation;
}

/** Read the live model list, memory, context and measurements from the app. Never throws. */
export function liveSuitabilityInput(): LiveSuitability {
  const { currentTarget } = require('../platform/featureSupport') as typeof import('../platform/featureSupport');
  const models = candidateStats();
  const quantization: Record<string, string> = {};
  const fileSizeGb: Record<string, number> = {};
  let loadedModelId: string | null = null;
  try {
    const app = (require('../stores/appStore') as typeof import('../stores/appStore')).useAppStore.getState();
    loadedModelId = app.loadedTextModelId;
    for (const model of app.downloadedModels) {
      if (model.quantization) quantization[model.id] = model.quantization;
      if (Number.isFinite(model.fileSize) && model.fileSize > 0) fileSizeGb[model.id] = model.fileSize / 1_000_000_000;
    }
  } catch { /* app store not ready */ }
  return { models, loadedModelId, quantization, fileSizeGb, target: currentTarget(), recommendation: recommendModel(models) };
}
