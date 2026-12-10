/**
 * Model fit preview: before a download, how much memory a model file needs against this device's
 * budget, and a rough decode speed. Pure, so the download screen and its test read one owner.
 *
 * Memory comes from memoryBudget.ts (modelMemoryBudgetMB). Speed is a coarse estimate: decoding
 * reads the weights once per token, so tokens per second is about memory bandwidth divided by the
 * weight size. The bandwidth figure is an assumption, not a measurement; a measured speed replaces
 * it once the model has run on the device.
 */
import { modelMemoryBudgetMB } from './memoryBudget';

const BYTES_PER_MB = 1024 * 1024;
/** Assumed effective memory bandwidth of a phone, in GB/s. A rough figure for a mid-to-flagship device. */
export const ASSUMED_DECODE_BANDWIDTH_GBPS = 25;

export interface ModelFitPreview {
  modelMB: number;
  budgetMB: number;
  overBudget: boolean;
  roughTokensPerSecond: number;
}

export function modelFitPreview(sizeBytes: number, totalRamMB: number, platform?: string): ModelFitPreview {
  const modelMB = Math.max(0, sizeBytes) / BYTES_PER_MB;
  const budgetMB = modelMemoryBudgetMB(totalRamMB, platform);
  const sizeGB = modelMB / 1024;
  const roughTokensPerSecond = sizeGB > 0 ? Math.round((ASSUMED_DECODE_BANDWIDTH_GBPS / sizeGB) * 10) / 10 : 0;
  return { modelMB, budgetMB, overBudget: modelMB > budgetMB, roughTokensPerSecond };
}
