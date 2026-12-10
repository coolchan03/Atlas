/**
 * Model pre-staging: decides which model to warm up before the person asks for it, when a trigger suggests a kind of work is coming
 * (opening the camera tab wants the vision model, plugging in headphones wants the speech model). It only decides; the caller loads.
 * Pure, so the decision is tested without a device. Never stages when memory is short or the battery is low.
 */

export type PreStageTrigger = 'cameraTabOpened' | 'headphonesPlugged' | 'chatOpened';
export type StageKind = 'vision' | 'speech' | 'text';

/** Which kind of model each trigger wants. */
export const TRIGGER_KIND: Readonly<Record<PreStageTrigger, StageKind>> = {
  cameraTabOpened: 'vision',
  headphonesPlugged: 'speech',
  chatOpened: 'text',
};

export interface PreStageInstalled {
  /** Installed models that can serve each kind, in the person's preferred order. */
  byKind: Partial<Record<StageKind, string[]>>;
  /** The model already in memory, if any (of any kind). */
  loadedModelId?: string | null;
}

export interface PreStageConditions {
  /** Whether the person turned pre-staging on. */
  enabled: boolean;
  /** Free RAM in GB right now. */
  freeRamGB: number;
  /** RAM in GB the candidate model needs, by model id. Unknown ids are not staged. */
  requiredGBByModel: Readonly<Record<string, number>>;
  batteryPercent: number | null;
  charging: boolean;
}

export const MIN_BATTERY_PERCENT = 20;

export type PreStageDecision =
  | { action: 'stage'; modelId: string; kind: StageKind }
  | { action: 'skip'; reason: 'disabled' | 'no-model' | 'already-loaded' | 'low-memory' | 'unknown-size' | 'low-battery' };

/** The model to warm for a trigger, or the reason to do nothing. */
export function decidePreStage(trigger: PreStageTrigger, installed: PreStageInstalled, conditions: PreStageConditions): PreStageDecision {
  if (!conditions.enabled) return { action: 'skip', reason: 'disabled' };
  const kind = TRIGGER_KIND[trigger];
  const modelId = installed.byKind[kind]?.[0];
  if (!modelId) return { action: 'skip', reason: 'no-model' };
  if (installed.loadedModelId === modelId) return { action: 'skip', reason: 'already-loaded' };
  const needed = conditions.requiredGBByModel[modelId];
  if (needed === undefined || !Number.isFinite(needed)) return { action: 'skip', reason: 'unknown-size' };
  if (conditions.freeRamGB < needed) return { action: 'skip', reason: 'low-memory' };
  const lowBattery = conditions.batteryPercent !== null && conditions.batteryPercent < MIN_BATTERY_PERCENT && !conditions.charging;
  if (lowBattery) return { action: 'skip', reason: 'low-battery' };
  return { action: 'stage', modelId, kind };
}
