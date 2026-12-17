import { Platform } from 'react-native';
import { DownloadedModel, ONNXImageModel, INFERENCE_BACKENDS } from '../../types';

export type ModelType = 'text' | 'image';

export type MemoryCheckSeverity = 'safe' | 'warning' | 'critical' | 'blocked';

export interface MemoryCheckResult {
  canLoad: boolean;
  severity: MemoryCheckSeverity;
  availableMemoryGB: number;
  requiredMemoryGB: number;
  currentlyLoadedMemoryGB: number;
  totalRequiredMemoryGB: number;
  remainingAfterLoadGB: number;
  message: string;
}

export interface ActiveModelInfo {
  text: {
    model: DownloadedModel | null;
    isLoaded: boolean;
    isLoading: boolean;
  };
  image: {
    model: ONNXImageModel | null;
    isLoaded: boolean;
    isLoading: boolean;
  };
}

type TextRuntimeState = 'none' | 'selected' | 'loading' | 'loaded' | 'evicted';
type TextRuntimeBackend = 'CPU' | 'GPU' | 'NPU' | 'Unknown';

/** Actual local text-model runtime state. This describes residency/native reality,
 * not the user's requested backend setting. */
export interface TextRuntimeInfo {
  state: TextRuntimeState;
  modelId: string | null;
  modelName?: string;
  quantization?: string;
  backend?: TextRuntimeBackend;
  backendDetail?: string;
  contextLength?: number;
  gpuLayers?: number;
  /** Offloadable layers in the model (block_count + 1), when known. */
  totalLayers?: number;
  fallbackNotice?: string | null;
  loadDurationMs?: number | null;
}

export interface ResourceUsage {
  memoryUsed: number;
  memoryTotal: number;
  memoryAvailable: number;
  memoryUsagePercent: number;
  /** Estimated memory used by loaded models (from file sizes) */
  estimatedModelMemory: number;
}

export type ModelChangeListener = (info: ActiveModelInfo) => void;

// The safe RAM fraction per device tier now lives in the single memory-budget
// owner (src/services/memoryBudget.ts): modelBudgetFraction / modelMemoryBudgetMB,
// so residency, the pre-load check, and the model lists all agree. The old flat
// getMemoryBudgetPercent/getMemoryWarningPercent (60% for every device >4GB) were
// removed — they wrongly treated a 12GB iPhone like a 6GB one.
export const TEXT_MODEL_OVERHEAD_MULTIPLIER = 1.5; // CPU: KV cache, activations, etc.
// GPU/NPU offload keeps working buffers in SYSTEM RAM on top of the weights, which the flat CPU 1.5×
// undercounts — so Aggressive co-resided text + image on an estimate that ignored the GPU buffers, then
// OOM'd with them on top (device 2026-07-14, footprint 8.2GB est → 11.4GB real). Mirror the image
// estimator's ANE(1.8)→GPU(2.5) bump so the fit check reserves GPU headroom.
export const TEXT_MODEL_GPU_OVERHEAD_MULTIPLIER = 2.2;
/** The text-model RAM overhead multiplier for the SELECTED backend — GPU-aware (single source). */
export function textOverheadMultiplier(inferenceBackend?: string): number {
  return inferenceBackend && inferenceBackend !== INFERENCE_BACKENDS.CPU
    ? TEXT_MODEL_GPU_OVERHEAD_MULTIPLIER
    : TEXT_MODEL_OVERHEAD_MULTIPLIER;
}
// Core ML is more efficient than ONNX runtime
export const IMAGE_MODEL_OVERHEAD_MULTIPLIER = Platform.OS === 'ios' ? 1.5 : 1.8;

/**
 * How long a text-model load may run before the loader gives up on it. A flat 120 s cut off healthy loads of big models: the first
 * load after the app was reopened reads the whole file from storage (nothing is cached yet), and on a phone or a PC with a slow disk a
 * multi-gigabyte file takes minutes. The GPU init has its own stall watch (nativeInit.ts, up to 5 min per attempt, and only while the
 * weights stop moving), so this outer limit only has to catch a load that never ends. A load cut off here keeps running natively and
 * blocks every other load until it is released, which is worse than waiting a little longer. 120 s plus 60 s per GB, at most 15 min.
 */
const BASE_TEXT_LOAD_MS = 120_000;
const TEXT_LOAD_MS_PER_GB = 60_000;
const MAX_TEXT_LOAD_MS = 15 * 60_000;
export function textLoadTimeoutMs(model: { fileSize?: number; mmProjFileSize?: number }): number {
  const bytes = (Number(model.fileSize) || 0) + (Number(model.mmProjFileSize) || 0);
  return Math.min(MAX_TEXT_LOAD_MS, BASE_TEXT_LOAD_MS + Math.ceil((bytes / 1024 ** 3) * TEXT_LOAD_MS_PER_GB));
}
