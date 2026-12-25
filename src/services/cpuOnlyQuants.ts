/**
 * PrismML quantizations the engine runs on the CPU only. The GPU (OpenCL, Vulkan) and the NPU have no kernels for these
 * formats in the engine Atlas ships: PrismML's Vulkan and Metal kernels exist in its own fork, not in the engine here,
 * and there are no NPU (Hexagon) kernels for them. llama.cpp's own Q1_0 and Q2_0 are NOT in this list: the Hexagon
 * backend has repack and matmul kernels for them. One table, read by the accelerator picker and by the load path.
 */
import { QUANTIZATION_INFO } from '../constants/models';
export const CPU_ONLY_QUANTS = ['PTQ1_0', 'PQ1_0', 'PQ2_0'] as const;
export type CpuOnlyQuant = typeof CPU_ONLY_QUANTS[number];

const PATTERN = new RegExp(`(?:^|[-_.])(${CPU_ONLY_QUANTS.join('|')})(?:[-_.]|$)`, 'i');

/** The CPU-only quantization a model file uses, or null when the GPU and NPU can run it. */
export function cpuOnlyQuantOf(modelPath: string): CpuOnlyQuant | null {
  const match = PATTERN.exec(modelPath.split('/').pop() ?? modelPath);
  return match ? (match[1].toUpperCase() as CpuOnlyQuant) : null;
}

/**
 * The size to base the context-cache estimate on. The cache grows with the model's real parameter count, and a 1 to 2 bit file
 * is a fraction of the size a 4.5-bit file with the same parameters would be. The memory gate's cache rule was set from 4.5-bit
 * files, so a ternary 27B file (6 GB) looked like a 6 GB model and its cache was under-counted several times over.
 */
const REFERENCE_BITS = 4.5;
export function cacheBasisBytes(modelPath: string, fileBytes: number): number {
  const quant = cpuOnlyQuantOf(modelPath);
  const bits = quant ? QUANTIZATION_INFO[quant]?.bitsPerWeight : undefined;
  return bits && bits < REFERENCE_BITS ? Math.round(fileBytes * (REFERENCE_BITS / bits)) : fileBytes;
}

/** The note shown on the load report and the model card. */
export function cpuOnlyNote(quant: CpuOnlyQuant): string {
  return `${quant} runs on the CPU only. The GPU (OpenCL and Vulkan) and the NPU have no kernels for this format yet, so they are skipped. It is slower than a Q4 model on the GPU.`;
}
