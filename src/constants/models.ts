// Model size recommendations based on device RAM
export const MODEL_RECOMMENDATIONS = {
  // RAM in GB -> max model parameters in billions
  memoryToParams: [
    { minRam: 3, maxRam: 4, maxParams: 1.5, quantization: 'Q4_K_M' },
    { minRam: 4, maxRam: 6, maxParams: 3, quantization: 'Q4_K_M' },
    { minRam: 6, maxRam: 8, maxParams: 4, quantization: 'Q4_K_M' },
    { minRam: 8, maxRam: 12, maxParams: 8, quantization: 'Q4_K_M' },
    { minRam: 12, maxRam: 16, maxParams: 13, quantization: 'Q4_K_M' },
    { minRam: 16, maxRam: Infinity, maxParams: 30, quantization: 'Q4_K_M' },
  ],
};

// Curated list of recommended models for mobile (updated Apr 2026)
// Ordered editorially: Gemma 4 featured first, then Qwen 3.5, then others.
const BASE_RECOMMENDED_MODELS = [
  // --- Gemma 4 (featured) ---
  {
    id: 'unsloth/gemma-4-E2B-it-GGUF',
    name: 'Gemma 4 E2B',
    params: 2,
    description: 'Google\'s latest, thinking mode + vision, MoE architecture',
    minRam: 4,
    type: 'vision' as const,
    org: 'google',
    isNew: true,
  },
  {
    id: 'unsloth/gemma-4-E4B-it-GGUF',
    name: 'Gemma 4 E4B',
    params: 4,
    description: 'Google\'s latest, stronger reasoning + vision',
    minRam: 6,
    type: 'vision' as const,
    org: 'google',
    isNew: true,
  },
  // --- Qwen 3.5 ---
  {
    id: 'unsloth/Qwen3.5-0.8B-GGUF',
    name: 'Qwen 3.5 0.8B',
    params: 0.8,
    description: 'Thinking mode, ultra-light, 262K context',
    minRam: 3,
    type: 'vision' as const,
    org: 'Qwen',
  },
  {
    id: 'unsloth/Qwen3.5-2B-GGUF',
    name: 'Qwen 3.5 2B',
    params: 2,
    description: 'Hybrid thinking + chat, 262K context',
    minRam: 4,
    type: 'text' as const,
    org: 'Qwen',
  },
  {
    id: 'unsloth/Qwen3.5-9B-GGUF',
    name: 'Qwen 3.5 9B',
    params: 9,
    description: 'Best Qwen 3.5 quality, thinking mode, 262K context',
    minRam: 8,
    type: 'text' as const,
    org: 'Qwen',
  },
  // --- Others ---
  {
    id: 'ggml-org/SmolLM3-3B-GGUF',
    name: 'SmolLM3 3B',
    params: 3,
    description: 'Purpose-built for constrained devices, 128K context',
    minRam: 6,
    type: 'text' as const,
    org: 'HuggingFaceTB',
  },
  {
    id: 'bartowski/Mistral-7B-Instruct-v0.3-GGUF',
    name: 'Mistral 7B',
    params: 7,
    description: 'Fast, reliable general purpose model',
    minRam: 6,
    type: 'text' as const,
    org: 'mistralai',
  },
  // --- Low-RAM only (≤ 6 GB) ---
  {
    id: 'ggml-org/SmolVLM2-500M-Video-Instruct-GGUF',
    name: 'SmolVLM2 500M',
    params: 0.5,
    description: 'Tiny vision + video model for constrained devices',
    minRam: 3,
    maxRam: 6,
    type: 'vision' as const,
    org: 'HuggingFaceTB',
  },
  {
    id: 'QuantFactory/SmolLM2-360M-Instruct-GGUF',
    name: 'SmolLM2 360M',
    params: 0.36,
    description: 'Ultra-light language model for low-RAM devices',
    minRam: 3,
    maxRam: 6,
    type: 'text' as const,
    org: 'HuggingFaceTB',
  },
  // --- Vision ---
  {
    id: 'ggml-org/SmolVLM-Instruct-GGUF',
    name: 'SmolVLM 2B',
    params: 2,
    description: 'Mobile-optimized vision-language model',
    minRam: 4,
    type: 'vision' as const,
    org: 'HuggingFaceTB',
  },
  {
    id: 'ggml-org/SmolVLM2-2.2B-Instruct-GGUF',
    name: 'SmolVLM2 2.2B',
    params: 2.2,
    description: 'Vision + video understanding',
    minRam: 4,
    type: 'vision' as const,
    org: 'HuggingFaceTB',
  },
];

/**
 * Extra recommended models a host can add before the app starts (the web / Windows builds add browser-GPU models this
 * way). On the phone nothing sets this, so the list is exactly the one above.
 */
type RecommendedModelEntry = { id: string; name: string; params: number; description: string; minRam: number; maxRam?: number; type: 'text' | 'vision'; org: string; isNew?: boolean };
const hostExtra = (globalThis as { __ATLAS_EXTRA_MODELS__?: RecommendedModelEntry[] }).__ATLAS_EXTRA_MODELS__ ?? [];
export const RECOMMENDED_MODELS = [...BASE_RECOMMENDED_MODELS, ...hostExtra] as typeof BASE_RECOMMENDED_MODELS;


// Trending model families — one best-fit per family is shown as "trending"
export const TRENDING_FAMILIES: Record<string, string[]> = {
  gemma4: ['unsloth/gemma-4-E2B-it-GGUF', 'unsloth/gemma-4-E4B-it-GGUF'],
  qwen35: ['unsloth/Qwen3.5-0.8B-GGUF', 'unsloth/Qwen3.5-2B-GGUF', 'unsloth/Qwen3.5-9B-GGUF'],
};
// Flat list used for badge rendering
export const TRENDING_MODEL_IDS = Object.values(TRENDING_FAMILIES).flat();

// Model organization filter options
export const MODEL_ORGS = [
  { key: 'Qwen', label: 'Qwen' },
  { key: 'meta-llama', label: 'Llama' },
  { key: 'google', label: 'Google' },
  { key: 'microsoft', label: 'Microsoft' },
  { key: 'mistralai', label: 'Mistral' },
  { key: 'deepseek-ai', label: 'DeepSeek' },
  { key: 'HuggingFaceTB', label: 'HuggingFace' },
  { key: 'nvidia', label: 'NVIDIA' },
];

// Quantization levels and their properties
// Order matters: extractQuantization takes the first key whose name appears in the file name,
// so the longer names (PTQ1_0, PQ2_0) come before the names they contain (Q1_0, Q2_0).
export const QUANTIZATION_INFO: Record<string, {
  bitsPerWeight: number;
  quality: string;
  description: string;
  recommended: boolean;
}> = {
  'PTQ1_0': { bitsPerWeight: 1.75, quality: 'Low', description: 'Ternary Bonsai (PrismML) 1.75-bit', recommended: false },
  'PQ2_0': { bitsPerWeight: 2.125, quality: 'Medium', description: 'PrismML 2-bit (Ternary Bonsai)', recommended: false },
  // Without its own row a PQ1_0 file was read as Q1_0 in lists and, in the memory check, as a full-size model, so its context cache
  // was under-counted about 3.6 times (cacheBasisBytes) and a load that could not fit was let through.
  'PQ1_0': { bitsPerWeight: 1.25, quality: 'Low', description: '1-bit (PrismML, group 64)', recommended: false },
  // llama.cpp's own ternary types: listed so they are not taken for the PrismML Q1_0 / Q2_0 whose names they contain.
  'TQ1_0': { bitsPerWeight: 1.6875, quality: 'Low', description: 'Ternary 1.69-bit (llama.cpp TQ1_0)', recommended: false },
  'TQ2_0': { bitsPerWeight: 2.0625, quality: 'Low', description: 'Ternary 2-bit (llama.cpp TQ2_0)', recommended: false },
  'Q1_0': { bitsPerWeight: 1.125, quality: 'Low', description: '1-bit (llama.cpp, NPU/GPU supported)', recommended: false },
  'Q2_0': { bitsPerWeight: 2.125, quality: 'Medium', description: '2-bit (llama.cpp, NPU/GPU supported)', recommended: false },
  'IQ2_XXS': { bitsPerWeight: 2.0625, quality: 'Low', description: '2-bit IQ (NPU/GPU supported)', recommended: false },
  'NVFP4': { bitsPerWeight: 4.5, quality: 'Good', description: '4-bit floating point (NVFP4, NPU/GPU supported)', recommended: false },
  'F8_E4M3': { bitsPerWeight: 8, quality: 'Excellent', description: '8-bit floating point (FP8 E4M3, NPU/GPU supported)', recommended: false },
  'Q2_K':{ bitsPerWeight: 2.625, quality: 'Low', description: 'Extreme compression, noticeable quality loss', recommended: false },
  'Q3_K_S': { bitsPerWeight: 3.4375, quality: 'Low-Medium', description: 'High compression, some quality loss', recommended: false },
  'Q3_K_M': { bitsPerWeight: 3.4375, quality: 'Medium', description: 'Good compression with acceptable quality', recommended: false },
  'Q4_0': { bitsPerWeight: 4, quality: 'Medium', description: 'Basic 4-bit quantization', recommended: false },
  'Q4_K_S': { bitsPerWeight: 4.5, quality: 'Medium-Good', description: 'Good balance of size and quality', recommended: true },
  'Q4_K_M': { bitsPerWeight: 4.5, quality: 'Good', description: 'Optimal for mobile - best balance', recommended: true },
  'Q5_K_S': { bitsPerWeight: 5.5, quality: 'Good-High', description: 'Higher quality, larger size', recommended: false },
  'Q5_K_M': { bitsPerWeight: 5.5, quality: 'High', description: 'Near original quality', recommended: false },
  'Q6_K': { bitsPerWeight: 6.5, quality: 'Very High', description: 'Minimal quality loss', recommended: false },
  'Q8_0': { bitsPerWeight: 8, quality: 'Excellent', description: 'Best quality, largest size', recommended: false },
};
