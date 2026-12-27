/**
 * Every common GGUF quantization, from 1-bit to 8-bit and the IQ types, gets through the checks made before a load:
 * the file name is read, the right accelerators are offered, and nothing refuses the file for its format.
 */
import { cpuOnlyQuantOf, cacheBasisBytes } from '../../../src/services/cpuOnlyQuants';
import { planLoad, __resetLoadGuardForTests } from '../../../src/services/loadGuard';

const GPU_OK = ['Q1_0', 'Q2_0', 'NVFP4', 'F8_E4M3', 'Q2_K', 'Q3_K_S', 'Q3_K_M', 'Q4_0', 'Q4_K_S', 'Q4_K_M', 'Q5_0', 'Q5_K_M', 'Q6_K', 'Q8_0',
  'IQ1_S', 'IQ1_M', 'IQ2_XXS', 'IQ2_XS', 'IQ2_M', 'IQ3_XXS', 'IQ3_M', 'IQ4_XS', 'IQ4_NL', 'TQ1_0', 'TQ2_0', 'F16', 'BF16'];
const CPU_ONLY = ['PQ1_0', 'PTQ1_0', 'PQ2_0'];
const GB = 1024 ** 3;

beforeEach(() => __resetLoadGuardForTests());

describe('quantizations before a load', () => {
  it.each(GPU_OK)('%s is not limited to the CPU and its memory estimate is the file size', (q) => {
    const path = `/models/Model-8B-${q}.gguf`;
    expect(cpuOnlyQuantOf(path)).toBeNull();
    expect(cacheBasisBytes(path, 4 * GB)).toBe(4 * GB);
  });

  it.each(CPU_ONLY)('%s is read as a CPU-only PrismML file', (q) => {
    const path = `/models/Bonsai-8B-${q}.gguf`;
    expect(cpuOnlyQuantOf(path)).toBe(q);
    // A 1 to 2 bit file holds more parameters than its size suggests, so the cache estimate is never smaller than the file.
    expect(cacheBasisBytes(path, GB)).toBeGreaterThanOrEqual(GB);
  });

  it.each([...GPU_OK, ...CPU_ONLY])('%s loads as requested when nothing crashed before', (q) => {
    const requested = { modelPath: `/models/Model-${q}.gguf`, backend: 'cpu', mtp: false, vision: false };
    expect(planLoad(requested, { explicitBackend: false, cpuBackend: 'cpu' })).toMatchObject({ blocked: false, backend: 'cpu', notes: [] });
  });
});
