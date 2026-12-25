import { automaticBackendForModel } from '../../../src/utils/acceleration';
import { INFERENCE_BACKENDS } from '../../../src/types';

describe('device-aware accelerator selection', () => {
  const both = { hasNpu: true, hasGpu: true };
  it('uses GPU for Q4_K_M when the model is not in the NPU recommendation list', () => {
    expect(automaticBackendForModel(both, 'Qwen3.5-4B', 'Q4_K_M')).toBe(INFERENCE_BACKENDS.OPENCL);
  });
  it('keeps a non-Llama K-quant on CPU when only the NPU exists', () => {
    expect(automaticBackendForModel({ hasNpu: true, hasGpu: false }, 'Qwen3.5-4B', 'Q4_K_M')).toBe(INFERENCE_BACKENDS.CPU);
  });
  it('uses the NPU for an NPU-supported Llama K-quant', () => {
    expect(automaticBackendForModel(both, 'Llama-3-8B', 'Q4_K_M')).toBe(INFERENCE_BACKENDS.HTP);
  });
  it('prefers NPU for an eligible Llama-family Q4_0 model', () => {
    expect(automaticBackendForModel(both, 'Llama-3-8B', 'Q4_0')).toBe(INFERENCE_BACKENDS.HTP);
  });
});
