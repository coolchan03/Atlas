export interface GpuProbeResult {
  enumerated: boolean;
  detail?: string;
  nativeOutput?: string;
}

/** Plain words for the Windows image-engine exit codes the app can explain. */
const WINDOWS_GPU_MESSAGES: Record<string, string> = {
  '3221225781': 'This PC has no usable GPU runtime (support/vulkan-1.dll). Update the graphics driver, or use the CPU engine.',
  '3221225477': 'The image engine crashed reading memory. Update the graphics driver, or use the CPU engine.',
  '3221226505': 'Windows stopped the image engine because of a memory error. Restart Atlantis and try again.',
  '3221225595': 'This processor lacks an instruction the GPU image engine needs (AVX2). Use the CPU engine on this PC.',
};

function friendlyMessage(text: string): string | null {
  for (const [code, message] of Object.entries(WINDOWS_GPU_MESSAGES)) {
    if (text.includes(code)) return message;
  }
  return null;
}

/** A clear result for the GPU probe, without making the person read a raw Windows exit code. */
export function describeGpuProbe(result: GpuProbeResult): string {
  if (result.enumerated) return `GPU device recognized.${result.detail ? ` ${result.detail}` : ''}`;
  const text = `${result.detail ?? ''} ${result.nativeOutput ?? ''}`;
  const friendly = friendlyMessage(text);
  if (friendly) return `No usable GPU was found. ${friendly}`;
  if (/not in this build|missing from this build/i.test(text)) {
    return 'The GPU image engine is not in this build of Atlantis. CPU image generation still works.';
  }
  return 'The GPU probe found no usable GPU. You can still make images with the CPU engine, or update the graphics driver and try again.';
}

/** The same plain wording for an error thrown during the GPU check. */
export function describeGpuProbeError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return friendlyMessage(text) ?? text;
}
