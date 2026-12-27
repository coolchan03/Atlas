import { describeGpuProbe, describeGpuProbeError } from '../../../src/services/imageGpuProbe';

describe('plain GPU probe messages', () => {
  it('explains the missing Windows GPU runtime instead of showing the raw exit code', () => {
    const message = describeGpuProbe({
      enumerated: false,
      detail: 'Native GPU probe inconclusive. probe exit 3221225781 (this PC has no GPU runtime)',
      nativeOutput: 'exit 3221225781',
    });
    expect(message).toMatch(/no usable GPU/i);
    expect(message).toMatch(/Update the graphics driver/i);
    expect(message).toMatch(/CPU engine/i);
    expect(message).not.toContain('3221225781');
  });
  it('names a GPU that works', () => {
    expect(describeGpuProbe({ enumerated: true, detail: 'GPU vulkan0: RTX 3060' })).toBe('GPU device recognized. GPU vulkan0: RTX 3060');
  });
  it('uses plain words when the engine is missing from this build', () => {
    expect(describeGpuProbe({ enumerated: false, detail: 'The GPU image engine is not in this build' })).toMatch(/not in this build/);
  });
  it('explains an error with an exit code', () => {
    expect(describeGpuProbeError(new Error('probe failed: 3221225781'))).toMatch(/Update the graphics driver/);
    expect(describeGpuProbeError(new Error('no vulkan'))).toBe('no vulkan');
  });
});
