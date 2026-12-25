import { cpuOnlyQuantOf, cacheBasisBytes } from '../../../src/services/cpuOnlyQuants';
import { acceleratorCandidates } from '../../../src/services/acceleratorSelection';

const all = { npu: true, opencl: true, vulkan: true };

describe('PrismML formats with no GPU or NPU kernel', () => {
  it('finds them in the file name and not in Q4 or Q8 models', () => {
    expect(cpuOnlyQuantOf('/m/Ternary-Bonsai-2-27B-PQ2_0.gguf')).toBe('PQ2_0');
    expect(cpuOnlyQuantOf('/m/Ternary-Bonsai-2-27B-PTQ1_0.gguf')).toBe('PTQ1_0');
    // llama.cpp Q1_0/Q2_0 have Hexagon kernels, so they are not CPU-only.
    expect(cpuOnlyQuantOf('/m/Bonsai-8B-Q1_0.gguf')).toBeNull();
    expect(cpuOnlyQuantOf('/m/Bonsai-8B-Q2_0.gguf')).toBeNull();
    expect(cpuOnlyQuantOf('/m/Qwen4-35B-A3B-Q4_K_M-00001-of-00003.gguf')).toBeNull();
    expect(cpuOnlyQuantOf('/m/gemma-4-E2B-it-Q8_0.gguf')).toBeNull();
  });

  it('offers the accelerators no candidate for PrismML formats, but does for Q1_0/Q2_0', () => {
    expect(acceleratorCandidates(all, '/m/Bonsai-8B-PQ2_0.gguf', false)).toEqual([]);
    expect(acceleratorCandidates(all, '/m/Bonsai-8B-Q1_0.gguf', false)).toContain('opencl');
    expect(acceleratorCandidates(all, '/m/Bonsai-8B-Q2_0.gguf', false)).toContain('htp');
    expect(acceleratorCandidates(all, '/m/gemma-4-E2B-it-Q4_K_M.gguf', false)).toContain('opencl');
  });
});

describe('the memory check counts a 1-bit file as the model it really is', () => {
  const GB = 1024 ** 3;
  it('scales a PQ1_0 file by its real bits per weight', () => {
    expect(cacheBasisBytes('/m/Bonsai-8B-PQ1_0.gguf', GB)).toBe(Math.round(GB * (4.5 / 1.25)));
    // Q1_0 is now an accelerable quant, so it no longer takes the CPU-only scaling path.
    expect(cacheBasisBytes('/m/Bonsai-8B-Q1_0.gguf', GB)).toBe(GB);
  });
});
