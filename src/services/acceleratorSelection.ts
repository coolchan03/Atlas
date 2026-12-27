import { INFERENCE_BACKENDS, type InferenceBackend } from '../types';
import { isHtpEligibleFileName } from '../utils/acceleration';
import { cpuOnlyQuantOf } from './cpuOnlyQuants';

/** Hardware candidates, ordered before the CPU fallback appended by LLMService in Auto mode. */
export type TextAccelerator = 'htp' | 'vulkan' | 'opencl';

export type AcceleratorAvailability = {
  npu: boolean;
  vulkan: boolean;
  opencl: boolean;
};

/**
 * Prioritize NPU when the model filename identifies an NPU-supported quantization
 * (Q4_0/Q8_0 and the K-quants the Hexagon backend repacks), then attempt OpenCL
 * and Vulkan. Native loading remains the definitive test. Vulkan text currently has
 * no projector/multimodal support.
 */
export function acceleratorCandidates(
  availability: AcceleratorAvailability,
  modelPath: string,
  vision: boolean,
): TextAccelerator[] {
  // A CPU-only quantization has no GPU or NPU kernel: no accelerator is a candidate (the CPU is appended by the caller).
  if (cpuOnlyQuantOf(modelPath)) return [];
  const result: TextAccelerator[] = [];
  const eligibleHtpQuant = isHtpEligibleFileName(modelPath);
  // NPU first for quantizations the Hexagon backend supports, then OpenCL: the mature
  // llama.rn GPU path on Adreno that keeps tools and vision. Vulkan (no tools/vision yet)
  // is next, so Mali and other GPUs without OpenCL still get the GPU: for a model with a
  // picture file it loads text only (a GPU text chat beats CPU with pictures). CPU is
  // appended last by LLMService.
  if (availability.npu && eligibleHtpQuant && !vision) result.push('htp');
  if (availability.opencl) result.push('opencl');
  if (availability.vulkan) result.push('vulkan');
  return result;
}

export function isExplicitAndroidAccelerator(backend: InferenceBackend): boolean {
  return backend === INFERENCE_BACKENDS.HTP ||
    backend === INFERENCE_BACKENDS.VULKAN ||
    backend === INFERENCE_BACKENDS.OPENCL;
}

/** Prevent loading a context with n_gpu_layers=0 under an accelerated label. */
export function requireGpuLayers(backend: TextAccelerator, layers: number): void {
  if (!Number.isFinite(layers) || layers <= 0) {
    throw new Error(
      `No GPU/NPU layers can be allocated for ${backend}. Reduce model/context size or select CPU explicitly.`,
    );
  }
}

/**
 * In Automatic mode, tries first the backend that MEASURED fastest for this model on this phone, when real runs on two or more
 * backends exist. It only reorders backends that are already compatible candidates (so a measured winner can never bring back a
 * backend that lacks the vision or tool support this model needs), and the rest keep their order, ending in the CPU fallback.
 */
export function preferMeasured(candidates: InferenceBackend[], fastest: string | null | undefined): InferenceBackend[] {
  if (!fastest) return candidates;
  const winner = candidates.find((c) => String(c).toLowerCase() === fastest.toLowerCase());
  return winner ? [winner, ...candidates.filter((c) => c !== winner)] : candidates;
}
