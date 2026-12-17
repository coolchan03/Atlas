export const BYTES_PER_GB = 1024 * 1024 * 1024;

/** Max safe context length based on device RAM to prevent OOM on low-RAM devices. */
export function getMaxContextForDevice(totalMemoryBytes: number): number {
  const gb = totalMemoryBytes / BYTES_PER_GB;
  if (gb <= 6) return 2048;
  if (gb <= 8) return 4096;
  if (gb <= 11) return 8192;
  return 16384;
}

/**
 * The automatic context size: the device's RAM cap, but never more than the model was trained for (its GGUF header's
 * context_length). Going past the trained length costs KV cache memory for tokens the model cannot use well. Unknown or
 * implausible trained lengths leave the device cap as it was.
 */
export function autoContextLength(totalMemoryBytes: number, trainedContext?: number | null): number {
  const device = getMaxContextForDevice(totalMemoryBytes);
  return trainedContext && Number.isFinite(trainedContext) && trainedContext >= 512 ? Math.min(device, Math.floor(trainedContext)) : device;
}
