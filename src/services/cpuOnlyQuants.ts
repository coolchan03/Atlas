/**
 * PrismML quantizations the engine runs on the CPU only. The GPU (OpenCL, Vulkan) and the NPU have no kernels for these
 * formats in the engine Atlas ships: PrismML's Vulkan and Metal kernels exist in its own fork, not in the engine here,
 * and there are no NPU (Hexagon) kernels for them. One table, read by the accelerator picker and by the load path.
 */
export const CPU_ONLY_QUANTS = ['PTQ1_0', 'PQ1_0', 'PQ2_0', 'Q1_0', 'Q2_0'] as const;
export type CpuOnlyQuant = typeof CPU_ONLY_QUANTS[number];

const PATTERN = new RegExp(`(?:^|[-_.])(${CPU_ONLY_QUANTS.join('|')})(?:[-_.]|$)`, 'i');

/** The CPU-only quantization a model file uses, or null when the GPU and NPU can run it. */
export function cpuOnlyQuantOf(modelPath: string): CpuOnlyQuant | null {
  const match = PATTERN.exec(modelPath.split('/').pop() ?? modelPath);
  return match ? (match[1].toUpperCase() as CpuOnlyQuant) : null;
}

/** The note shown on the load report and the model card. */
export function cpuOnlyNote(quant: CpuOnlyQuant): string {
  return `${quant} runs on the CPU only. The GPU (OpenCL and Vulkan) and the NPU have no kernels for this format yet, so they are skipped. It is slower than a Q4 model on the GPU.`;
}
