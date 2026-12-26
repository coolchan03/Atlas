/** Converts installed model records into the safe facts a comparison keeps, and tracks the two picks. */
import type { DownloadedModel } from '../types';
import type { CompareModel } from './types';

/** Keeps only metadata a report may hold: no file paths and no model prompt or chat data. */
export function toCompareModel(model: DownloadedModel): CompareModel {
  return {
    id: model.id,
    name: model.name || model.fileName || model.id,
    fileName: model.fileName || model.name || model.id,
    fileSizeBytes: Number(model.fileSize) || 0,
    quantization: model.quantization || 'unknown',
    engine: model.engine || 'unknown',
  };
}

export interface ModelPair {
  a: string | null;
  b: string | null;
}

/**
 * Picks a model for one side. The same model cannot sit on both sides: choosing it again on the other
 * side clears the first pick instead of comparing a model with itself. Pure.
 */
export function chooseModel(pair: ModelPair, side: 'a' | 'b', modelId: string): ModelPair {
  if (side === 'a') return { a: modelId, b: pair.b === modelId ? null : pair.b };
  return { b: modelId, a: pair.a === modelId ? null : pair.a };
}

/** True when two different models are picked. Pure. */
export function canCompare(pair: ModelPair): boolean {
  return !!pair.a && !!pair.b && pair.a !== pair.b;
}
